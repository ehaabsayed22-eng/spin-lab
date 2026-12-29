"""Turns the measured swings into seven short tips."""

import numpy as np
import pandas as pd

from simulation import hit

GOOD, WORK, UNSURE = "Good", "Work on this", "Not sure"
FACING_CAMERA = 0.7  # an outline rounder than this means the player hits towards the camera
FAST_FILM = 100  # real frames per second needed to measure power

FILM_SIDE_ON = "Film from right beside the table, with the camera level with the racket."
FILM_FAST = "Film in slow motion at 120 or 240 frames per second, in bright light."
USE_CLEAR_BALL = "Use a ball that stands out from the background."
ONE_CAMERA = "One camera cannot see movement towards it or away from it."


def predict(swings, close=0, brush=0, speed=None):
    """Puts the swings through the physics, with optional changes to the technique."""
    rows = []
    for swing in swings.itertuples():
        shot = hit(
            {
                "racket_angle": swing.racket_angle + close,
                "contact_angle": swing.contact_angle + close + brush,
                "hand_speed": swing.racket_speed if speed is None else speed,
                "ball_speed_in": swing.ball_speed_in,
                "angular_velocity": 0,
                "torque": 0,
            }
        )
        rows.append((shot["spin_rps"], shot["ball_speed"]))
    return pd.DataFrame(rows, columns=["spin", "ball_speed"], index=swings.index)


def make_tip(title, level, found, change, why):
    return {"title": title, "level": level, "found": found, "change": change, "why": why}


def spin_words(spin):
    if abs(spin) < 1:
        return "almost no spin"
    return f"{abs(spin):.0f} rev/s of {'topspin' if spin > 0 else 'backspin'}"


def angle_tip(swings, clear, followed):
    title = "Racket angle"
    if len(clear) <= len(swings) / 2:
        return make_tip(
            title,
            UNSURE,
            "The racket was too blurred at contact to read its angle in most swings.",
            FILM_FAST,
            "A racket can turn 90° in 0.05 s, which is one or two frames of normal video.",
        )

    typical = clear.median(numeric_only=True)
    angle, error = typical.racket_angle, typical.angle_error
    found = (
        f"The racket was {abs(angle):.0f}° {'closed' if angle >= 0 else 'open'} "
        f"when it met the ball, give or take {error:.0f}°."
    )
    why = (
        "Tilting the racket turns part of the push into a rub, and rubbing is what spins the ball."
    )

    if angle > 45:
        change = "Open the racket by about 10° so the ball goes up over the net."
        return make_tip(title, WORK, found, change, why)
    if typical.path_angle > 0 and abs(angle - 5) < error:
        change = (
            "That is too close to call. Try one set with the racket a little more closed, "
            "then compare the two."
        )
        return make_tip(title, UNSURE, found, change, why)
    if typical.path_angle > 0 and angle < 5:
        change = "Close the racket a little more."
        if len(followed):
            now = spin_words(predict(clear).spin.median())
            closed = spin_words(predict(clear, close=8).spin.median())
            change += f" In the model, 8° more turns {now} into {closed}."
        else:
            change += " That gives more topspin."
        return make_tip(title, WORK, found, change, why)
    change = "Keep this angle. Try to land every ball in the same spot with it."
    return make_tip(title, GOOD, found, change, why)


def spin_tip(typical, clear, followed, info):
    title = "Spin"
    if followed.empty:
        jump = typical.racket_speed / info["rate"] * 100
        if clear.empty:
            found = "The racket was too blurred to work out the spin."
        else:
            found = (
                f"The racket moves about {jump:.0f} cm between two frames, "
                "so its exact direction at contact is unknown."
            )
        why = "Spin comes from the direction and the tilt of the racket at contact."
        return make_tip(title, UNSURE, found, FILM_FAST, why)

    error = clear.angle_error.median()
    changes = np.linspace(-error, error, 7)
    spins = [predict(followed, close=change).spin.median() for change in changes]
    spin = predict(followed).spin.median()
    found = (
        f"If the ball arrives without spin, this swing gives about {spin_words(spin)}. "
        f"It could be anywhere from {round(min(spins))} to {round(max(spins))}."
    )
    if typical.roundness > FACING_CAMERA:
        return make_tip(title, UNSURE, found, FILM_SIDE_ON, ONE_CAMERA)

    brushed = predict(followed, brush=15).spin.median()
    change = f"Swing 15° more upwards. The model says that gives {spin_words(brushed)}."
    why = (
        "The rubber can only pull as hard as it is pressed, "
        "so spin needs a brush and a firm hit together."
    )
    return make_tip(title, GOOD if abs(spin) > 30 else WORK, found, change, why)


