"""
Finds the arm, racket and ball in a video and measures every swing.

    python video_analysis.py my_swing.mp4

The racket is the ruler: a blade is about 15.5 cm long, which turns pixels into metres.
"""

import json
import sys
from functools import cache
from pathlib import Path

import cv2
import numpy as np
import pandas as pd
import torch
from scipy.signal import find_peaks, savgol_filter
from ultralytics import SAM, YOLO

from simulation import DEFAULTS, racket_inertia
from swing_tips import give_tips, predict

MODELS = Path(__file__).parent / "models"
DEVICE = "mps" if torch.backends.mps.is_available() else "cpu"
BLADE_LENGTH = 0.155  # metres
ARMS = {"left": (5, 7, 9), "right": (6, 8, 10)}  # shoulder, elbow, wrist in the pose model
SPORTS_BALL = 32  # its number in the detection model
CROP = 448
BATCH = 8
LONGEST_SIDE = 1280
REMEMBER = 6  # frames to remember the racket's last place while it is blurred
CLEAR_ANGLE = 18  # degrees, an angle less certain than this is not used
NEAR_RACKET = 0.25  # metres, a ball turning round further away was not hit by the racket
LONGEST_JUMP = 0.1  # metres the racket may move between two frames

ARM_COLUMNS = ["shoulder_x", "shoulder_y", "elbow_x", "elbow_y", "wrist_x", "wrist_y"]
RACKET_COLUMNS = ["racket_x", "racket_y", "blade_width", "blade_length", "blade_angle"]
COLUMNS = ARM_COLUMNS + RACKET_COLUMNS + ["ball_x", "ball_y", "facing"]


@cache
def load_model(kind, name):
    return kind(MODELS / name)


def find_arm(people, hand, last_wrist):
    """Returns the arm and which way the player faces (+1 right, -1 left, 0 unknown)."""
    if len(people.boxes) == 0:
        return None, 0
    bodies = people.keypoints.xy.cpu().numpy()
    arms = bodies[:, ARMS[hand]]

    # Start with the tallest person, then stay with the same one.
    if last_wrist is None:
        player = people.boxes.xywh[:, 3].argmax().item()
    else:
        player = np.linalg.norm(arms[:, 2] - last_wrist, axis=1).argmin()

    nose, shoulders = bodies[player, 0], bodies[player, 5:7]
    facing = 0
    if nose[0] > 0 and shoulders[:, 0].min() > 0:
        facing = np.sign(nose[0] - shoulders[:, 0].mean())
    arm = arms[player]
    return (arm if arm.min() > 0 else None), facing


def outline_racket(crop, points, wrist, elbow, unit, skin, expected):
    """Asks the segmentation model what is at each point and keeps the outline most like a blade."""
    result = load_model(SAM, "mobile_sam.pt").predict(
        crop,
        points=points[:, None].tolist(),
        labels=[[1]] * len(points),
        device=DEVICE,
        imgsz=512,
        verbose=False,
    )[0]

    best, best_score = None, 0.78
    for mask in result.masks.data.cpu().numpy().astype(np.uint8):
        contours = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0]
        outline = max(contours, key=cv2.contourArea, default=[])
        if len(outline) < 20:
            continue

        # right size, right place
        middle, (width, length), angle = cv2.fitEllipse(outline)
        distance = np.linalg.norm(middle - wrist) / unit
        past_the_wrist = np.linalg.norm(middle - elbow) > 0.95 * np.linalg.norm(wrist - elbow)
        if not 0.35 < length / unit < 0.95 or width <= 0.1 * unit:
            continue
        if not 0.2 < distance < 0.9 or not past_the_wrist:
            continue

        # not the background, not skin
        around = cv2.dilate(mask, np.ones((25, 25))) - mask
        colour = np.array(cv2.mean(crop, mask)[:3])
        if np.linalg.norm(colour - cv2.mean(crop, around)[:3]) < 10:
            continue
        if np.linalg.norm(colour - skin) < 45:
            continue

        area = cv2.contourArea(outline)
        smoothness = area / cv2.contourArea(cv2.convexHull(outline))
        ellipse_match = area / (np.pi / 4 * width * length)
        score = smoothness - 0.5 * abs(ellipse_match - 1) - 0.5 * abs(length / unit - 0.65)
        if expected is not None:
            score += 0.1 - 0.3 * np.linalg.norm(middle - expected) / unit
        if score > best_score:
            best, best_score = (np.array(middle), width, length, angle), score
    return best


