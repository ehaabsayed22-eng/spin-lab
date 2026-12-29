import numpy as np

GRAVITY = 9.81
AIR_DENSITY = 1.2
TABLE_LENGTH = 2.74
NET_HEIGHT = 0.1525
DRIVE_TIME = 0.03   # seconds the wrist torque acts before contact
RUBBER_GRIP = 0.4   # sideways bounce of the rubber: 0 = dead, 1 = perfectly elastic

DEFAULTS = {
    "racket_angle": 25,       # degrees the face is closed (tilted forward) from vertical
    "contact_angle": 55,      # degrees between swing path and face normal: 0 = flat hit, 90 = pure brush
    "hand_speed": 6.0,        # m/s
    "angular_velocity": 15.0, # rad/s
    "torque": 1.5,            # N m
    "friction": 0.9,
    "racket_mass": 0.18,      # kg
    "hit_distance": 0.16,     # m from wrist to contact point
    "ball_mass": 0.0027,      # kg
    "ball_radius": 0.02,      # m
    "bounce": 0.8,            # coefficient of restitution of the rubber
    "ball_speed_in": 4.0,     # m/s
    "spin_in": 0,             # rev/s, positive = topspin
}


def racket_inertia(mass, hit_distance):
    # disc about its own diameter, moved to the wrist with the parallel axis theorem
    return mass * 0.075**2 / 4 + mass * hit_distance**2


def swing(p):
    inertia = racket_inertia(p["racket_mass"], p["hit_distance"])
    acceleration = p["torque"] / inertia
    angular_velocity = p["angular_velocity"] + acceleration * DRIVE_TIME
    return {
        "inertia": inertia,
        "angular_acceleration": acceleration,
        "angular_velocity": angular_velocity,
        "power": p["torque"] * angular_velocity,
        "racket_speed": p["hand_speed"] + angular_velocity * p["hit_distance"],
    }


def collide(velocity, spin, surface_velocity, normal, bounce, friction, grip, mass, radius, surface_mass=np.inf):
    tangent = np.array([-normal[1], normal[0]])
    relative = velocity - surface_velocity
    slip = relative @ tangent + spin * radius

    reduced_mass = 1 / (1 / mass + 1 / surface_mass)
    normal_impulse = -(1 + bounce) * reduced_mass * (relative @ normal)

    # A hollow ball has I = 2/3 m r^2, so stopping the slip takes 0.4 m * slip.
    # Friction cannot push harder than mu * normal impulse.
    grip_impulse = 0.4 * mass * (1 + grip) * abs(slip)
    friction_impulse = -np.sign(slip) * min(grip_impulse, friction * normal_impulse)

    velocity = velocity + (normal_impulse * normal + friction_impulse * tangent) / mass
    spin = spin + friction_impulse * radius / (2 / 3 * mass * radius**2)
    return velocity, spin


def hit(p):
    s = swing(p)
    tilt = np.radians(p["racket_angle"])
    contact = np.radians(p["contact_angle"])
    normal = np.array([np.cos(tilt), -np.sin(tilt)])
    tangent = np.array([np.sin(tilt), np.cos(tilt)])
    racket_velocity = s["racket_speed"] * (np.cos(contact) * normal + np.sin(contact) * tangent)

    velocity, spin = collide(
        np.array([-p["ball_speed_in"], 0.0]), p["spin_in"] * 2 * np.pi, racket_velocity, normal,
        p["bounce"], p["friction"], RUBBER_GRIP, p["ball_mass"], p["ball_radius"], p["racket_mass"])
    return s | {"velocity": velocity, "spin": spin, "racket_velocity": racket_velocity,
                "ball_speed": np.linalg.norm(velocity), "spin_rps": spin / (2 * np.pi)}


def fly(velocity, spin, p, start=(-0.3, 0.25), time=1.2, dt=0.001):
    # x runs along the table (0 to 2.74 m) and y is the height above it
    position = np.array(start, dtype=float)
    mass, radius = p["ball_mass"], p["ball_radius"]
    air = 0.5 * AIR_DENSITY * np.pi * radius**2 / mass
    path = [position.copy()]
    for _ in range(int(time / dt)):
        speed = np.linalg.norm(velocity)
        lift = np.sign(spin) / (2 + speed / (radius * abs(spin) + 1e-9))
        drag_acceleration = -air * 0.4 * speed * velocity
        magnus_acceleration = air * lift * speed * np.array([velocity[1], -velocity[0]])
        velocity = velocity + (drag_acceleration + magnus_acceleration + [0, -GRAVITY]) * dt
        position = position + velocity * dt
        if position[1] < radius and velocity[1] < 0 and 0 < position[0] < TABLE_LENGTH:
            velocity, spin = collide(velocity, spin, np.zeros(2), np.array([0.0, 1.0]), 0.9, 0.25, 0, mass, radius)
        path.append(position.copy())
    return np.array(path)
