# Swiss Pairing Engine Technical Audit — Curius v3.1

## Inspected Modules
- `src/lib/individualSwiss.ts` — Deterministic Dutch-style S1/S2 score-group solver (`solveDutchPairings`), color history/balance (`computeOrientationPenalty`), float history protection, and odd-player BYE allocation (`selectIndividualBye`).
- `src/lib/swiss.ts` — Team Swiss score-group solver, S1/S2 pairings, and `optimizeRoundSides` integration.
- `src/lib/swiss.validation.ts` — Duplicate opponent, bye distribution, and color balance checks.
- `src/lib/pairingValidation.ts` — `validateIndividualRoundPairings` & per-round `auditIndividualRoundPairings` (prior scores, opponents, colors, score groups, float direction, and rule verification).
- `src/lib/individualStandings.ts` & `src/lib/swissTiebreaks.ts` — Tiebreak engines (`Buchholz Cut-1` → `Full Buchholz` → `Wins` → `Direct Encounter` → `Drawing of Lots`).

---

## Score-Group Pairing vs General Strength Ranking

- **Pure Strength/Rating Ranking (Incorrect for Swiss)**: Sorts everyone once by rating and pairs 1 vs 2, 3 vs 4 repeatedly regardless of tournament results.
- **Curius Dutch Score-Group Pairing**:
  1. Players are grouped strictly by **current tournament points** (`points` descending), then initial seed (`rating` descending) inside each score group.
  2. Within a score group `G` of size `2k`, top half `S1` (`0..k-1`) is paired against bottom half `S2` (`k..2k-1`) via transposition/backtracking so `#1` in group faces `#(k+1)` in that group.
  3. **Odd Score Groups (Floaters)**: When a group has an odd number of players, one eligible player floats down cleanly into the next lower score bracket, preferring candidates who have not recently floated in the same direction (`floatHistory` penalty added in v3.1).
  4. **Repeat Opponents**: Strictly forbidden (`avoidRematches: true`). If no pairing exists without a rematch, generation stops and reports an explicit diagnostic instead of silently outputting invalid pairings.
  5. **Color Allocation**: Avoids `|W - B| > 2` and avoids `>= 3` consecutive same colors.

---

## Mathematical Consistency Audit of the 20-Player Fixture (`3 Wins, 10 Draws, 7 Losses`)

- A round of `20` active players contains exactly **`10` pairings (games)**.
- In standard over-the-board chess without unplayed forfeits:
  - `5` drawn games (`0.5–0.5`) produce `10` player draw outcomes (`5 White + 5 Black`).
  - The remaining `5` decisive games MUST balance `Wins === Losses` (`5 wins + 5 losses`).
- To produce **3 player wins, 10 player draws, and 7 player losses** across 20 players in 10 boards without inventing missing outcomes:
  - `3` decisive boards (`1–0` or `0–1`) = `3 wins + 3 losses`
  - `5` drawn boards (`0.5–0.5`) = `10 player draws`
  - `2` double-forfeit boards (`0–0F`) = `0 wins + 4 losses` (both absent players score `0`)
  - Sum = **`3` Wins + `10` Draws + `7` Losses = `20` player outcomes across `10` matches**.
- This exact scenario is verified in `src/lib/__tests__/phase4SwissAudit20.test.ts` alongside a full 5-round 20-player progression, odd 19-player BYE handling, and repeat-opponent rejection tests.

---

## Official Regulation Note: Sevilla Attribution
Narxoz tournament regulations specify *Sevilla* as official pairing software. Curius does **not** claim binary equivalence with Sevilla's proprietary pairing heuristics. Instead, Curius executes its own deterministic FIDE-compliant Dutch score-group engine (`dutch_curius`), exports per-round pairing audits, and provides CSV pairing import/export so an arbiter can load or cross-check external Sevilla pairings directly.