def ring(count):
    turn = np.arange(count) * 2 * np.pi / count
    return np.column_stack([np.cos(turn), np.sin(turn)])


def find_racket(frame, arm, arm_length, last_offset, just_seen):
    """Cuts out the area round the hand and looks for the racket in it."""
    _, elbow, wrist = arm
    half = int(1.6 * arm_length)
    size = 2 * half
    corner = (wrist + 0.4 * (wrist - elbow) - half).astype(int)
    padded = cv2.copyMakeBorder(frame, size, size, size, size, cv2.BORDER_REPLICATE)
    x, y = corner + size
    crop = padded[y : y + size, x : x + size]
    if crop.shape[:2] != (size, size):
        return None

    zoom = CROP / size
    crop = cv2.resize(crop, (CROP, CROP), interpolation=cv2.INTER_CUBIC)
    wrist_in = (wrist - corner) * zoom
    elbow_in = (elbow - corner) * zoom
    unit = arm_length * zoom
    x, y = np.clip((wrist_in + elbow_in) / 2, 4, CROP - 5).astype(int)
    skin = crop[y - 4 : y + 5, x - 4 : x + 5].mean(axis=(0, 1))
    expected = None if last_offset is None else wrist_in + last_offset * zoom

    found = None
    if just_seen:  # try the last place before looking everywhere
        points = np.vstack([expected[None], expected + 0.2 * unit * ring(5)])
        found = outline_racket(crop, points, wrist_in, elbow_in, unit, skin, expected)
    if found is None:
        points = np.vstack([wrist_in + 0.3 * unit * ring(12), wrist_in + 0.55 * unit * ring(12)])
        found = outline_racket(crop, points, wrist_in, elbow_in, unit, skin, expected)
    if found is None:
        return None
    centre, width, length, angle = found
    return centre / zoom + corner, width / zoom, length / zoom, angle


