// The same physics as simulation.py, so the simulator works without Python.
import { SETTINGS } from "./swing_settings.js";

const GRAVITY = 9.81;
const AIR_DENSITY = 1.2;
const TABLE_LENGTH = 2.74;
const NET = TABLE_LENGTH / 2;
const NET_HEIGHT = 0.1525;
const START = [-0.3, 0.25];
const DRIVE_TIME = 0.03;
const RUBBER_GRIP = 0.4;
const MASS = 0.0027;
const RADIUS = 0.02;
const DT = 0.001;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const radians = degrees => (degrees * Math.PI) / 180;

function range({ low, high }, count) {
  return Array.from({ length: count }, (_, i) => low + ((high - low) * i) / (count - 1));
}

function collide(velocity, spin, surface, normal, bounce, friction, grip, surfaceMass = Infinity) {
  const tangent = [-normal[1], normal[0]];
  const relative = [velocity[0] - surface[0], velocity[1] - surface[1]];
  const closing = dot(relative, normal);
  if (closing >= 0) return [velocity, spin];

  const slip = dot(relative, tangent) + spin * RADIUS;
  const push = (-(1 + bounce) * closing) / (1 / MASS + 1 / surfaceMass);
  const stopSlip = ((1 + grip) * Math.abs(slip)) / (2.5 / MASS + 1 / surfaceMass);
  const rub = -Math.sign(slip) * Math.min(stopSlip, friction * push);

  const newVelocity = [0, 1].map(k => velocity[k] + (push * normal[k] + rub * tangent[k]) / MASS);
  const newSpin = spin + (rub * RADIUS) / ((2 / 3) * MASS * RADIUS ** 2);
  return [newVelocity, newSpin];
}

export function hit(p) {
  const inertia = (p.racket_mass * 0.075 ** 2) / 4 + p.racket_mass * p.hit_distance ** 2;
  const acceleration = p.torque / inertia;
  const angularVelocity = p.angular_velocity + acceleration * DRIVE_TIME;
  const racketSpeed = p.hand_speed + angularVelocity * p.hit_distance;

  const tilt = radians(p.racket_angle);
  const brush = radians(p.contact_angle);
  const normal = [Math.cos(tilt), -Math.sin(tilt)];
  const face = [Math.sin(tilt), Math.cos(tilt)];
  const direction = [0, 1].map(k => Math.cos(brush) * normal[k] + Math.sin(brush) * face[k]);

  const [velocity, spin] = collide(
    [-p.ball_speed_in, 0],
    -p.spin_in * 2 * Math.PI,
    direction.map(value => value * racketSpeed),
    normal,
    p.bounce,
    p.friction,
    RUBBER_GRIP,
    p.racket_mass,
  );
  return {
    angular_acceleration: acceleration,
    angular_velocity: angularVelocity,
    power: p.torque * angularVelocity,
    racket_speed: racketSpeed,
    velocity,
    spin,
    spin_rps: spin / (2 * Math.PI),
    ball_speed: Math.hypot(...velocity),
    normal,
    direction,
  };
}

function crossNet(before, after) {
  const step = [after[0] - before[0], after[1] - before[1]];
  const height = before[1] + (step[1] * (NET - before[0])) / step[0];
  let gap = height - NET_HEIGHT;
  if (gap > 0) gap = (gap * step[0]) / Math.hypot(...step);
  return [height, gap - RADIUS];
}

function fly(velocity, spin) {
  const air = (0.5 * AIR_DENSITY * Math.PI * RADIUS ** 2) / MASS;
  const path = [[...START, 0]];
  let position = START;
  let turned = 0;
  let steps = 1200;
  let landed = false;

  while (path.length <= steps) {
    const speed = Math.hypot(...velocity);
    const lift = Math.sign(spin) / (2 + speed / (RADIUS * Math.abs(spin) + 1e-9));
    const drag = -air * 0.4 * speed;
    const magnus = air * lift * speed;
    velocity = [
      velocity[0] + (drag * velocity[0] + magnus * velocity[1]) * DT,
      velocity[1] + (drag * velocity[1] - magnus * velocity[0] - GRAVITY) * DT,
    ];
    const before = position;
    position = [before[0] + velocity[0] * DT, before[1] + velocity[1] * DT];
    turned += spin * DT;

    const overTable = position[0] > 0 && position[0] < TABLE_LENGTH;
    if (position[1] < RADIUS && before[1] >= RADIUS && overTable) {
      position[1] = RADIUS;
      landed = true;
      [velocity, spin] = collide(velocity, spin, [0, 0], [0, 1], 0.9, 0.25, 0);
    }
    if (before[0] < NET && position[0] >= NET) {
      const [height, gap] = crossNet(before, position);
      if (height > 0 && gap < 0) {
        position = [NET - RADIUS, Math.min(height, NET_HEIGHT + RADIUS - 0.001)];
        velocity = [velocity[0] * -0.08, velocity[1] * 0.3];
        spin *= 0.2;
      }
    }
    path.push([...position, turned]);
    if (!landed && position[1] > 0) steps = Math.max(steps, path.length + 200);
  }
  return path;
}

function measure(path) {
  const crossed = path.findIndex(([x]) => x >= NET);
  const caught = path.findIndex(([x]) => x === NET - RADIUS);
  let clearance = null;
  if (crossed > 0) clearance = crossNet(path[crossed - 1], path[crossed])[1];
  else if (caught >= 0) clearance = path[caught][1] - NET_HEIGHT - RADIUS;

  const first = path.findIndex(([, y]) => y === RADIUS);
  if (first < 0) return { landing: null, clearance, kick: null };
  const [a, b] = [path[first + 1], path[first + 2]];
  return { landing: path[first][0], clearance, kick: Math.hypot(b[0] - a[0], b[1] - a[1]) / DT };
}

function outcome(landing, clearance) {
  const overNet = clearance !== null && clearance > 0;
  if (landing !== null && landing < NET && (clearance === null || overNet)) return "own side";
  if (clearance === null || clearance < -NET_HEIGHT - RADIUS) return "short";
  if (clearance < 0) return "net";
  return landing === null ? "long" : "in";
}

function followBall(velocity, spin) {
  const path = fly(velocity, spin);
  const measured = measure(path);
  return {
    path: path.filter((_, i) => i % 10 === 0),
    ...measured,
    outcome: outcome(measured.landing, measured.clearance),
  };
}

export function simulateFlight(speed, angle, spinRps) {
  const velocity = [speed * Math.cos(radians(angle)), speed * Math.sin(radians(angle))];
  return followBall(velocity, spinRps * 2 * Math.PI);
}

export function simulateShot(swing) {
  const result = hit(swing);
  const sweeps = {};
  for (const name of ["racket_angle", "contact_angle", "friction"]) {
    const x = range(SETTINGS[name], 81);
    sweeps[name] = { x, y: x.map(value => hit({ ...swing, [name]: value }).spin_rps) };
  }
  return {
    ...result,
    ...followBall(result.velocity, result.spin),
    no_spin: followBall(result.velocity, 0).path,
    sweeps,
  };
}

// One result, such as spin_rps, for a whole grid of swings.
export function simulateMap(swing, across, along, result) {
  const columns = range(SETTINGS[along], 61);
  return range(SETTINGS[across], 61).map(a =>
    columns.map(b => hit({ ...swing, [across]: a, [along]: b })[result]),
  );
}
