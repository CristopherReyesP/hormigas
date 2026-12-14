import { useEffect, useRef, useState } from 'react';
import {
  buyUpgrade, chooseLineage, loadLegacyProfile, nextUpgradeCost, saveLegacyProfile,
  unlockLineage, unlockMutation,
  type LegacyProfile, type LegacyStorage, type PurchaseResult,
} from '../../game/meta/legacyProfile';
import {
  LEGACY_UPGRADES, LEGACY_UPGRADE_IDS, LINEAGES, LINEAGE_IDS, LOCKED_MUTATIONS,
  type LegacyUpgradeId, type LineageId,
} from '../../game/meta/legacyTable';
import { MUTATION_DEFINITIONS, MUTATION_IDS, type MutationId } from '../../game/run/MutationDefinitions';
import './legacy.css';

interface LegacyShopViewProps {
  profile: LegacyProfile;
  onClose: () => void;
  onUpgrade: (id: LegacyUpgradeId) => void;
  onMutation: (id: MutationId) => void;
  onLineage: (id: LineageId) => void;
}

export function LegacyShopView({ profile, onClose, onUpgrade, onMutation, onLineage }: LegacyShopViewProps) {
  return (
    <div className="legacy-overlay">
      <section className="legacy-panel" role="dialog" aria-modal="true" aria-labelledby="legacy-title">
        <header className="legacy-head">
          <h1 id="legacy-title">LEGADO</h1>
          <button type="button" onClick={onClose} autoFocus>VOLVER</button>
        </header>
        <p className="legacy-balance" role="status">🍯 Jalea real: {profile.jelly}</p>
        <p>Cada partida deja Jalea real. Gástala en mejoras que duran para siempre.</p>
        <section aria-labelledby="legacy-upgrades">
          <h2 id="legacy-upgrades">Mejoras permanentes</h2>
          <div className="legacy-grid">
            {LEGACY_UPGRADE_IDS.map(id => {
              const upgrade = LEGACY_UPGRADES[id];
              const cost = nextUpgradeCost(profile, id);
              return (
                <article className="legacy-card" key={id}>
                  <h3>{upgrade.icon} {upgrade.name}</h3>
                  <p>{upgrade.description}</p>
                  <p>Nivel {profile.levels[id] ?? 0}/{upgrade.costs.length}</p>
                  <p className="legacy-benefit">{upgrade.perLevelText}</p>
                  <button type="button" disabled={cost === null || profile.jelly < cost} onClick={() => onUpgrade(id)}>
                    {cost === null ? 'MÁXIMO' : `COMPRAR · ${cost}`}
                  </button>
                </article>
              );
            })}
          </div>
        </section>
        <section aria-labelledby="legacy-mutations">
          <h2 id="legacy-mutations">Mutaciones prohibidas</h2>
          <div className="legacy-grid">
            {MUTATION_IDS.filter(id => LOCKED_MUTATIONS[id] !== undefined).map(id => {
              const mutation = MUTATION_DEFINITIONS[id];
              const price = LOCKED_MUTATIONS[id]!;
              const owned = profile.unlockedMutations.includes(id);
              return (
                <article className="legacy-card" key={id}>
                  <h3>{mutation.name}</h3>
                  <p className="legacy-benefit">{mutation.upsideText}</p>
                  <p className="legacy-cost">{mutation.costText}</p>
                  <button type="button" disabled={owned || profile.jelly < price} onClick={() => onMutation(id)}>
                    {owned ? 'DESBLOQUEADA' : `DESBLOQUEAR · ${price}`}
                  </button>
                </article>
              );
            })}
          </div>
        </section>
        <section aria-labelledby="legacy-lineages">
          <h2 id="legacy-lineages">Linajes de reina</h2>
          <div className="legacy-grid">
            {LINEAGE_IDS.map(id => {
              const lineage = LINEAGES[id];
              const owned = profile.lineages.includes(id);
              const chosen = profile.lineage === id;
              return (
                <article className="legacy-card" key={id}>
                  <h3>{lineage.icon} {lineage.name}</h3>
                  <p>{lineage.description}</p>
                  <p className="legacy-benefit">{lineage.upsideText}</p>
                  {lineage.costText && <p className="legacy-cost">{lineage.costText}</p>}
                  <button type="button" disabled={chosen || (!owned && profile.jelly < lineage.price)} onClick={() => onLineage(id)}>
                    {chosen ? 'EN USO' : owned ? 'ELEGIR' : `COMPRAR · ${lineage.price}`}
                  </button>
                </article>
              );
            })}
          </div>
        </section>
        <footer>Las mejoras se aplican al Enjambre al iniciar una partida nueva.</footer>
      </section>
    </div>
  );
}

interface LegacyShopProps {
  onClose: (profile: LegacyProfile) => void;
  storage?: LegacyStorage | null;
}

export function LegacyShop({ onClose, storage }: LegacyShopProps) {
  const [profile, setProfile] = useState(() => loadLegacyProfile(storage));
  const current = useRef(profile);
  const close = () => onClose(current.current);

  useEffect(() => {
    const previous = document.activeElement;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose(current.current);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [onClose]);

  const update = (next: LegacyProfile) => {
    saveLegacyProfile(next, storage);
    current.current = next;
    setProfile(next);
  };
  const purchase = (result: PurchaseResult) => {
    if (result.ok) update(result.profile);
  };

  return <LegacyShopView profile={profile} onClose={close}
    onUpgrade={id => purchase(buyUpgrade(current.current, id))}
    onMutation={id => purchase(unlockMutation(current.current, id))}
    onLineage={id => {
      const latest = current.current;
      if (latest.lineages.includes(id)) update(chooseLineage(latest, id));
      else purchase(unlockLineage(latest, id));
    }} />;
}