def read_frames(video, start, seconds):
    """Reads the chosen part of the video a few frames at a time."""
    capture = cv2.VideoCapture(str(video))
    if not capture.grab():
        raise ValueError("This video could not be opened. Try an MP4 or MOV file.")
    fps = capture.get(cv2.CAP_PROP_FPS) or 30
    first = int(start * fps)
    capture.set(cv2.CAP_PROP_POS_FRAMES, first)
    width = capture.get(cv2.CAP_PROP_FRAME_WIDTH)
    height = capture.get(cv2.CAP_PROP_FRAME_HEIGHT)
    scale = min(1, LONGEST_SIDE / max(width, height))
    size = (int(width * scale) // 2 * 2, int(height * scale) // 2 * 2)
    total = min(int(capture.get(cv2.CAP_PROP_FRAME_COUNT)) - first, int(seconds * fps))

    def batches():
        batch = []
        for _ in range(total):
            ok, frame = capture.read()
            if not ok:
                break
            if scale < 1:
                frame = cv2.resize(frame, size, interpolation=cv2.INTER_AREA)
            else:
                frame = frame[: size[1], : size[0]]
            batch.append(frame)
            if len(batch) == BATCH:
                yield batch
                batch = []
        if batch:
            yield batch

    return fps, size, total, batches()


def track(batches, hand, total, each_frame):
    """One row per frame with the position of the arm, racket and ball in pixels."""
    pose = load_model(YOLO, "yolo11s-pose.pt")
    detector = load_model(YOLO, "yolo11s.pt")
    rows = []
    wrist = offset = None
    missed = 0
    arm_length = blade_length = 30

    for batch in batches:
        poses = pose.predict(batch, device=DEVICE, verbose=False)
        balls = detector.predict(
            batch, imgsz=960, conf=0.1, classes=[SPORTS_BALL], device=DEVICE, verbose=False
        )
        for frame, people, ball in zip(batch, poses, balls):
            row = {}
            arm, facing = find_arm(people, hand, wrist)
            if arm is not None:
                shoulder, elbow, wrist = arm
                arm_length = max(
                    0.98 * arm_length,
                    np.linalg.norm(elbow - shoulder),
                    np.linalg.norm(wrist - elbow),
                )
                row = dict(zip(ARM_COLUMNS, arm.ravel()))
                row["facing"] = facing

                just_seen = offset is not None and missed == 0
                racket = find_racket(frame, arm, arm_length, offset, just_seen)
                if racket:
                    missed = 0
                    centre, width, blade_length, angle = racket
                    offset = centre - wrist
                    row.update(zip(RACKET_COLUMNS, (*centre, width, blade_length, angle)))
                else:
                    missed += 1
                    if missed > REMEMBER:
                        offset = None

            for x, y, width, height in ball.boxes.xywh.cpu().numpy():
                if min(width, height) < 0.4 * blade_length:  # anything bigger is a racket or a head
                    row["ball_x"], row["ball_y"] = x, y
                    break
            rows.append(row)
            each_frame(len(rows), total, frame)
    return pd.DataFrame(rows, columns=COLUMNS)


def find_slow_motion(data, fps, pixels_per_metre):
    """A ball falls at 9.81 m/s2. If it seems to fall slower, the video is slowed down."""
    seen = np.flatnonzero(data.ball_x.notna())
    runs = np.split(seen, np.flatnonzero(np.diff(seen) > 2) + 1)
    factors = []
    for run in runs:
        for first in range(0, len(run) - 7, 4):
            part = run[first : first + 12]
            curve = np.polyfit(part / fps, data.ball_y[part], 2)
            error = np.std(np.polyval(curve, part / fps) - data.ball_y[part])
            bend = curve[0] * (np.ptp(part) / fps / 2) ** 2  # how curved the path is, in pixels
            if bend > 5 and error < 1.5:
                factors.append(np.sqrt(9.81 / (2 * curve[0] / pixels_per_metre)))
    return max(1.0, np.median(factors)) if factors else 1.0


def joint_angle(a, b, c):
    first, second = a - b, c - b
    turn = np.arctan2(second[:, 1], second[:, 0]) - np.arctan2(first[:, 1], first[:, 0])
    return np.degrees(turn % (2 * np.pi))  # 180 is straight


def measure_tilt(data, seen, direction):
    """The racket's angle from the shape of its outline, and how uncertain it is."""

    def average(values):
        return values.where(seen).rolling(3, center=True, min_periods=1).mean()

    # An ellipse looks the same after half a turn, so the angle is doubled before averaging.
    double = np.radians(2 * data.blade_angle * direction)
    tilt = np.degrees(np.arctan2(average(np.sin(double)), average(np.cos(double)))) / 2
    tilt = (tilt.where(seen) + 70) % 180 - 70  # players close the face further than they open it

    # A rounder outline means the racket is turned towards the camera, which exaggerates its tilt.
    roundness = average(data.blade_width / data.blade_length).where(seen).clip(upper=0.999)
    tilt = np.degrees(np.arcsin(np.sqrt(1 - roundness**2) * np.sin(np.radians(tilt))))

    # Real blades are about 4.5% longer than wide.
    shape_error = np.degrees(0.045 * np.sqrt((1 + roundness) / (1 - roundness)))
    change = tilt.diff().abs()
    blur_error = np.minimum(change % 180, -change % 180) / 2
    error = np.hypot(shape_error, blur_error.fillna(10)).clip(3, 45)
    return tilt, roundness, error


def measure(data, fps, slow_motion=None):
    """Adds speed, racket angle, rotation and power to every frame."""
    data = data.copy()
    blade = data.blade_length.median()
    pixels_per_metre = blade / BLADE_LENGTH
    slow_motion = slow_motion or find_slow_motion(data, fps, pixels_per_metre)
    rate = fps * slow_motion  # real frames per second

    def joint(name):
        return data[[f"{name}_x", f"{name}_y"]].interpolate(limit_direction="both").to_numpy()

    elbow, wrist = joint("elbow"), joint("wrist")
    offset = data[["racket_x", "racket_y"]] - wrist
    usual = offset.rolling(5, center=True, min_periods=1).median()
    offset[np.linalg.norm(offset - usual, axis=1) > 0.5 * blade] = np.nan  # a jump is a mistake
    seen = offset.racket_x.notna()

    window = max(5, int(0.08 * rate) // 2 * 2 + 1)
    window = min(window, (len(data) - 1) // 2 * 2 + 1)

    def smooth(values, derivative=0):
        return savgol_filter(values, window, 3, deriv=derivative, delta=1 / rate, axis=0)

    racket = wrist + offset.interpolate(limit_direction="both").to_numpy()
    direction = np.sign(data.facing.sum()) or 1  # +1 when the player hits to the right
    velocity = smooth(racket, 1) / pixels_per_metre * [direction, -1]
    from_wrist = racket - wrist
    swing_angle = np.unwrap(np.arctan2(-from_wrist[:, 1], from_wrist[:, 0] * direction))

    data["time"] = np.arange(len(data)) / rate
    data["racket_seen"] = seen
    data["followed"] = seen.rolling(2 * REMEMBER + 1, center=True, min_periods=1).max() == 1
    data["path_x"], data["path_y"] = racket.T
    data["velocity_x"], data["velocity_y"] = velocity.T
    data["speed"] = np.linalg.norm(velocity, axis=1)
    data["racket_angle"], data["roundness"], data["angle_error"] = measure_tilt(
        data, seen, direction
    )

    # A rate of change needs both sides to be seen.
    steady = seen.rolling(window, center=True, min_periods=1).min() == 1
    inertia = racket_inertia(DEFAULTS["racket_mass"], DEFAULTS["hit_distance"])
    data["rotation"] = pd.Series(smooth(swing_angle, 1)).where(steady)
    data["torque"] = inertia * pd.Series(smooth(swing_angle, 2)).where(steady)
    data["power"] = data.torque * data.rotation

    # The wrist can't be read when the arm points at the camera.
    forearm = np.linalg.norm(wrist - elbow, axis=1)
    side_on = seen & (forearm > 0.6 * np.percentile(forearm, 90))
    data["wrist_angle"] = pd.Series(smooth(joint_angle(elbow, wrist, racket))).where(side_on)

    return data, {
        "fps": fps,
        "slow_motion": slow_motion,
        "rate": rate,
        "pixels_per_metre": pixels_per_metre,
        "direction": direction,
        "racket_found": seen.mean(),
        "ball_found": data.ball_x.notna().mean(),
    }


def find_contacts(data, info):
    """The ball flies towards the player, then away. Contact is where the two lines meet."""
    rate = info["rate"]
    frames = np.flatnonzero(data.ball_x.notna())
    forward = data.ball_x.to_numpy() * info["direction"]
    height = data.ball_y.to_numpy()
    forward_racket = data.path_x * info["direction"]
    metres_per_second = rate / info["pixels_per_metre"]

    found = []
    for k in range(3, len(frames) - 3):
        before, after = frames[k - 3 : k + 1], frames[k + 1 : k + 5]
        if np.ptp(before) > 0.5 * rate or np.ptp(after) > 0.5 * rate:
            continue
        if after[0] - before[-1] > 0.25 * rate:
            continue

        slope_in, start_in = np.polyfit(before, forward[before], 1)
        slope_out, start_out = np.polyfit(after, forward[after], 1)
        speed_in = -slope_in * metres_per_second
        speed_out = slope_out * metres_per_second
        if speed_in <= 0.15 or speed_out <= 0.15:
            continue

        meeting = (start_in - start_out) / (slope_out - slope_in)
        contact = int(round(meeting))
        if not before[-1] - 1 <= meeting <= after[0] + 1:
            continue
        gap = np.hypot(
            start_in + slope_in * meeting - forward_racket[contact],
            np.interp(meeting, frames, height[frames]) - data.path_y[contact],
        )
        if gap < NEAR_RACKET * info["pixels_per_metre"]:
            error_in = np.std(forward[before] - slope_in * before - start_in)
            error_out = np.std(forward[after] - slope_out * after - start_out)
            found.append((error_in + error_out, contact, speed_in, speed_out))

    contacts = []
    for _, contact, speed_in, speed_out in sorted(found):  # keep the cleanest fit for each hit
        if all(abs(contact - other[0]) > 0.4 * rate for other in contacts):
            contacts.append((contact, speed_in, speed_out))
    return sorted(contacts)


def find_swings(data, info):
    rate = info["rate"]
    forward_speed = np.where(data.velocity_x > 0, data.speed, 0)
    contacts = find_contacts(data, info)
    ball_seen = len(contacts) > 0
    if not ball_seen:  # use the moment of top speed instead
        peaks, _ = find_peaks(
            forward_speed, height=0.5 * forward_speed.max(), distance=max(1, int(0.5 * rate))
        )
        contacts = [(peak, DEFAULTS["ball_speed_in"], np.nan) for peak in peaks]

    seen = np.flatnonzero(data.racket_seen)
    swings = []
    for contact, speed_in, speed_out in contacts:
        if not data.followed[contact]:
            continue

        # The swing runs between the two moments when the racket is almost still.
        first = max(0, contact - int(0.4 * rate))
        last = min(len(data) - 1, contact + int(0.3 * rate))
        near = int(0.15 * rate)
        near_start = max(0, contact - near)
        peak = near_start + int(forward_speed[near_start : contact + near + 1].argmax())
        slow = np.flatnonzero(data.speed < 0.25 * data.speed[peak])
        start = max(slow[(slow < min(peak, contact)) & (slow > first)], default=first)
        end = min(slow[(slow > max(peak, contact)) & (slow < last)], default=last)

        at_contact = data.iloc[contact]
        swing = data.iloc[start : end + 1]
        sharp = seen[np.abs(seen - contact).argmin()]  # nearest frame with a clear racket
        angle = data.racket_angle[sharp]
        path_angle = np.degrees(np.arctan2(at_contact.velocity_y, at_contact.velocity_x))
        wrist_range = np.nan
        if swing.wrist_angle.count() >= 5:
            wrist_range = np.ptp(swing.wrist_angle.quantile([0.1, 0.9]))

        swings.append(
            {
                "start": start,
                "peak": peak,
                "contact": contact,
                "end": end,
                "ball_seen": ball_seen,
                "racket_speed": at_contact.speed,
                "top_speed": max(data.speed[peak], at_contact.speed),
                "timing_ms": (contact - peak) / rate * 1000,
                "racket_angle": angle,
                "angle_error": min(45, data.angle_error[sharp] + 10 * abs(sharp - contact)),
                "roundness": data.roundness[sharp],
                "path_angle": path_angle,
                "contact_angle": path_angle + angle,
                "swing_time": (end - start) / rate,
                "rotation": swing.rotation.abs().max(),
                "torque": swing.torque.abs().max(),
                "power": swing.power.max(),
                "wrist_range": wrist_range,
                "ball_speed_in": speed_in,
                "ball_speed_out": speed_out,
            }
        )

    swings = pd.DataFrame(swings)
    if len(swings):
        swings["clear"] = swings.angle_error < CLEAR_ANGLE
        swings["direction_clear"] = swings.clear & (swings.racket_speed / rate < LONGEST_JUMP)
        swings["spin"] = predict(swings).spin
    return swings


def to_json(value):
    """Rounds the numbers, and uses None where nothing was measured."""
    if isinstance(value, dict):
        return {key: to_json(item) for key, item in value.items()}
    if isinstance(value, (list, tuple, np.ndarray, pd.Series)):
        return [to_json(item) for item in value]
    if isinstance(value, (bool, np.bool_)):
        return bool(value)
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, (float, np.floating)):
        return None if np.isnan(value) else round(float(value), 3)
    return value


def analyse_video(
    video, hand="right", start=0, seconds=10, slow_motion=None, save_to=None, progress=None
):
    """Measures a video. With save_to, also saves the clip, the result and a spreadsheet."""
    fps, size, total, batches = read_frames(video, start, seconds)
    writer = None
    if save_to:
        save_to = Path(save_to)
        save_to.mkdir(parents=True, exist_ok=True)
        codec = cv2.VideoWriter_fourcc(*"avc1")
        writer = cv2.VideoWriter(str(save_to / "clip.mp4"), codec, fps, size)

    def each_frame(done, total, frame):
        if writer:
            writer.write(frame)
        if progress:
            progress(done, total, frame)

    tracked = track(batches, hand, total, each_frame)
    if writer:
        writer.release()
    if tracked.racket_x.count() < 10:
        raise ValueError(
            "The racket could not be followed. "
            "Use a clear view from the side with the whole arm in the picture."
        )

    data, info = measure(tracked, fps, slow_motion)
    swings = find_swings(data, info)
    if swings.empty:
        raise ValueError(
            "No clear swing was found. "
            "Try another part of the video, or a clearer view from the side."
        )

    series = {"speed": data.speed.where(data.followed)}
    for name in ("time", "racket_angle", "rotation", "power", "path_x", "path_y"):
        series[name] = data[name]
    series["arm"] = data[ARM_COLUMNS].to_numpy()
    series["racket"] = data[RACKET_COLUMNS].where(data.racket_seen).to_numpy()
    series["ball"] = data[["ball_x", "ball_y"]].to_numpy()

    result = to_json(
        {
            "name": Path(video).stem,
            "hand": hand,
            "size": size,
            "frames": len(data),
            "info": info,
            "swings": swings.to_dict("records"),
            "tips": give_tips(swings, info),
            "series": series,
        }
    )
    if save_to:
        (save_to / "result.json").write_text(json.dumps(result, separators=(",", ":")))
        data.to_csv(save_to / "measurements.csv", index=False)
    return result


def video_from_user():
    """The video and the hand from the command line, or typed in when run from an editor."""
    if len(sys.argv) > 1:
        video = sys.argv[1]
        hand = "left" if "left" in sys.argv[2:] else "right"
    else:
        video = input("Path to your video: ").strip().strip("'\"")
        hand = "left" if input("Left or right handed? ").strip().lower() == "left" else "right"
    if not Path(video).is_file():
        sys.exit(f"There is no video at {video}")
    return Path(video), hand


def show_progress(done, total, frame):
    print(f"\rFrame {done} of {total}", end="", flush=True)


def print_result(result):
    print()
    for number, swing in enumerate(result["swings"], 1):
        print(
            f"Swing {number}: {swing['racket_speed']} m/s at contact, "
            f"racket {swing['racket_angle']}°, estimated spin {swing['spin']} rev/s"
        )
    for tip in result["tips"]:
        print(f"\n{tip['title']} ({tip['level']})")
        print(f"  {tip['found']}")
        print(f"  {tip['change']}")
        print(f"  Why: {tip['why']}")


if __name__ == "__main__":
    video, hand = video_from_user()
    try:
        result = analyse_video(video, hand, progress=show_progress)
    except ValueError as problem:
        sys.exit(f"\n{problem}")
    print_result(result)
