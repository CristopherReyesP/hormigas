import { describe, expect, it } from 'vitest';
import {
  LEGACY_KEY,
  MAX_CLAIMS,
  buyUpgrade,
  chooseLineage,
  claimRunReward,
  emptyProfile,
  jellyEntitlement,
  legacyBonuses,
  loadLegacyProfile,
  lockedMutations,
  newRunId,
  nextUpgradeCost,
  saveLegacyProfile,
  unlockLineage,
  unlockMutation,
  type LegacyProfile,
} from './legacyProfile';
import { LEGACY_UPGRADES, LOCKED_MUTATIONS } from './legacyTable';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

const broken = {
  getItem: (): string | null => { throw new Error('SecurityError'); },
  setItem: (): void => { throw new Error('QuotaExceededError'); },
};

const rich = (jelly = 10_000): LegacyProfile => ({ ...emptyProfile(), jelly, totalEarned: jelly });

describe('legacy profile storage', () => {
  it('starts empty with nothing stored, the worker queen owned and chosen', () => {
    expect(loadLegacyProfile(memoryStorage())).toEqual(emptyProfile());
    expect(emptyProfile()).toMatchObject({ jelly: 0, lineages: ['worker'], lineage: 'worker' });
  });

  it('round-trips through its own key', () => {
    const storage = memoryStorage();
    const profile = { ...rich(77), levels: { royal_pantry: 2 }, unlockedMutations: ['hive_mind' as const] };
    expect(saveLegacyProfile(profile, storage)).toBe(true);
    expect(storage.data.has(LEGACY_KEY)).toBe(true);
    expect(loadLegacyProfile(storage)).toEqual(profile);
  });

  it('degrades to an empty profile on garbage, blocked or missing storage', () => {
    expect(loadLegacyProfile(memoryStorage({ [LEGACY_KEY]: '{not json' }))).toEqual(emptyProfile());
    expect(loadLegacyProfile(broken)).toEqual(emptyProfile());
    expect(loadLegacyProfile(null)).toEqual(emptyProfile());
    expect(saveLegacyProfile(emptyProfile(), broken)).toBe(false);
    expect(saveLegacyProfile(emptyProfile(), null)).toBe(false);
  });

  it('drops what this build does not know and clamps levels to the max', () => {
    const stored = {
      jelly: -5, levels: { royal_pantry: 99, bogus: 3 }, unlockedMutations: ['hive_mind', 'acid_mandibles', 'nope'],
      lineages: ['warrior', 'dragon'], lineage: 'dragon', claims: [{ runId: 'a', paid: 3 }, { nope: true }],
    };
    const profile = loadLegacyProfile(memoryStorage({ [LEGACY_KEY]: JSON.stringify(stored) }));
    expect(profile.jelly).toBe(0);
    expect(profile.levels).toEqual({ royal_pantry: LEGACY_UPGRADES.royal_pantry.costs.length });
    expect(profile.unlockedMutations).toEqual(['hive_mind']);
    expect(profile.lineages).toEqual(['worker', 'warrior']);
    expect(profile.lineage).toBe('worker');
    expect(profile.claims).toEqual([{ runId: 'a', paid: 3 }]);
  });
});

describe('run rewards', () => {
  const run = { nightsSurvived: 4, wavesRepelled: 3, densDestroyed: 1, antsHatched: 47, won: false };

  it('pays a base plus nights, waves, dens, hatchlings and a victory bonus', () => {
    expect(jellyEntitlement(run)).toBe(5 + 24 + 6 + 4 + 4);
    expect(jellyEntitlement({ ...run, won: true })).toBe(43 + 40);
    expect(jellyEntitlement({ nightsSurvived: 0, wavesRepelled: 0, densDestroyed: 0, antsHatched: 0, won: false })).toBe(5);
  });

  it('pays a run once: claiming the same entitlement again earns nothing', () => {
    const first = claimRunReward(emptyProfile(), 'run-1', 43);
    expect(first.earned).toBe(43);
    expect(first.profile).toMatchObject({ jelly: 43, totalEarned: 43 });
    const again = claimRunReward(first.profile, 'run-1', 43);
    expect(again.earned).toBe(0);
    expect(again.profile.jelly).toBe(43);
  });

  it('pays only the difference when a continued run ends again with more', () => {
    const victory = claimRunReward(emptyProfile(), 'run-1', 83);
    const later = claimRunReward(victory.profile, 'run-1', 120);
    expect(later.earned).toBe(37);
    expect(later.profile.jelly).toBe(120);
    expect(later.profile.claims).toEqual([{ runId: 'run-1', paid: 120 }]);
  });

  it('pays each run separately and forgets the oldest claims past the limit', () => {
    let profile = emptyProfile();
    for (let i = 0; i < MAX_CLAIMS + 5; i++) profile = claimRunReward(profile, `run-${i}`, 10).profile;
    expect(profile.jelly).toBe((MAX_CLAIMS + 5) * 10);
    expect(profile.claims).toHaveLength(MAX_CLAIMS);
    expect(profile.claims[0].runId).toBe('run-5');
  });

  it('gives every run a distinct id', () => {
    expect(newRunId()).not.toBe(newRunId());
  });
});

