import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameManager } from '../GameManager';
import type { World } from '../../engine/ecs/World';
import { AntRole, COMPONENT, type AntComponent, type HealthComponent } from '../components/components';
import type { DayNightSystem } from '../systems/DayNightSystem';
import type { UndergroundInvasionSystem } from '../systems/UndergroundInvasionSystem';
import { fakeCanvas, finishIntro, CRYSTAL_RIVAL_SETUP } from '../../test/gameManagerMocks';
import { DEFAULT_RUN_SETUP } from '../run/RunSetup';
import { antSpawnStats } from '../run/antStats';
import { captureSave, restoreSave } from '../save/snapshot';
import { parseSave, stringifySave } from '../save/format';
import { LEGACY_KEY, emptyProfile, jellyEntitlement, legacyBonuses, type LegacyBonuses, type LegacyProfile } from './legacyProfile';

// Real manager and simulation; browser-only adapters are replaced.
vi.mock('../../engine/input/InputManager', async () =>
  (await import('../../test/gameManagerMocks')).mockInputManager());
vi.mock('../systems/RenderSystem', async () => (await import('../../test/gameManagerMocks')).mockRenderSystem());
const TICK = 1 / 60;

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

const storedProfile = (storage: ReturnType<typeof memoryStorage>): LegacyProfile =>
  JSON.parse(storage.data.get(LEGACY_KEY) ?? 'null');

function run(game: GameManager) {
  finishIntro(game);
  const world = game['world'] as World;
  const dayNight = game['dayNightSystem'] as DayNightSystem;
  const invasion = game['invasionSystem'] as UndergroundInvasionSystem;
  const tick = () => {
    const offer = game.getStats().mutationOffer;
    if (offer) game.chooseMutation(offer.options[0].id);
    game['update'](TICK);
  };
  const passNight = () => {
    if (dayNight.getPhase() === 'day') {
      dayNight.update(dayNight.getPhaseRemaining() - 0.001);
      tick();
    }
    (invasion['pendingSpawns'] as unknown[]).length = 0;
    for (const id of [...(invasion['invaders'] as Set<number>)]) world.destroyEntity(id);
    tick();
    dayNight.update(dayNight.getPhaseRemaining() - 0.001);
    tick();
  };
  const killQueen = () => {
    for (const queen of world.query(COMPONENT.QUEEN_ENTITY)) {
      world.getComponent<HealthComponent>(queen, COMPONENT.HEALTH)!.current = 0;
    }
    tick();
  };
  const destroyRivalCore = () => {
    world.destroyEntity(game['rivalCoreId'] as number);
    tick();
  };
  const entitlement = (won: boolean) => jellyEntitlement({
    nightsSurvived: Math.max(0, dayNight.getDayNumber() - 1),
    wavesRepelled: world.metrics.wavesRepelled,
    densDestroyed: world.metrics.densDestroyed,
    antsHatched: world.metrics.antsHatched,
    won,
  });
  return { world, tick, passNight, killQueen, destroyRivalCore, entitlement };
}

const workers = (world: World) => world.query(COMPONENT.ANT)
  .filter(id => world.getComponent<AntComponent>(id, COMPONENT.ANT)!.role === AntRole.Worker).length;

beforeEach(() => { vi.stubGlobal('window', new EventTarget()); });
afterEach(() => vi.unstubAllGlobals());

describe('Jalea real at the end of a run', () => {
  it('a defeat pays the run what it earned, into the stored profile', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const game = new GameManager(fakeCanvas(), DEFAULT_RUN_SETUP);
    const { passNight, killQueen, entitlement } = run(game);
    passNight();
    passNight();
    const expected = entitlement(false);
    killQueen();
    const over = game.getStats().gameOver;
    expect(over).toMatchObject({ outcome: 'defeat', jellyEarned: expected, jellyBalance: expected });
    expect(expected).toBeGreaterThan(5);
    expect(storedProfile(storage)).toMatchObject({ jelly: expected, totalEarned: expected });
    game.stop();
  });

  it('adds to the jelly the profile already had', () => {
    const storage = memoryStorage({ [LEGACY_KEY]: JSON.stringify({ ...emptyProfile(), jelly: 100, totalEarned: 100 }) });
    vi.stubGlobal('localStorage', storage);
    const game = new GameManager(fakeCanvas(), DEFAULT_RUN_SETUP);
    const { killQueen, entitlement } = run(game);
    const expected = entitlement(false);
    killQueen();
    expect(game.getStats().gameOver).toMatchObject({ jellyEarned: expected, jellyBalance: 100 + expected });
    expect(storedProfile(storage).jelly).toBe(100 + expected);
    game.stop();
  });

  it('a victory continued and lost later pays only the difference, never twice', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const game = new GameManager(fakeCanvas(), CRYSTAL_RIVAL_SETUP);
    const { passNight, killQueen, destroyRivalCore, entitlement } = run(game);
    passNight();
    destroyRivalCore();
    const atVictory = entitlement(true);
    expect(game.getStats().gameOver).toMatchObject({ outcome: 'victory', jellyEarned: atVictory, jellyBalance: atVictory });

    expect(game.continueAfterVictory()).toBe(true);
    passNight();
    passNight();
    const atDefeat = entitlement(true);
    killQueen();
    expect(game.getStats().gameOver).toMatchObject({ outcome: 'defeat', jellyEarned: atDefeat - atVictory, jellyBalance: atDefeat });
    expect(storedProfile(storage).jelly).toBe(atDefeat);
    game.stop();
  });

  it('ending the same run again (a finished save loaded twice) pays nothing more', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const game = new GameManager(fakeCanvas(), DEFAULT_RUN_SETUP);
    const { killQueen, entitlement } = run(game);
    const expected = entitlement(false);
    killQueen();
    game['gameOver'] = null;
    game['checkGameOver']();
    expect(game.getStats().gameOver).toMatchObject({ jellyEarned: 0, jellyBalance: expected });
    expect(storedProfile(storage).jelly).toBe(expected);
    game.stop();
  });

  it('a run without rewards (the tutorial) pays nothing and writes nothing', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const game = new GameManager(fakeCanvas(), DEFAULT_RUN_SETUP, { rewards: false });
    const { killQueen } = run(game);
    killQueen();
    const over = game.getStats().gameOver!;
    expect(over.outcome).toBe('defeat');
    expect(over.jellyEarned).toBeUndefined();
    expect(storage.data.has(LEGACY_KEY)).toBe(false);
    game.stop();
  });

  it('the run still ends when storage fails', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('SecurityError'); },
      setItem: () => { throw new Error('QuotaExceededError'); },
    });
    const game = new GameManager(fakeCanvas(), DEFAULT_RUN_SETUP);
    const { killQueen, entitlement } = run(game);
    const expected = entitlement(false);
    killQueen();
    expect(game.getStats().gameOver).toMatchObject({ outcome: 'defeat', jellyEarned: expected });
    game.stop();
  });
});

