// Level themes (X01-R04, FE-NAV-04). Identity, colors, covers and tap targets never change between
// levels; only the type ramp, one spacing step and the illustration density do.
// CommonJS so tailwind.config.js can require it; typed through levels.d.ts.

/** Text roles, smallest first. Caption 13 is the floor; body text is never below 16 (X01-R03). */
const TEXT_ROLES = [
  'caption',
  'secondary',
  'body',
  'lead',
  'row',
  'action',
  'cover-title',
  'title',
  'hero',
];

const FLOOR = { caption: 13, body: 16 };

// [size, lineHeight] in px. Primary comes from the X01 design table; secondary and advanced step
// each role down (derived), never below the floors.
const ramps = {
  primary: {
    caption: [13, 18],
    secondary: [15, 21],
    body: [17, 26],
    lead: [20, 30],
    row: [20, 26],
    action: [20, 24],
    'cover-title': [22, 22],
    title: [30, 36],
    hero: [48, 46],
  },
  secondary: {
    caption: [13, 18],
    secondary: [14, 20],
    body: [16, 24],
    lead: [18, 27],
    row: [18, 24],
    action: [18, 22],
    'cover-title': [20, 20],
    title: [26, 32],
    hero: [40, 39],
  },
  advanced: {
    caption: [13, 18],
    secondary: [13, 18],
    body: [16, 24],
    lead: [17, 25],
    row: [17, 22],
    action: [18, 22],
    'cover-title': [18, 18],
    title: [24, 30],
    hero: [36, 35],
  },
};

const levels = {
  primary: { ramp: ramps.primary, spacingStep: 0, illustration: 'rich', readAloud: 'prominent' },
  secondary: {
    ramp: ramps.secondary,
    spacingStep: -1,
    illustration: 'reduced',
    readAloud: 'available',
  },
  advanced: {
    ramp: ramps.advanced,
    spacingStep: -1,
    illustration: 'reduced',
    readAloud: 'available',
  },
};

/** CSS variable names behind the Tailwind `text-*` sizes. */
const sizeVar = (role) => `--text-${role}`;
const lineVar = (role) => `--leading-${role}`;

/** The CSS variables a level sets, e.g. `{ '--text-body': '17px', '--leading-body': '26px' }`. */
function levelVariables(level) {
  const ramp = levels[level].ramp;
  return Object.fromEntries(
    TEXT_ROLES.flatMap((role) => [
      [sizeVar(role), `${ramp[role][0]}px`],
      [lineVar(role), `${ramp[role][1]}px`],
    ]),
  );
}

module.exports = { TEXT_ROLES, FLOOR, levels, levelVariables, sizeVar, lineVar };
