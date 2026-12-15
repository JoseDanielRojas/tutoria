import { MOCK_M3_IDS, mockMaterialSummary } from '@/api/mocks/m3';

import { groupMaterials, groupOf, timeAgo } from './material-list';

const NOW = Date.parse('2026-12-10T15:00:00.000Z');

describe('M03-R01 Material tab groups', () => {
  it('M03-R01 maps each status to its group', () => {
    expect(groupOf(mockMaterialSummary({ status: 'needs_confirmation' }))).toBe('review');
    expect(groupOf(mockMaterialSummary({ status: 'uploaded' }))).toBe('processing');
    expect(groupOf(mockMaterialSummary({ status: 'processing' }))).toBe('processing');
    expect(groupOf(mockMaterialSummary({ status: 'ready' }))).toBe('ready');
    expect(groupOf(mockMaterialSummary({ status: 'failed', error: 'AI_UNAVAILABLE' }))).toBe(
      'failed',
    );
  });

  it('M03-R01 shows a ready material with a pending index (AI_BUDGET_EXCEEDED) as ready', () => {
    expect(groupOf(mockMaterialSummary({ status: 'ready', error: 'AI_BUDGET_EXCEEDED' }))).toBe(
      'ready',
    );
  });

  it('M03-R01 orders the groups, newest first inside each, and leaves out empty ones', () => {
    const older = mockMaterialSummary({
      id: MOCK_M3_IDS.material,
      status: 'ready',
      createdAt: '2026-12-01T10:00:00.000Z',
    });
    const newer = mockMaterialSummary({
      id: MOCK_M3_IDS.secondMaterial,
      status: 'ready',
      createdAt: '2026-12-09T10:00:00.000Z',
    });
    const review = mockMaterialSummary({ id: MOCK_M3_IDS.topic, status: 'needs_confirmation' });
    expect(
      groupMaterials([older, review, newer]).map(({ group, items }) => [
        group,
        items.map((m) => m.id),
      ]),
    ).toEqual([
      ['review', [MOCK_M3_IDS.topic]],
      ['ready', [MOCK_M3_IDS.secondMaterial, MOCK_M3_IDS.material]],
    ]);
  });
});

describe('M03-R01 how long ago', () => {
  const ago = (ms: number) => timeAgo(new Date(NOW - ms).toISOString(), NOW);

  it('counts minutes, hours and days, then gives the date past a week', () => {
    expect(ago(30_000)).toEqual({ key: 'justNow' });
    expect(ago(2 * 60_000)).toEqual({ key: 'minutes', count: 2 });
    expect(ago(3 * 3_600_000)).toEqual({ key: 'hours', count: 3 });
    expect(ago(6 * 86_400_000)).toEqual({ key: 'days', count: 6 });
    expect(ago(8 * 86_400_000)).toEqual({
      key: 'date',
      iso: new Date(NOW - 8 * 86_400_000).toISOString(),
    });
  });

  it('treats a clock slightly behind the server as just now', () => {
    expect(timeAgo('2026-12-10T15:00:05.000Z', NOW)).toEqual({ key: 'justNow' });
  });
});
