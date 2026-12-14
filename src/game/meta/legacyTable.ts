// What Ámbar buys: permanent upgrades for every new Swarm run, mutations
// that start locked out of the evolution chamber, and queen lineages.

import type { MultiplierStat, MutationId } from '../run/MutationDefinitions';

export const LEGACY_UPGRADE_IDS = [
  'royal_pantry',
  'founding_brood',
  'ancestral_queen',
  'lineage_mandibles',
  'ancient_chitin',
  'lineage_legs',
  'fertile_eggs',
] as const;
export type LegacyUpgradeId = typeof LEGACY_UPGRADE_IDS[number];

/** One level's effect on a fresh run */
export type LegacyEffect =
  | { kind: 'startFood'; value: number }
  | { kind: 'extraWorkers'; value: number }
  | { kind: 'multiplier'; stat: MultiplierStat; value: number };

export interface LegacyUpgradeDefinition {
  id: LegacyUpgradeId;
  name: string;
  icon: string;
  description: string;
  /** What one level gives, for the shop */
  perLevelText: string;
  /** Cost of each level, in order: its length is the max level */
  costs: readonly number[];
  /** Applied once per level bought */
  effect: LegacyEffect;
}

export const LEGACY_UPGRADES: Readonly<Record<LegacyUpgradeId, LegacyUpgradeDefinition>> = {
  royal_pantry: {
    id: 'royal_pantry', name: 'Despensa heredada', icon: '🍯',
    description: 'La colonia nace con la despensa llena de lo que guardaron sus ancestras.',
    perLevelText: '+25 de comida inicial',
    costs: [30, 60, 100, 150],
    effect: { kind: 'startFood', value: 25 },
  },
  founding_brood: {
    id: 'founding_brood', name: 'Nidada fundadora', icon: '🐜',
    description: 'La reina llega acompañada de obreras veteranas.',
    perLevelText: '+2 obreras iniciales',
    costs: [40, 80, 140],
    effect: { kind: 'extraWorkers', value: 2 },
  },
  ancestral_queen: {
    id: 'ancestral_queen', name: 'Reina ancestral', icon: '👑',
    description: 'Generaciones de reinas endurecieron su caparazón.',
    perLevelText: '−10% de daño recibido por la reina',
    costs: [50, 100, 170],
    effect: { kind: 'multiplier', stat: 'queenDamageTakenMult', value: 0.9 },
  },
  lineage_mandibles: {
    id: 'lineage_mandibles', name: 'Mandíbulas de linaje', icon: '⚔️',
    description: 'Mandíbulas más filosas, heredadas de colonias que ganaron sus guerras.',
    perLevelText: '+8% de daño de todas las hormigas',
    costs: [40, 80, 130, 200],
    effect: { kind: 'multiplier', stat: 'antDamageMult', value: 1.08 },
  },
  ancient_chitin: {
    id: 'ancient_chitin', name: 'Quitina antigua', icon: '🛡️',
    description: 'Una quitina más densa, que pasa de madre a hija.',
    perLevelText: '+6% de vida máxima de todas las hormigas',
    costs: [40, 80, 130, 200],
    effect: { kind: 'multiplier', stat: 'antMaxHealthMult', value: 1.06 },
  },
  lineage_legs: {
    id: 'lineage_legs', name: 'Patas de linaje', icon: '💨',
    description: 'Patas largas de una estirpe de recolectoras incansables.',
    perLevelText: '+5% de velocidad de movimiento',
    costs: [40, 90, 150],
    effect: { kind: 'multiplier', stat: 'movementSpeedMult', value: 1.05 },
  },
  fertile_eggs: {
    id: 'fertile_eggs', name: 'Huevos fértiles', icon: '🥚',
    description: 'Huevos que eclosionan antes, gracias a nodrizas mejor alimentadas.',
    perLevelText: '+8% de velocidad de incubación',
    costs: [45, 90, 150],
    effect: { kind: 'multiplier', stat: 'incubationSpeedMult', value: 1.08 },
  },
};

/** Mutations the evolution chamber never offers until they are unlocked, with their price */
export const LOCKED_MUTATIONS: Readonly<Partial<Record<MutationId, number>>> = {
  titan_brood: 80,
  venom_glands: 80,
  royal_shell: 100,
  hive_mind: 150,
};

export const LINEAGE_IDS = ['worker', 'warrior', 'farmer', 'nomad'] as const;
export type LineageId = typeof LINEAGE_IDS[number];

export interface LineageDefinition {
  id: LineageId;
  name: string;
  icon: string;
  description: string;
  upsideText: string;
  costText: string | null;
  /** 0 for the lineage every profile starts with */
  price: number;
  multipliers: Partial<Record<MultiplierStat, number>>;
}

export const LINEAGES: Readonly<Record<LineageId, LineageDefinition>> = {
  worker: {
    id: 'worker', name: 'Reina obrera', icon: '👑',
    description: 'La reina de siempre: equilibrada, sin ventajas ni defectos.',
    upsideText: 'Sin cambios', costText: null,
    price: 0,
    multipliers: {},
  },
  warrior: {
    id: 'warrior', name: 'Reina guerrera', icon: '🗡️',
    description: 'Su cría nace para la guerra, aunque recolecta menos.',
    upsideText: '+25% de daño de los soldados y +10% de daño de todas las hormigas',
    costText: '−15% de reaparición de comida',
    price: 120,
    multipliers: { soldierDamageMult: 1.25, antDamageMult: 1.1, foodSpawnMult: 0.85 },
  },
  farmer: {
    id: 'farmer', name: 'Reina granjera', icon: '🌾',
    description: 'Una colonia de cultivadoras: crece rápido, pero muerde suave.',
    upsideText: '+25% de reaparición de comida y +15% de velocidad de incubación',
    costText: '−10% de daño de todas las hormigas',
    price: 120,
    multipliers: { foodSpawnMult: 1.25, incubationSpeedMult: 1.15, antDamageMult: 0.9 },
  },
  nomad: {
    id: 'nomad', name: 'Reina nómada', icon: '🧭',
    description: 'Exploradoras veloces que ven lejos, de cuerpo más frágil.',
    upsideText: '+15% de velocidad de movimiento y +30% de visión de las exploradoras',
    costText: '−10% de vida máxima de todas las hormigas',
    price: 150,
    multipliers: { movementSpeedMult: 1.15, scoutVisionMult: 1.3, antMaxHealthMult: 0.9 },
  },
};
