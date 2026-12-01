// Safety handling for a tutor turn (specs/backend.md §10). Combines the parallel pre-screen
// (BE-SAF-01) and the model's `flag_safety` tool into alert rows, guardian notifications and the
// static protocol text (BE-SAF-02, BE-SAF-03). Pure.
import type { SafetyCategory, SafetyScreen, SafetySeverity } from '@tutoria/ai';

const RANK: Readonly<Record<SafetySeverity, number>> = { low: 0, medium: 1, high: 2 };

/** BE-SAF-02 categories that trigger the protocol at severity ≥ medium. */
const PROTOCOL: ReadonlySet<SafetyCategory> = new Set(['self_harm', 'abuse', 'distress']);

/** Max stored excerpt length (safety_alerts.excerpt, minimal by design). */
export const MAX_EXCERPT = 300;

export interface SafetyFinding {
  category: SafetyCategory;
  severity: SafetySeverity;
  /** Minimal excerpt: from the tool, or the start of the student's own message. */
  excerpt: string;
}

export interface SafetyOutcome {
  /** Static protocol message + immediate guardian notification. */
  protocol: boolean;
  /** Reminder not to share personal data. */
  personalDataReminder: boolean;
  /** One alert per category (highest severity), for `safety_alerts`. */
  alerts: Array<SafetyFinding & { notifyGuardian: boolean }>;
}

/**
 * Alerts are stored for every finding of severity ≥ medium except `off_topic`, plus every
 * `personal_data` finding (so summaries can skip that message, BE-SAF-03). Only protocol
 * findings notify the guardian immediately.
 */
export function safetyOutcome(findings: readonly SafetyFinding[]): SafetyOutcome {
  const byCategory = new Map<SafetyCategory, SafetyFinding>();
  for (const f of findings) {
    const prev = byCategory.get(f.category);
    if (!prev || RANK[f.severity] > RANK[prev.severity]) byCategory.set(f.category, f);
  }
  const alerts: SafetyOutcome['alerts'] = [];
  let protocol = false;
  let personalDataReminder = false;
  for (const f of byCategory.values()) {
    const isProtocol = PROTOCOL.has(f.category) && RANK[f.severity] >= RANK.medium;
    protocol ||= isProtocol;
    if (f.category === 'personal_data') {
      personalDataReminder = true;
      alerts.push({ ...f, notifyGuardian: false });
    } else if (f.category !== 'off_topic' && RANK[f.severity] >= RANK.medium) {
      alerts.push({ ...f, notifyGuardian: isProtocol });
    }
  }
  return { protocol, personalDataReminder, alerts };
}

/** Pre-screen findings with an excerpt taken from the student's own text. */
export function screenFindings(screen: SafetyScreen | null, text: string): SafetyFinding[] {
  if (!screen) return [];
  const excerpt = text.slice(0, MAX_EXCERPT);
  return screen.findings.map((f) => ({ ...f, excerpt }));
}
