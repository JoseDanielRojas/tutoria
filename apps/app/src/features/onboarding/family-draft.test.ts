import { createDraftStore, FAMILY_DRAFT_KEY, parseFamilyDraft } from './family-draft';

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: async (k: string) => {
      data.delete(k);
    },
  };
}

describe('M01-R02 family step draft', () => {
  it('M01-R02 saves, loads and clears the draft', async () => {
    const storage = memory();
    const store = createDraftStore(storage);
    await store.save({ familyName: 'Familia Rojas', timezone: 'America/Panama' });
    expect(await store.load()).toEqual({ familyName: 'Familia Rojas', timezone: 'America/Panama' });
    await store.clear();
    expect(storage.data.has(FAMILY_DRAFT_KEY)).toBe(false);
    expect(await store.load()).toBeNull();
  });

  it('M01-R02 ignores a corrupt or unexpected stored value', () => {
    expect(parseFamilyDraft('{not json')).toBeNull();
    expect(parseFamilyDraft('null')).toBeNull();
    expect(
      parseFamilyDraft(JSON.stringify({ familyName: 3, timezone: 'America/Costa_Rica' })),
    ).toBeNull();
    expect(
      parseFamilyDraft(JSON.stringify({ familyName: 'X', timezone: 'Mars/Olympus' })),
    ).toBeNull();
  });

  it('M01-R02 never restores a name longer than the API accepts', () => {
    const draft = parseFamilyDraft(
      JSON.stringify({ familyName: 'a'.repeat(200), timezone: 'America/Costa_Rica' }),
    );
    expect(draft?.familyName).toHaveLength(80);
  });
});
