// The legacy profile: the Jalea real a browser has earned across runs and what it bought.
// It lives in its own key, outside the save slots, so loading an old save never rewinds it.
// Storage can be missing, blocked, full or hold garbage; the game never fails because of it.

import { MUTATION_IDS, type MultiplierStat, type MutationId } from '../run/MutationDefinitions';
import {
  LEGACY_UPGRADES,
  LEGACY_UPGRADE_IDS,
  LINEAGE_IDS,
  LINEAGES,
  LOCKED_MUTATIONS,
  type LegacyUpgradeId,
  type LineageId,
} from './legacyTable';

export const LEGACY_KEY = 'hormigas.legacy.v1';
/** Runs whose reward is remembered; older claims fall off (a save that old is not resumed in practice) */
export const MAX_CLAIMS = 40;

export type LegacyStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface RunClaim {
  runId: string;
  /** Jalea real this run has paid so far */
  paid: number;
}

export interface LegacyProfile {
  version: 1;
  jelly: number;
  totalEarned: number;
  levels: Partial<Record<LegacyUpgradeId, number>>;
  unlockedMutations: MutationId[];
  /** Lineages owned; the worker queen is always owned */
  lineages: LineageId[];
  /** The lineage the next Swarm run plays */
  lineage: LineageId;
  claims: RunClaim[];
}

export function emptyProfile(): LegacyProfile {
  return { version: 1, jelly: 0, totalEarned: 0, levels: {}, unlockedMutations: [], lineages: ['worker'], lineage: 'worker', claims: [] };
}

function defaultStorage(): LegacyStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // the getter itself throws when site data is blocked
  }
}

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

/** Keep only what this build understands, within its limits */
function sanitize(raw: unknown): LegacyProfile {
  const profile = emptyProfile();
  if (!raw || typeof raw !== 'object') return profile;
  const r = raw as Record<string, unknown>;
  profile.jelly = count(r.jelly);
  profile.totalEarned = Math.max(count(r.totalEarned), profile.jelly);
  const levels = (r.levels && typeof r.levels === 'object' ? r.levels : {}) as Record<string, unknown>;
  for (const id of LEGACY_UPGRADE_IDS) {
    const level = Math.min(count(levels[id]), LEGACY_UPGRADES[id].costs.length);
    if (level > 0) profile.levels[id] = level;
  }
  const mutations = Array.isArray(r.unlockedMutations) ? r.unlockedMutations : [];
  profile.unlockedMutations = MUTATION_IDS.filter(id => id in LOCKED_MUTATIONS && mutations.includes(id));
  const lineages = Array.isArray(r.lineages) ? r.lineages : [];
  profile.lineages = LINEAGE_IDS.filter(id => id === 'worker' || lineages.includes(id));
  profile.lineage = profile.lineages.includes(r.lineage as LineageId) ? r.lineage as LineageId : 'worker';
  const claims = Array.isArray(r.claims) ? r.claims : [];
  profile.claims = claims
    .filter((c): c is RunClaim => !!c && typeof c === 'object' && typeof (c as RunClaim).runId === 'string')
    .map(c => ({ runId: c.runId, paid: count(c.paid) }))
    .slice(-MAX_CLAIMS);
  return profile;
}

/** The stored profile, or an empty one when there is none or it cannot be read */
export function loadLegacyProfile(storage: LegacyStorage | null = defaultStorage()): LegacyProfile {
  try {
    const text = storage?.getItem(LEGACY_KEY);
    return text ? sanitize(JSON.parse(text)) : emptyProfile();
  } catch {
    return emptyProfile();
  }
}

