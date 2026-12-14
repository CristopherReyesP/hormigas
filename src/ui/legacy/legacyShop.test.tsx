import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { emptyProfile, type LegacyProfile } from '../../game/meta/legacyProfile';
import { LEGACY_UPGRADES, LEGACY_UPGRADE_IDS, LINEAGES, LINEAGE_IDS, LOCKED_MUTATIONS } from '../../game/meta/legacyTable';
import { MUTATION_DEFINITIONS, MUTATION_IDS } from '../../game/run/MutationDefinitions';
import { LegacyShop, LegacyShopView } from './LegacyShop';

const noop = () => {};
const render = (profile: LegacyProfile) => renderToStaticMarkup(
  <LegacyShopView profile={profile} onClose={noop} onUpgrade={noop} onMutation={noop} onLineage={noop} />,
);
const card = (html: string, name: string) => html.split('<article').find(part => part.includes(name))?.split('</article>')[0] ?? '';

describe('legacy shop', () => {
  it('shows all three catalogs, balance, explanations and close action', () => {
    const html = render({ ...emptyProfile(), jelly: 120 });
    for (const text of ['Mejoras permanentes', 'Mutaciones prohibidas', 'Linajes de reina', 'Jalea real: 120', 'VOLVER',
      'Cada partida deja Jalea real. Gástala en mejoras que duran para siempre.',
      'Las mejoras se aplican al Enjambre al iniciar una partida nueva.']) expect(html).toContain(text);
    for (const id of LEGACY_UPGRADE_IDS) {
      const upgrade = LEGACY_UPGRADES[id];
      const item = card(html, upgrade.name);
      for (const text of [upgrade.description, upgrade.perLevelText, `Nivel 0/${upgrade.costs.length}`, `COMPRAR · ${upgrade.costs[0]}`]) expect(item).toContain(text);
    }
    for (const id of MUTATION_IDS.filter(id => LOCKED_MUTATIONS[id] !== undefined)) {
      const mutation = MUTATION_DEFINITIONS[id];
      const item = card(html, mutation.name);
      expect(item).toContain(mutation.upsideText);
      if (mutation.costText) expect(item).toContain(mutation.costText);
      expect(item).toContain(`DESBLOQUEAR · ${LOCKED_MUTATIONS[id]}`);
    }
    for (const id of LINEAGE_IDS) {
      const lineage = LINEAGES[id];
      const item = card(html, lineage.name);
      expect(item).toContain(lineage.description);
      expect(item).toContain(lineage.upsideText);
      if (lineage.costText) expect(item).toContain(lineage.costText);
    }
  });

  it('disables every purchase at zero balance and marks the chosen lineage', () => {
    const html = render(emptyProfile());
    const buttons = [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)];
    expect(buttons.length).toBe(16);
    for (const [, attributes, label] of buttons) {
      if (label !== 'VOLVER') expect(attributes).toContain('disabled=""');
    }
    expect(card(html, LINEAGES.worker.name)).toContain('EN USO');
  });

  it('shows current and maximum levels, unlocked mutations and owned lineage selection', () => {
    const profile: LegacyProfile = {
      ...emptyProfile(), jelly: 1000,
      levels: { royal_pantry: 2, founding_brood: LEGACY_UPGRADES.founding_brood.costs.length },
      unlockedMutations: ['titan_brood'], lineages: ['worker', 'warrior'], lineage: 'warrior',
    };
    const html = render(profile);
    expect(card(html, LEGACY_UPGRADES.royal_pantry.name)).toContain('Nivel 2/4');
    expect(card(html, LEGACY_UPGRADES.royal_pantry.name)).toContain('COMPRAR · 100');
    expect(card(html, LEGACY_UPGRADES.royal_pantry.name)).not.toContain('disabled');
    expect(card(html, LEGACY_UPGRADES.founding_brood.name)).toMatch(/disabled=""[^>]*>MÁXIMO/);
    expect(card(html, MUTATION_DEFINITIONS.titan_brood.name)).toMatch(/disabled=""[^>]*>DESBLOQUEADA/);
    expect(card(html, LINEAGES.warrior.name)).toMatch(/disabled=""[^>]*>EN USO/);
    expect(card(html, LINEAGES.worker.name)).toContain('ELEGIR');
    expect(card(html, LINEAGES.worker.name)).not.toContain('disabled');
    expect(card(html, LINEAGES.nomad.name)).toContain('COMPRAR · 150');
  });

  it('enables purchases at the exact balance and disables more expensive ones', () => {
    const html = render({ ...emptyProfile(), jelly: 80 });
    expect(card(html, MUTATION_DEFINITIONS.titan_brood.name)).not.toContain('disabled');
    expect(card(html, MUTATION_DEFINITIONS.royal_shell.name)).toContain('disabled');
    expect(card(html, LINEAGES.warrior.name)).toContain('disabled');
  });

  it('loads injected storage and tolerates unavailable storage', () => {
    const storage = { getItem: () => JSON.stringify({ ...emptyProfile(), jelly: 321 }), setItem: noop };
    expect(renderToStaticMarkup(<LegacyShop storage={storage} onClose={noop} />)).toContain('Jalea real: 321');
    expect(renderToStaticMarkup(<LegacyShop storage={null} onClose={noop} />)).toContain('Jalea real: 0');
    expect(renderToStaticMarkup(<LegacyShop storage={{ getItem: () => { throw new Error('blocked'); }, setItem: noop }} onClose={noop} />)).toContain('Jalea real: 0');
  });
});