def speed_tip(swings, typical):
    title = "Swing speed"
    why = "Only the speed at the moment of contact reaches the ball."
    if not swings.ball_seen.any():
        found = (
            f"Top speed was about {typical.top_speed:.1f} m/s, "
            "but the ball was not visible at contact."
        )
        return make_tip(title, UNSURE, found, USE_CLEAR_BALL, why)

    share = typical.racket_speed / typical.top_speed
    found = (
        f"The racket was moving at {typical.racket_speed:.1f} m/s at contact, "
        f"which is {share:.0%} of its top speed."
    )
    if typical.roundness > FACING_CAMERA:
        found += " The real speed is higher, because the player hits towards the camera."
        return make_tip(title, UNSURE, found, FILM_SIDE_ON, ONE_CAMERA)
    if share > 0.85:
        change = "You meet the ball near top speed. Next, build a faster swing."
        return make_tip(title, GOOD, found, change, why)

    now = predict(swings).ball_speed.median()
    faster = predict(swings, speed=typical.top_speed).ball_speed.median()
    change = (
        f"Meet the ball at top speed. The model says it would leave at {faster:.0f} m/s "
        f"instead of {now:.0f} m/s."
    )
    return make_tip(title, WORK, found, change, why)


def timing_tip(swings, typical, info):
    title = "Timing"
    if not swings.ball_seen.any():
        found = "The ball was not visible, so the moment of contact is a guess."
        why = "The ball only touches the rubber for about a thousandth of a second."
        return make_tip(title, UNSURE, found, USE_CLEAR_BALL, why)

    frame = 1000 / info["rate"]  # ms
    close_enough = max(25, frame)
    late = typical.timing_ms
    spread = swings.timing_ms.std()
    if spread > max(50, 2 * frame):
        return make_tip(
            title,
            WORK,
            f"Contact moves around by about {spread:.0f} ms from swing to swing.",
            "Start your backswing at the same moment every time, "
            "when the ball bounces on the other side.",
            "A steady start means you meet the ball at the same point of every swing.",
        )
    if abs(late) <= close_enough:
        found = f"Contact comes at top speed, to within {close_enough:.0f} ms."
        why = "At top speed the racket has the most to give."
        return make_tip(title, GOOD, found, "Keep the same rhythm.", why)
    if late > 0:
        found = f"Contact comes {late:.0f} ms after top speed."
        change = "Start the forward swing a little later."
        why = "After top speed the racket is already slowing down."
    else:
        found = f"Contact comes {-late:.0f} ms before top speed."
        change = "Start the forward swing a little earlier."
        why = "Before top speed the racket is still speeding up."
    return make_tip(title, WORK, found, change, why)


def consistency_tip(swings, clear):
    title = "Consistency"
    count = len(swings)
    if count < 3:
        found = (
            "There is only 1 swing here." if count == 1 else f"There are only {count} swings here."
        )
        change = "Film at least three swings in a row."
        why = "You can only see how steady a swing is by comparing several."
        return make_tip(title, UNSURE, found, change, why)

    speed_spread = swings.racket_speed.std() / swings.racket_speed.mean()
    angle_spread = clear.racket_angle.std() if len(clear) > 2 else 0
    found = f"Across {count} swings, speed varies by {speed_spread:.0%}"
    found += f" and racket angle by {angle_spread:.0f}°." if angle_spread else "."
    why = "A few degrees at the racket become tens of centimetres at the far end of the table."
    if speed_spread < 0.15 and angle_spread < 8:
        return make_tip(title, GOOD, found, "Very steady. Now add speed without losing it.", why)
    change = (
        "Do 20 swings without a ball at 70% speed, " "and stop at the same racket angle each time."
    )
    return make_tip(title, WORK, found, change, why)


def wrist_tip(clear):
    title = "Wrist"
    bend = clear.wrist_range.median() if len(clear) else np.nan
    if np.isnan(bend):
        found = "The wrist was blurred or pointed at the camera."
        return make_tip(title, UNSURE, found, FILM_SIDE_ON, ONE_CAMERA)

    level = WORK
    if bend < 25:
        change = "Relax your grip, let the wrist trail behind, then snap it through the ball."
    elif bend > 90:
        change = "Use a shorter wrist action, so the racket stays steady at contact."
    else:
        level = GOOD
        change = "Good wrist. Aim to have the snap peak exactly at contact."
    found = f"The wrist bends through about {bend:.0f}° during the swing."
    why = (
        "A longer lever moves faster at its end, "
        "so a quick wrist adds speed without a bigger swing."
    )
    return make_tip(title, level, found, change, why)


def power_tip(typical, info):
    title = "Power"
    if info["rate"] < FAST_FILM or np.isnan(typical.power):
        found = (
            f"This video has about {info['rate']:.0f} real frames per second, "
            "which is too few to measure power."
        )
        why = "Power is twist times turning speed, and both change within a few hundredths of a second."
        return make_tip(title, UNSURE, found, FILM_FAST, why)

    return make_tip(
        title,
        GOOD if typical.power > 40 else WORK,
        f"The racket turns at up to {typical.rotation:.0f} rad/s, "
        f"with about {typical.power:.0f} W from the wrist.",
        "Turn your hips first, then your arm, then your wrist, so each part adds to the last.",
        "The same twist gives more power once the racket is already turning.",
    )


def give_tips(swings, info):
    typical = swings.median(numeric_only=True)
    clear = swings[swings.clear]
    followed = swings[swings.direction_clear]
    tips = [
        angle_tip(swings, clear, followed),
        spin_tip(typical, clear, followed, info),
        speed_tip(swings, typical),
        timing_tip(swings, typical, info),
        consistency_tip(swings, clear),
        wrist_tip(clear),
        power_tip(typical, info),
    ]
    order = [WORK, GOOD, UNSURE]
    return sorted(tips, key=lambda tip: order.index(tip["level"]))