/** Store the profile; false when storage is missing, blocked or full */
export function saveLegacyProfile(profile: LegacyProfile, storage: LegacyStorage | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(LEGACY_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

/** What a run has earned so far; it only grows while the run goes on */
export interface RunEarnings {
  nightsSurvived: number;
  wavesRepelled: number;
  densDestroyed: number;
  antsHatched: number;
  /** The run won at some point (a victory continued and lost later still counts) */
  won: boolean;
}

export const JELLY_BASE = 5;
export const JELLY_PER_NIGHT = 6;
export const JELLY_PER_WAVE = 2;
export const JELLY_PER_DEN = 4;
export const ANTS_PER_JELLY = 10;
export const JELLY_VICTORY = 40;

/** The Jalea real a run is entitled to, all of it, for the stats it reached */
export function jellyEntitlement(run: RunEarnings): number {
  return JELLY_BASE
    + JELLY_PER_NIGHT * count(run.nightsSurvived)
    + JELLY_PER_WAVE * count(run.wavesRepelled)
    + JELLY_PER_DEN * count(run.densDestroyed)
    + Math.floor(count(run.antsHatched) / ANTS_PER_JELLY)
    + (run.won ? JELLY_VICTORY : 0);
}

/**
 * Pay a run what it is entitled to and has not been paid yet: a run that ends twice
 * (a victory continued, then lost) or a finished save loaded again never pays twice.
 */
export function claimRunReward(profile: LegacyProfile, runId: string, entitlement: number): { profile: LegacyProfile; earned: number } {
  const previous = profile.claims.find(c => c.runId === runId);
  const earned = Math.max(0, count(entitlement) - (previous?.paid ?? 0));
  if (earned === 0) return { profile, earned };
  const claims = [...profile.claims.filter(c => c.runId !== runId), { runId, paid: (previous?.paid ?? 0) + earned }].slice(-MAX_CLAIMS);
  return { profile: { ...profile, jelly: profile.jelly + earned, totalEarned: profile.totalEarned + earned, claims }, earned };
}

export type PurchaseResult =
  | { ok: true; profile: LegacyProfile }
  | { ok: false; reason: 'owned' | 'maxed' | 'funds' };

/** The cost of the next level, or null at max level */
export function nextUpgradeCost(profile: LegacyProfile, id: LegacyUpgradeId): number | null {
  return LEGACY_UPGRADES[id].costs[profile.levels[id] ?? 0] ?? null;
}

function pay(profile: LegacyProfile, price: number): PurchaseResult {
  if (profile.jelly < price) return { ok: false, reason: 'funds' };
  return { ok: true, profile: { ...profile, jelly: profile.jelly - price } };
}

export function buyUpgrade(profile: LegacyProfile, id: LegacyUpgradeId): PurchaseResult {
  const cost = nextUpgradeCost(profile, id);
  if (cost === null) return { ok: false, reason: 'maxed' };
  const paid = pay(profile, cost);
  if (!paid.ok) return paid;
  return { ok: true, profile: { ...paid.profile, levels: { ...profile.levels, [id]: (profile.levels[id] ?? 0) + 1 } } };
}

export function unlockMutation(profile: LegacyProfile, id: MutationId): PurchaseResult {
  const price = LOCKED_MUTATIONS[id];
  if (price === undefined || profile.unlockedMutations.includes(id)) return { ok: false, reason: 'owned' };
  const paid = pay(profile, price);
  if (!paid.ok) return paid;
  return { ok: true, profile: { ...paid.profile, unlockedMutations: [...profile.unlockedMutations, id] } };
}

/** Buy a lineage; it becomes the one the next run plays */
export function unlockLineage(profile: LegacyProfile, id: LineageId): PurchaseResult {
  if (profile.lineages.includes(id)) return { ok: false, reason: 'owned' };
  const paid = pay(profile, LINEAGES[id].price);
  if (!paid.ok) return paid;
  return { ok: true, profile: { ...paid.profile, lineages: [...profile.lineages, id], lineage: id } };
}

/** Pick an owned lineage for the next run; an unowned one leaves the profile as it is */
export function chooseLineage(profile: LegacyProfile, id: LineageId): LegacyProfile {
  return profile.lineages.includes(id) ? { ...profile, lineage: id } : profile;
}

/** Mutations the evolution chamber must not offer yet */
export function lockedMutations(profile: LegacyProfile): MutationId[] {
  return MUTATION_IDS.filter(id => id in LOCKED_MUTATIONS && !profile.unlockedMutations.includes(id));
}

/** What a fresh Swarm run starts with, from the upgrades bought and the lineage chosen */
export interface LegacyBonuses {
  startFood: number;
  extraWorkers: number;
  multipliers: Partial<Record<MultiplierStat, number>>;
  lineage: LineageId;
  lockedMutations: MutationId[];
}

export function legacyBonuses(profile: LegacyProfile): LegacyBonuses {
  const bonuses: LegacyBonuses = { startFood: 0, extraWorkers: 0, multipliers: {}, lineage: profile.lineage, lockedMutations: lockedMutations(profile) };
  const multiply = (stat: MultiplierStat, value: number) => { bonuses.multipliers[stat] = (bonuses.multipliers[stat] ?? 1) * value; };
  for (const id of LEGACY_UPGRADE_IDS) {
    const level = profile.levels[id] ?? 0;
    const effect = LEGACY_UPGRADES[id].effect;
    for (let i = 0; i < level; i++) {
      if (effect.kind === 'startFood') bonuses.startFood += effect.value;
      else if (effect.kind === 'extraWorkers') bonuses.extraWorkers += effect.value;
      else multiply(effect.stat, effect.value);
    }
  }
  for (const [stat, value] of Object.entries(LINEAGES[profile.lineage].multipliers)) multiply(stat as MultiplierStat, value);
  return bonuses;
}

/** A fresh id for a new run */
export function newRunId(): string {
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  } catch {
    // fall through
  }
  return `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