describe('legacy bonuses at the start of a Swarm run', () => {
  const bonuses: LegacyBonuses = legacyBonuses({
    ...emptyProfile(),
    levels: { royal_pantry: 2, founding_brood: 2, lineage_mandibles: 2, ancestral_queen: 1 },
  });

  it('starts with more food, more workers and stronger ants than a run without them', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const plain = new GameManager(fakeCanvas(), DEFAULT_RUN_SETUP);
    const boosted = new GameManager(fakeCanvas(), DEFAULT_RUN_SETUP, { legacy: bonuses });
    const plainWorld = plain['world'] as World;
    const boostedWorld = boosted['world'] as World;

    expect(workers(boostedWorld)).toBe(workers(plainWorld) + 4);
    expect(boosted.getStats().foodStored).toBe(plain.getStats().foodStored + 50);
    expect(boostedWorld.runModifiers.antDamageMult).toBeCloseTo(1.08 * 1.08);
    expect(boostedWorld.runModifiers.queenDamageTakenMult).toBeCloseTo(0.9);
    expect(antSpawnStats(boostedWorld, AntRole.Soldier).damage).toBeGreaterThan(antSpawnStats(plainWorld, AntRole.Soldier).damage);
    // The bonuses are not mutations: the evolution history stays empty
    expect(boosted.getAppliedMutations()).toEqual([]);
    plain.stop();
    boosted.stop();
  });

  it('a Human run ignores the Swarm bonuses', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const game = new GameManager(fakeCanvas(), { playerRace: 'human', rivalRace: 'wildlife' }, { legacy: bonuses });
    expect((game['world'] as World).runModifiers.antDamageMult).toBe(1);
    game.stop();
  });

  it('a saved run keeps its legacy and its id: loading it adds no bonus and a finished run pays no more', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const game = new GameManager(fakeCanvas(), DEFAULT_RUN_SETUP, { legacy: bonuses });
    const { killQueen } = run(game);
    killQueen();
    const paid = storedProfile(storage).jelly;
    const parsed = parseSave(stringifySave(captureSave(game)));
    if (!parsed.ok) throw new Error('save did not parse');
    game.stop();

    const loaded = restoreSave(fakeCanvas(), parsed.save);
    expect(loaded['runId']).toBe(game['runId']);
    expect((loaded['world'] as World).runModifiers.antDamageMult).toBeCloseTo(1.08 * 1.08);
    expect(workers(loaded['world'] as World)).toBe(workers(game['world'] as World));
    loaded['gameOver'] = null;
    loaded['checkGameOver']();
    expect(loaded.getStats().gameOver).toMatchObject({ jellyEarned: 0, jellyBalance: paid });
    loaded.stop();
  });

  it('the evolution chamber never offers a mutation the legacy has not unlocked', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const fresh = legacyBonuses({ ...emptyProfile(), unlockedMutations: ['hive_mind'] });
    expect(fresh.lockedMutations).toEqual(['titan_brood', 'venom_glands', 'royal_shell']);
    const game = new GameManager(fakeCanvas(), DEFAULT_RUN_SETUP, { legacy: fresh });
    finishIntro(game);
    for (let pick = 0; pick < 12; pick++) {
      game['openMutationOffer']();
      const offer = game.getStats().mutationOffer!;
      for (const option of offer.options) expect(fresh.lockedMutations).not.toContain(option.id);
      game.chooseMutation(offer.options[0].id);
    }
    game.stop();
  });

  it('a queen lineage changes the run, upside and cost', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const warrior = legacyBonuses({ ...emptyProfile(), lineages: ['worker', 'warrior'], lineage: 'warrior' });
    const game = new GameManager(fakeCanvas(), DEFAULT_RUN_SETUP, { legacy: warrior });
    const mods = (game['world'] as World).runModifiers;
    expect(mods.soldierDamageMult).toBeCloseTo(1.25);
    expect(mods.antDamageMult).toBeCloseTo(1.1);
    expect(mods.foodSpawnMult).toBeCloseTo(0.85);
    game.stop();
  });
});

