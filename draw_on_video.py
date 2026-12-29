"""
Measures a video and draws the arm, the racket, the ball and the numbers on it.

    python draw_on_video.py my_swing.mp4            for a right-handed player
    python draw_on_video.py my_swing.mp4 left       for a left-handed player

The new video and the measurements are saved in results/<video name>/.
"""

import sys
from pathlib import Path

import cv2
import numpy as np

from video_analysis import analyse_video, print_result, show_progress, video_from_user

# colours are blue, green, red
ORANGE = (42, 138, 255)
BLUE = (255, 182, 53)
WHITE = (255, 255, 255)
BLACK = (0, 0, 0)
TRAIL = 14  # frames of racket path shown behind the racket


def pixels(numbers):
    if None in numbers:
        return None
    return np.round(numbers).astype(int).reshape(-1, 2)


def draw_trail(frame, rackets, thick):
    points = [pixels(racket[:2]) for racket in rackets]
    for before, after in zip(points, points[1:]):
        if before is not None and after is not None:
            cv2.line(frame, before[0].tolist(), after[0].tolist(), ORANGE, thick, cv2.LINE_AA)


def draw_text(frame, lines, thick):
    for number, line in enumerate(lines, 1):
        corner = (8 * thick, 14 * thick * number)
        for colour, width in ((BLACK, 3 * thick), (WHITE, thick)):  # dark edge, then the letters
            cv2.putText(
                frame,
                line,
                corner,
                cv2.FONT_HERSHEY_SIMPLEX,
                0.35 * thick,
                colour,
                width,
                cv2.LINE_AA,
            )


def draw(frame, result, i):
    series = result["series"]
    thick = max(2, min(frame.shape[:2]) // 240)
    draw_trail(frame, series["racket"][max(0, i - TRAIL) : i + 1], thick)

    arm = pixels(series["arm"][i])
    if arm is not None:
        cv2.polylines(frame, [arm], False, BLUE, thick, cv2.LINE_AA)
        for joint in arm:
            cv2.circle(frame, joint.tolist(), 2 * thick, BLUE, -1, cv2.LINE_AA)

    racket = series["racket"][i]
    if None not in racket:
        x, y, width, length, angle = racket
        cv2.ellipse(frame, ((x, y), (width, length), angle), ORANGE, thick, cv2.LINE_AA)

    ball = pixels(series["ball"][i])
    if ball is not None:
        cv2.circle(frame, ball[0].tolist(), 5 * thick, WHITE, thick, cv2.LINE_AA)

    speed = series["speed"][i]
    angle = series["racket_angle"][i]
    speed_text = "not visible" if speed is None else f"{speed:.1f} m/s"
    angle_text = "not visible"
    if angle is not None:
        angle_text = f"{abs(angle):.0f} degrees {'closed' if angle > 0 else 'open'}"
    started = sum(i >= swing["start"] for swing in result["swings"])
    lines = [
        f"Racket speed: {speed_text}",
        f"Racket angle: {angle_text}",
        f"Swing {started} of {len(result['swings'])}",
    ]
    draw_text(frame, lines, thick)
    return frame


def draw_video(result, folder):
    clip = cv2.VideoCapture(str(folder / "clip.mp4"))
    codec = cv2.VideoWriter_fourcc(*"avc1")
    fps, size = result["info"]["fps"], tuple(result["size"])
    writer = cv2.VideoWriter(str(folder / "overlay.mp4"), codec, fps, size)
    for i in range(result["frames"]):
        ok, frame = clip.read()
        if not ok:
            break
        writer.write(draw(frame, result, i))
    writer.release()


if __name__ == "__main__":
    video, hand = video_from_user()
    folder = Path("results") / video.stem
    try:
        result = analyse_video(video, hand, save_to=folder, progress=show_progress)
    except ValueError as problem:
        sys.exit(f"\n{problem}")
    draw_video(result, folder)
    print_result(result)
    print(f"\nSaved in {folder}")
