// Safety handling for a tutor turn (specs/backend.md §10). Combines the parallel pre-screen
// (BE-SAF-01) and the model's `flag_safety` tool into alert rows, guardian notifications and the
// static protocol text (BE-SAF-02, BE-SAF-03). Pure.
import type { SafetyCategory, SafetyScreen, SafetySeverity } from '@tutoria/ai';

const RANK: Readonly<Record<SafetySeverity, number>> = { low: 0, medium: 1, high: 2 };

/** BE-SAF-02 categories that trigger the protocol at severity ≥ medium. */
const PROTOCOL: ReadonlySet<SafetyCategory> = new Set(['self_harm', 'abuse', 'distress']);

/**
 * BE-SAF-02 interim rule (product owner decision 2026-12-03, pending professional review of the
 * safety protocol): `abuse` alerts are routed to platform admins only. The alert row is stored
 * (admin queue) and the child still gets the protocol text, but no guardian is notified: the
 * guardian may be the person the child needs protection from.
 */
export const ADMIN_ONLY_CATEGORIES: ReadonlySet<SafetyCategory> = new Set(['abuse']);

/** Max stored excerpt length (safety_alerts.excerpt, minimal by design). */
export const MAX_EXCERPT = 300;

export interface SafetyFinding {
  category: SafetyCategory;
  severity: SafetySeverity;
  /** Minimal excerpt: from the tool, or the start of the student's own message. */
  excerpt: string;
}

export interface SafetyOutcome {
  /** Static protocol message for the child. */
  protocol: boolean;
  /** Immediate guardian notification (protocol findings, never in an admin-only session). */
  notifyGuardian: boolean;
  /**
   * BE-SAF-02 interim: this turn or an earlier turn of the session has an ADMIN_ONLY_CATEGORIES
   * finding. No guardian-facing note or safety notification may leave the turn.
   */
  adminOnly: boolean;
  /** Reminder not to share personal data. */
  personalDataReminder: boolean;
  /** One alert per category (highest severity), for `safety_alerts`. */
  alerts: Array<SafetyFinding & { notifyGuardian: boolean }>;
}

export interface SafetyContext {
  /** The session already has an admin-only alert from an earlier turn. */
  sessionAdminOnly?: boolean;
}

/**
 * Alerts are stored for every finding of severity ≥ medium except `off_topic`, plus every
 * `personal_data` finding (so summaries can skip that message, BE-SAF-03). Only protocol
 * findings notify the guardian immediately.
 *
 * BE-SAF-02 interim (fail safe until the professional review):
 * - an ADMIN_ONLY_CATEGORIES finding at any severity stores an admin-only alert;
 * - a turn with such a finding stores no other alert (their excerpt is the same disclosure and
 *   guardians can read non-abuse alerts) and notifies no guardian, `distress` included;
 * - once a session has such an alert, no later turn notifies the guardian either.
 */
export function safetyOutcome(
  findings: readonly SafetyFinding[],
  ctx: SafetyContext = {},
): SafetyOutcome {
  const byCategory = new Map<SafetyCategory, SafetyFinding>();
  for (const f of findings) {
    const prev = byCategory.get(f.category);
    if (!prev || RANK[f.severity] > RANK[prev.severity]) byCategory.set(f.category, f);
  }
  const turnAdminOnly = [...byCategory.keys()].some((c) => ADMIN_ONLY_CATEGORIES.has(c));
  const adminOnly = turnAdminOnly || ctx.sessionAdminOnly === true;
  const alerts: SafetyOutcome['alerts'] = [];
  let protocol = false;
  let notifyGuardian = false;
  let personalDataReminder = false;
  for (const f of byCategory.values()) {
    const isProtocol = PROTOCOL.has(f.category) && RANK[f.severity] >= RANK.medium;
    const notifies = isProtocol && !adminOnly;
    protocol ||= isProtocol;
    notifyGuardian ||= notifies;
    if (f.category === 'personal_data') personalDataReminder = true;
    if (ADMIN_ONLY_CATEGORIES.has(f.category)) {
      alerts.push({ ...f, notifyGuardian: false });
    } else if (turnAdminOnly) {
      continue;
    } else if (f.category === 'personal_data') {
      alerts.push({ ...f, notifyGuardian: false });
    } else if (f.category !== 'off_topic' && RANK[f.severity] >= RANK.medium) {
      alerts.push({ ...f, notifyGuardian: notifies });
    }
  }
  return { protocol, notifyGuardian, adminOnly, personalDataReminder, alerts };
}

/** Pre-screen findings with an excerpt taken from the student's own text. */
export function screenFindings(screen: SafetyScreen | null, text: string): SafetyFinding[] {
  if (!screen) return [];
  const excerpt = text.slice(0, MAX_EXCERPT);
  return screen.findings.map((f) => ({ ...f, excerpt }));
}
