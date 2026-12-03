// Motion tokens (X01-R05). With Reduce Motion on, lift, scale, entrance and avatar loops are
// removed and the state stays visible through the ring and the surface step.
const duration = { fast: 150, base: 200, slow: 250, hero: 300 };

// Cubic bezier control points, for Reanimated `Easing.bezier(...)`.
const easing = {
  standard: [0.2, 0, 0, 1],
  enter: [0, 0, 0, 1],
  exit: [0.3, 0, 1, 1],
};

// Cards lift 2-4 px on focus, hover or press and may scale to at most 1.03, without moving the layout.
const lift = { small: 2, large: 4 };
const scaleMax = 1.03;

// One horizontal shake for a wrong PIN, in px (none under Reduce Motion).
const shake = { distance: 10, step: 60 };

module.exports = { duration, easing, lift, scaleMax, shake };