describe('the legacy shop', () => {
  it('buys upgrade levels in order until the max', () => {
    let profile = rich(10_000);
    const costs = LEGACY_UPGRADES.founding_brood.costs;
    for (const cost of costs) {
      expect(nextUpgradeCost(profile, 'founding_brood')).toBe(cost);
      const result = buyUpgrade(profile, 'founding_brood');
      if (!result.ok) throw new Error(result.reason);
      expect(result.profile.jelly).toBe(profile.jelly - cost);
      profile = result.profile;
    }
    expect(profile.levels.founding_brood).toBe(costs.length);
    expect(nextUpgradeCost(profile, 'founding_brood')).toBeNull();
    expect(buyUpgrade(profile, 'founding_brood')).toEqual({ ok: false, reason: 'maxed' });
  });

  it('refuses what it cannot afford, leaving the profile untouched', () => {
    const poor = rich(10);
    expect(buyUpgrade(poor, 'royal_pantry')).toEqual({ ok: false, reason: 'funds' });
    expect(unlockMutation(poor, 'hive_mind')).toEqual({ ok: false, reason: 'funds' });
    expect(unlockLineage(poor, 'warrior')).toEqual({ ok: false, reason: 'funds' });
    expect(poor.jelly).toBe(10);
  });

  it('unlocks a locked mutation once, and only locked ones', () => {
    const result = unlockMutation(rich(500), 'hive_mind');
    if (!result.ok) throw new Error(result.reason);
    expect(result.profile.jelly).toBe(500 - LOCKED_MUTATIONS.hive_mind!);
    expect(lockedMutations(result.profile)).not.toContain('hive_mind');
    expect(unlockMutation(result.profile, 'hive_mind')).toEqual({ ok: false, reason: 'owned' });
    expect(unlockMutation(rich(500), 'acid_mandibles')).toEqual({ ok: false, reason: 'owned' });
    expect(lockedMutations(emptyProfile()).sort()).toEqual(Object.keys(LOCKED_MUTATIONS).sort());
  });

  it('buys a lineage and plays it next; only owned lineages can be chosen', () => {
    const result = unlockLineage(rich(500), 'warrior');
    if (!result.ok) throw new Error(result.reason);
    expect(result.profile.lineage).toBe('warrior');
    expect(chooseLineage(result.profile, 'worker').lineage).toBe('worker');
    expect(chooseLineage(emptyProfile(), 'farmer').lineage).toBe('worker');
    expect(unlockLineage(result.profile, 'warrior')).toEqual({ ok: false, reason: 'owned' });
  });
});

describe('run-start bonuses', () => {
  it('gives nothing to an empty profile', () => {
    expect(legacyBonuses(emptyProfile())).toEqual({
      startFood: 0, extraWorkers: 0, multipliers: {}, lineage: 'worker', lockedMutations: lockedMutations(emptyProfile()),
    });
  });

  it('stacks every level bought and the lineage chosen', () => {
    const profile: LegacyProfile = {
      ...emptyProfile(),
      levels: { royal_pantry: 2, founding_brood: 3, lineage_mandibles: 2, ancestral_queen: 1 },
      lineages: ['worker', 'warrior'], lineage: 'warrior',
    };
    const bonuses = legacyBonuses(profile);
    expect(bonuses.startFood).toBe(50);
    expect(bonuses.extraWorkers).toBe(6);
    expect(bonuses.multipliers.antDamageMult).toBeCloseTo(1.08 * 1.08 * 1.1);
    expect(bonuses.multipliers.queenDamageTakenMult).toBeCloseTo(0.9);
    expect(bonuses.multipliers.soldierDamageMult).toBeCloseTo(1.25);
    expect(bonuses.multipliers.foodSpawnMult).toBeCloseTo(0.85);
    expect(bonuses.lineage).toBe('warrior');
  });
});
