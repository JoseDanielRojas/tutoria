import { screen } from '@testing-library/react-native';

type Element = ReturnType<typeof screen.queryAllByRole>[number];

const CONTROL_ROLES = ['button', 'imagebutton', 'radio', 'checkbox', 'link', 'switch'] as const;

function textOf(node: Element | string): string {
  if (typeof node === 'string') return node;
  if (node.props.accessibilityElementsHidden) return '';
  return node.children.map((child) => textOf(child as Element | string)).join('');
}

/** The name a screen reader announces for a control: its label, else its text (M03-R19). */
function accessibleName(node: Element): string {
  const label: unknown = node.props.accessibilityLabel ?? node.props['aria-label'];
  return typeof label === 'string' && label.trim() ? label.trim() : textOf(node).trim();
}

/**
 * Every control on screen (buttons, radios, image buttons...) has a name a screen reader can
 * announce (M03-AC11). Returns the names so a test can also check specific ones.
 */
export function expectNamedControls(): string[] {
  const controls = CONTROL_ROLES.flatMap((role) =>
    screen.queryAllByRole(role).map((node) => ({ role, name: accessibleName(node) })),
  );
  expect(controls.length).toBeGreaterThan(0);
  expect(controls.filter(({ name }) => name === '').map(({ role }) => role)).toEqual([]);
  return controls.map(({ name }) => name);
}
