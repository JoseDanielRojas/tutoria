// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { onboardFamily } from '../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../testing/harness.ts';
import { jobDeps } from '../testing/student-data.ts';
import { handleUsageBudgetCheck } from './usage-budget-check.ts';

describe.skipIf(!TEST_DATABASE_URL)('BE-AI-04 usage.budget_check', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.close();
  });

  async function spend(familyId: string, usd: string, at: Date): Promise<void> {
    await h.db
      .insertInto('ai_usage')
      .values({
        family_id: familyId,
        feature: 'tutor_turn',
        model: 'm',
        cost_usd: usd,
        created_at: at,
      })
      .execute();
  }

  async function warnings(familyId: string) {
    return h.db
      .selectFrom('notifications')
      .select(['recipient_profile_id', 'type', 'dedupe_key', 'data'])
      .where('family_id', '=', familyId)
      .where('type', '=', 'budget_warning')
      .execute();
  }

  it('BE-AI-04 at ≥ 80% of the monthly budget each guardian is notified once per month', async () => {
    h.clock.now = Date.parse('2026-12-15T12:00:00Z');
    const over = await onboardFamily(h, 'Gasta');
    const under = await onboardFamily(h, 'Ahorra');
    await h.db
      .updateTable('families')
      .set({ ai_monthly_budget_usd: '10.00' })
      .where('id', 'in', [over.familyId, under.familyId])
      .execute();
    await spend(over.familyId, '8.5', new Date('2026-12-02T00:00:00Z'));
    await spend(over.familyId, '100', new Date('2026-11-30T23:59:59Z')); // last month: ignored
    await spend(under.familyId, '7.9', new Date('2026-12-10T00:00:00Z'));

    await handleUsageBudgetCheck(jobDeps(h));
    const first = await warnings(over.familyId);
    expect(first).toEqual([
      {
        recipient_profile_id: over.profileId,
        type: 'budget_warning',
        dedupe_key: `budget_warning:${over.familyId}:2026-12:${over.profileId}`,
        data: { month: '2026-12', level: 'warning' },
      },
    ]);
    expect(await warnings(under.familyId)).toHaveLength(0);
    expect(
      h.logs.some((l) => l.includes('usage.budget_warning') && l.includes(over.familyId)),
    ).toBe(true);

    // Hourly re-runs do not duplicate; the next month notifies again.
    await handleUsageBudgetCheck(jobDeps(h));
    expect(await warnings(over.familyId)).toHaveLength(1);
    h.clock.now = Date.parse('2027-01-03T12:00:00Z');
    await spend(over.familyId, '9', new Date('2027-01-02T00:00:00Z'));
    await handleUsageBudgetCheck(jobDeps(h));
    expect(await warnings(over.familyId)).toHaveLength(2);
    h.clock.now = Date.now();
  });
});
