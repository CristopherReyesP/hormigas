# Meta-progression between runs (Jalea real)

Objective: every run pays a persistent currency, Jalea real, spent on permanent unlocks that make the next Swarm run start stronger or play differently. Branch `feat/meta-progression`, delivery `ask-on-risk`, runner `npm test` (vitest) + `npm run lint` + `npm run build`.

## Specs

- S1 (from L1/L2): "que cada partida dé algo, como 'jalea real', para desbloquear de forma permanente castas, mutaciones o reinas con estilos distintos (reina guerrera, reina granjera)". Every finished run (victory or defeat, any race) awards Jalea real; the tutorial awards nothing.
- S2: The award is paid once per run. A run continued after a victory and lost later only pays the difference of its cumulative entitlement; reloading a save of a finished run never pays twice.
- S3: The profile (balance, total earned, purchased levels, unlocked mutations, chosen queen lineage, claimed-run ledger) persists in its own versioned localStorage key, outside save slots; unreadable or failing storage degrades to an empty profile without crashing.
- S4: Permanent upgrades bought with Jalea real apply at the start of every fresh Swarm run (not the tutorial, not a restored save, which keeps the bonuses it started with): starting food, extra starting workers, queen damage taken, ant damage, ant max HP, movement speed, incubation speed.
- S5: A shop screen reachable from the title screen shows the balance, each upgrade with its level, next cost and effect, and lets the player buy what they can afford. UI copy in Spanish, like the rest of the game.
- S6: The game-over screen shows the Jalea real this run earned and the new balance.
- S7: Some mutations start locked and only appear in evolution offers after being unlocked in the shop.
- S8: Queen lineages ("reina guerrera", "reina granjera") unlocked and chosen in the shop change the Swarm run's stats with a tradeoff.

Assumption: bonuses apply to the Swarm only (Human and Crystal runs use other stat paths); every race still earns Jalea real.

## Tasks

| ID | Specs | Route | Status | Commit |
|----|-------|-------|--------|--------|
| T1 | S1-S3 | inline | pending | |
| T2 | S1, S2, S6 | inline | pending | |
| T3 | S4 | inline | pending | |
| T4 | S5 | delegated (Codex, parallel with T2/T3, disjoint UI surface) | pending | |
| T5 | S7 | inline | pending | |
| T6 | S8 | inline | pending | |

## Log

- L1 (2026-12-13, user): "alguna mejora en el juego para que sea mas adictivo mas entretenido y que se vuelva viral incluso?" — Claude proposed progression between runs first ("Que cada partida dé algo, como 'jalea real', para desbloquear de forma permanente castas, mutaciones o reinas con estilos distintos (reina guerrera, reina granjera)").
- L2 (2026-12-13, user): "dale, arrancá con la progresión entre partidas"
- L3: Map (Codex): award hook right after the snapshot in `GameManager.checkGameOver` (`src/game/GameManager.ts:2233`); `continueAfterVictory` (`:2193`) can end the same run twice. Saves decode GameManager and RunModifiers fields reflectively (`src/game/save/snapshot.ts:229`), so a run id and the bonuses a run started with survive save/load. Ant stats compose `RunModifiers` factors (`src/game/run/antStats.ts:29`).
