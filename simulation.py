"""
Table tennis physics: the hit, the flight, the bounce and the net.

x runs along the table and y is up, in metres. Topspin is positive.
Run this file to see four shots and check the physics.
"""

import numpy as np

GRAVITY = 9.81
AIR_DENSITY = 1.2
TABLE_LENGTH = 2.74
NET_HEIGHT = 0.1525
NET = TABLE_LENGTH / 2
START = (-0.3, 0.25)  # where the racket meets the ball
DRIVE_TIME = 0.03  # seconds the wrist pushes before contact
RUBBER_GRIP = 0.4  # sideways bounce of the rubber: 0 = dead, 1 = perfectly elastic

DEFAULTS = {
    "racket_angle": 25,  # degrees the racket leans forwards from upright
    "contact_angle": 55,  # 0 = flat hit, 90 = pure brush
    "hand_speed": 6.0,  # m/s
    "angular_velocity": 15.0,  # rad/s, how fast the wrist is already turning
    "torque": 1.5,  # N m
    "friction": 0.9,
    "bounce": 0.8,  # speed kept when the ball bounces off the rubber
    "ball_speed_in": 4.0,  # m/s
    "spin_in": 0,  # rev/s
    "racket_mass": 0.18,  # kg
    "hit_distance": 0.16,  # m from the wrist to where the ball hits
    "ball_mass": 0.0027,  # kg
    "ball_radius": 0.02,  # m
}

SHOTS = {
    "Loop": {
        "racket_angle": 15,
        "contact_angle": 65,
        "hand_speed": 6,
        "angular_velocity": 15,
        "torque": 1.5,
    },
    "Drive": {
        "racket_angle": 4,
        "contact_angle": 25,
        "hand_speed": 5,
        "angular_velocity": 8,
        "torque": 0.6,
    },
    "Smash": {
        "racket_angle": 8,
        "contact_angle": 30,
        "hand_speed": 9,
        "angular_velocity": 22,
        "torque": 2.5,
    },
    "Chop": {
        "racket_angle": -35,
        "contact_angle": -70,
        "hand_speed": 2.5,
        "angular_velocity": 8,
        "torque": 0.5,
    },
}


def racket_inertia(mass, hit_distance):
    # a disc, moved to the wrist with the parallel axis theorem
    return mass * 0.075**2 / 4 + mass * hit_distance**2


def swing(p):
    acceleration = p["torque"] / racket_inertia(p["racket_mass"], p["hit_distance"])
    angular_velocity = p["angular_velocity"] + acceleration * DRIVE_TIME
    return {
        "angular_acceleration": acceleration,
        "angular_velocity": angular_velocity,
        "power": p["torque"] * angular_velocity,
        "racket_speed": p["hand_speed"] + angular_velocity * p["hit_distance"],
    }


def collide(
    velocity,
    spin,
    surface_velocity,
    normal,
    bounce,
    friction,
    grip,
    mass,
    radius,
    surface_mass=np.inf,
):
    """Bounces the ball off a surface and returns its new velocity and spin."""
    tangent = np.array([-normal[1], normal[0]])
    relative = velocity - surface_velocity
    closing_speed = relative @ normal
    if closing_speed >= 0:
        return velocity, spin

    slip = relative @ tangent + spin * radius
    push = -(1 + bounce) * closing_speed / (1 / mass + 1 / surface_mass)

    # A hollow ball has I = 2/3 m r^2, which gives the 2.5 here.
    # Friction can't pull harder than mu * push.
    stop_slip = (1 + grip) * abs(slip) / (2.5 / mass + 1 / surface_mass)
    rub = -np.sign(slip) * min(stop_slip, friction * push)

    new_velocity = velocity + (push * normal + rub * tangent) / mass
    new_spin = spin + rub * radius / (2 / 3 * mass * radius**2)
    return new_velocity, new_spin


def hit(changes={}):
    """The moment of contact. Anything not given keeps its value from DEFAULTS."""
    p = DEFAULTS | changes
    s = swing(p)
    tilt = np.radians(p["racket_angle"])
    brush = np.radians(p["contact_angle"])
    normal = np.array([np.cos(tilt), -np.sin(tilt)])
    up_the_face = np.array([np.sin(tilt), np.cos(tilt)])
    direction = np.cos(brush) * normal + np.sin(brush) * up_the_face

    # The incoming ball travels the other way, so its topspin turns the other way too.
    velocity_in = np.array([-p["ball_speed_in"], 0.0])
    spin_in = -p["spin_in"] * 2 * np.pi

    velocity, spin = collide(
        velocity_in,
        spin_in,
        s["racket_speed"] * direction,
        normal,
        p["bounce"],
        p["friction"],
        RUBBER_GRIP,
        p["ball_mass"],
        p["ball_radius"],
        p["racket_mass"],
    )
    return s | {
        "velocity": velocity,
        "spin": spin,
        "spin_rps": spin / (2 * np.pi),
        "ball_speed": np.linalg.norm(velocity),
        "launch_angle": np.degrees(np.arctan2(velocity[1], velocity[0])),
        "normal": normal,
        "direction": direction,
    }


def cross_net(before, after):
    """The ball's height at the net, and the gap between the ball and the top of the net."""
    step = after - before
    height = before[1] + step[1] * (NET - before[0]) / step[0]
    gap = height - NET_HEIGHT
    if gap > 0:
        gap = gap * step[0] / np.linalg.norm(step)
    return height, gap - DEFAULTS["ball_radius"]


