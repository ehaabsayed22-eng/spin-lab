const side = (value, up, down, none) =>
  value > 0 ? `${value}° ${up}` : value < 0 ? `${-value}° ${down}` : none;

export const SETTINGS = {
  racket_angle: {
    label: "Racket angle",
    low: -60,
    high: 60,
    step: 1,
    show: v => side(v, "closed", "open", "Upright"),
    note: "How far the racket leans. Closed leans forwards, open leans back.",
  },
  contact_angle: {
    label: "Brush angle",
    low: -80,
    high: 80,
    step: 1,
    show: v => side(v, "up", "down", "Flat hit"),
    note: "How much the swing brushes the ball instead of hitting it straight on.",
  },
  hand_speed: {
    label: "Hand speed",
    low: 0,
    high: 15,
    step: 0.5,
    show: v => `${v} m/s`,
    note: "How fast your hand moves forwards.",
  },
  torque: {
    label: "Wrist snap",
    low: 0,
    high: 5,
    step: 0.1,
    show: v => `${v} N·m`,
    note: "How hard your wrist twists the racket just before the hit.",
  },
  angular_velocity: {
    label: "Wrist speed",
    low: 0,
    high: 50,
    step: 1,
    show: v => `${v} rad/s`,
    note: "How fast the wrist is already turning before the snap.",
  },
  friction: {
    label: "Rubber grip",
    low: 0,
    high: 1.5,
    step: 0.05,
    show: v => v.toFixed(2),
    note: "How well the rubber holds the ball. Old, dusty rubber grips less.",
  },
  bounce: {
    label: "Rubber bounce",
    low: 0.4,
    high: 0.95,
    step: 0.01,
    show: v => `${Math.round(v * 100)}%`,
    note: "How much speed the ball keeps when it bounces off the rubber.",
  },
  ball_speed_in: {
    label: "Incoming speed",
    low: 0,
    high: 15,
    step: 0.5,
    show: v => `${v} m/s`,
    note: "How fast the ball comes towards you.",
  },
  spin_in: {
    label: "Incoming spin",
    low: -80,
    high: 80,
    step: 5,
    show: v => side(v, "topspin", "backspin", "None").replace("°", " rev/s"),
    note: "The spin your opponent gave the ball.",
  },
  racket_mass: {
    label: "Racket weight",
    low: 0.12,
    high: 0.25,
    step: 0.005,
    show: v => `${Math.round(v * 1000)} g`,
    note: "A heavier racket hits harder but is harder to turn.",
  },
  hit_distance: {
    label: "Hit point",
    low: 0.08,
    high: 0.24,
    step: 0.01,
    show: v => `${Math.round(v * 100)} cm`,
    note: "How far from your wrist the ball touches the racket.",
  },
};
export const USUAL = {
  angular_velocity: 15,
  friction: 0.9,
  bounce: 0.8,
  ball_speed_in: 4,
  spin_in: 0,
  racket_mass: 0.18,
  hit_distance: 0.16,
};
export const SHOTS = {
  Loop: { racket_angle: 15, contact_angle: 65, hand_speed: 6, angular_velocity: 15, torque: 1.5 },
  Drive: { racket_angle: 4, contact_angle: 25, hand_speed: 5, angular_velocity: 8, torque: 0.6 },
  Smash: { racket_angle: 8, contact_angle: 30, hand_speed: 9, angular_velocity: 22, torque: 2.5 },
  Chop: {
    racket_angle: -35,
    contact_angle: -70,
    hand_speed: 2.5,
    angular_velocity: 8,
    torque: 0.5,
  },
};
export const sameShot = values =>
  Object.keys(SHOTS).find(name =>
    Object.entries({ ...USUAL, ...SHOTS[name] }).every(
      ([key, value]) => Math.abs(values[key] - value) < 1e-6,
    ),
  );
export const spinName = spin =>
  Math.abs(spin) < 1 ? "Almost none" : spin > 0 ? "Topspin" : "Backspin";
export const address = values =>
  new URLSearchParams(
    Object.entries(values).map(([key, value]) => [key, +value.toFixed(3)]),
  ).toString();
export function fromAddress(fallback) {
  const given = [...new URLSearchParams(location.search)].filter(
    ([key, value]) => key in SETTINGS && value !== "" && !isNaN(value),
  );
  return {
    ...USUAL,
    ...fallback,
    ...Object.fromEntries(
      given.map(([key, value]) => [
        key,
        Math.min(SETTINGS[key].high, Math.max(SETTINGS[key].low, +value)),
      ]),
    ),
  };
}
