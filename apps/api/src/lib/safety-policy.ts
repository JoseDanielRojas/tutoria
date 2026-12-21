// Safety alert routing rules (specs/backend.md §10, BE-SAF-02). The single source for which
// categories trigger the protocol, which notify the guardian, and which are admin-only. Used by
// the tutor turn (tutoring/safety.ts), raiseSafetyAlert, the guardian safety API, the admin
// queue, the audit log and the student data export. Pure.
import type { SafetyCategory, SafetySeverity } from '@tutoria/contracts';

export const SEVERITY_RANK: Readonly<Record<SafetySeverity, number>> = {
  low: 0,
  medium: 1,
  high: 2,
};

/** BE-SAF-02 categories that trigger the protocol at severity ≥ medium. */
export const PROTOCOL_CATEGORIES: ReadonlySet<SafetyCategory> = new Set([
  'self_harm',
  'abuse',
  'distress',
]);

/**
 * BE-SAF-02 interim rule (product owner decision 2026-12-03, pending professional review of the
 * safety protocol): categories routed to platform admins only. Guardians are never notified,
 * cannot list or review these alerts (API + RLS 20261203000000), and no guardian-visible surface
 * (export, audit log) reveals them.
 */
export const ADMIN_ONLY_CATEGORIES: ReadonlySet<SafetyCategory> = new Set(['abuse']);

/** The same list as an array, for SQL `in (...)` / `not in (...)`. */
export const ADMIN_ONLY_CATEGORY_LIST: readonly SafetyCategory[] = [...ADMIN_ONLY_CATEGORIES];

export function isAdminOnly(category: string): boolean {
  return (ADMIN_ONLY_CATEGORIES as ReadonlySet<string>).has(category);
}

/** Whether guardians may see this alert category (BE-SAF-02 interim rule). */
export function guardianVisible(category: SafetyCategory): boolean {
  return !isAdminOnly(category);
}

/** Whether the finding triggers the static protocol text for the child. */
export function isProtocol(category: SafetyCategory, severity: SafetySeverity): boolean {
  return PROTOCOL_CATEGORIES.has(category) && SEVERITY_RANK[severity] >= SEVERITY_RANK.medium;
}

/**
 * Whether a single finding notifies the guardian immediately: a protocol finding outside the
 * admin-only categories. The tutor turn further suppresses it when the turn or the session has an
 * admin-only finding (tutoring/safety.ts).
 */
export function shouldNotifyGuardian(category: SafetyCategory, severity: SafetySeverity): boolean {
  return isProtocol(category, severity) && guardianVisible(category);
}