def fly(velocity, spin, start=START, time=1.2, dt=0.001):
    """Follows the ball. Each row is x, y and how far the ball has turned (rad)."""
    mass = DEFAULTS["ball_mass"]
    radius = DEFAULTS["ball_radius"]
    air = 0.5 * AIR_DENSITY * np.pi * radius**2 / mass

    position = np.array(start, dtype=float)
    turned = 0.0
    landed = False
    path = [[*position, turned]]
    steps = int(time / dt)

    while len(path) <= steps:
        speed = np.linalg.norm(velocity)
        lift = np.sign(spin) / (2 + speed / (radius * abs(spin) + 1e-9))
        drag = -air * 0.4 * speed * velocity
        magnus = air * lift * speed * np.array([velocity[1], -velocity[0]])
        velocity = velocity + (drag + magnus + [0, -GRAVITY]) * dt
        before = position
        position = position + velocity * dt
        turned += spin * dt

        hits_table = position[1] < radius <= before[1] and 0 < position[0] < TABLE_LENGTH
        if hits_table:
            position[1] = radius
            landed = True
            up = np.array([0.0, 1.0])
            velocity, spin = collide(velocity, spin, np.zeros(2), up, 0.9, 0.25, 0, mass, radius)

        if before[0] < NET <= position[0]:
            height, gap = cross_net(before, position)
            if height > 0 and gap < 0:
                position = np.array([NET - radius, min(height, NET_HEIGHT + radius - 0.001)])
                velocity = velocity * [-0.08, 0.3]
                spin = spin * 0.2

        path.append([*position, turned])
        if not landed and position[1] > 0:  # still in the air, so keep going
            steps = max(steps, len(path) + int(0.2 / dt))
    return np.array(path)


def measure(path, dt=0.001):
    """Where the ball first lands (m), its gap over the net (m) and its speed after the bounce (m/s)."""
    x, y, _ = path.T
    radius = DEFAULTS["ball_radius"]

    crossed = np.flatnonzero(x >= NET)
    caught = np.flatnonzero(x == NET - radius)
    clearance = None
    if len(crossed):
        i = crossed[0]
        clearance = float(cross_net(path[i - 1, :2], path[i, :2])[1])
    elif len(caught):
        clearance = float(y[caught[0]]) - NET_HEIGHT - radius

    bounces = np.flatnonzero(y == radius)
    if len(bounces) == 0:
        return None, clearance, None
    first = bounces[0]
    step = path[first + 2, :2] - path[first + 1, :2]
    return float(x[first]), clearance, float(np.hypot(*step) / dt)


def outcome(landing, clearance):
    over_net = clearance is not None and clearance > 0
    never_crossed = clearance is None
    if landing is not None and landing < NET and (over_net or never_crossed):
        return "own side"
    if never_crossed or clearance < -NET_HEIGHT - DEFAULTS["ball_radius"]:
        return "short"
    if clearance < 0:
        return "net"
    return "long" if landing is None else "in"


def check_physics():
    mass = DEFAULTS["ball_mass"]
    radius = DEFAULTS["ball_radius"]
    inertia = 2 / 3 * mass * radius**2
    still, up = np.zeros(2), np.array([0.0, 1.0])

    def energy(velocity, spin):
        return mass * velocity @ velocity / 2 + inertia * spin**2 / 2

    v, w = np.array([3.0, -4.0]), 60.0
    v2, w2 = collide(v, w, still, up, 1, 9, 1, mass, radius)
    assert np.isclose(energy(v2, w2), energy(v, w)), "a perfect bounce keeps all the energy"

    v2, w2 = collide(v, w, still, up, 0.8, 0.3, 0.4, mass, radius)
    assert energy(v2, w2) < energy(v, w), "a real bounce loses some"
    assert np.isclose(
        -mass * radius * (v2 - v)[0], inertia * (w2 - w)
    ), "friction changes speed and spin together"

    assert np.isclose(hit({"friction": 0})["spin"], 0), "no grip, no spin"

    height = fly(still, 0.0, start=(-1, 2), time=0.1)[100, 1]
    assert np.isclose(2 - height, GRAVITY * 0.1**2 / 2, rtol=0.02), "a ball falls half g t squared"

    top, flat, back = [measure(fly(np.array([5.3, 2.3]), spin))[0] for spin in (300, 0, -190)]
    assert top < flat < back, "topspin lands early and backspin lands late"

    high = hit({"contact_angle": 80, "racket_angle": -60, "hand_speed": 15})
    assert fly(high["velocity"], high["spin"])[-1, 1] < 0, "a very high ball still comes down"

    for angle in range(-60, 61):
        shot = hit(SHOTS["Loop"] | {"racket_angle": angle})
        path = fly(shot["velocity"], shot["spin"])
        landing, clearance, _ = measure(path)
        stopped = NET - radius in path[:, 0]
        assert (outcome(landing, clearance) == "net") == stopped, "the net stops the ball"


if __name__ == "__main__":
    for name, changes in SHOTS.items():
        shot = hit(changes)
        landing, clearance, _ = measure(fly(shot["velocity"], shot["spin"]))
        print(
            f"{name:6} spin {shot['spin_rps']:4.0f} rev/s   ball {shot['ball_speed']:4.1f} m/s   "
            f"lands at {landing:.2f} m   {outcome(landing, clearance)}"
        )
    check_physics()
    print("All physics checks passed")
