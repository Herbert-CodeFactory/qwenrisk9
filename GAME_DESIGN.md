# Game Design

This is the canonical home for the game's shared rules: world structure, movement, research, attacks, scoring and victory. The focused catalogs are [Unit Design](docs/UNIT_DESIGN.md), [Economy Design](docs/ECONOMY_DESIGN.md) and [Building Design](docs/BUILDING_DESIGN.md). Those documents hold per-unit data, economic detail and building detail; this document owns rules shared across those systems.

## Status labels

- **[DECIDED — FUTURE]** A product rule Mew has chosen, but that is not yet implemented.
- **[PROPOSED]** A design idea exists, but Mew has not confirmed it as a rule.
- **[UNRESOLVED]** More design is needed; do not silently fill in a value or behavior.
- **[IMPLEMENTED — PARTIAL]** Some related code or gameplay exists. This does not claim that the complete design is implemented or acceptance-tested.

A decided rule may still be future work. “Implemented” describes the current game, not approval of a proposed design. Numerical examples are not final balance unless explicitly marked decided.

## Current game versus intended design

**[IMPLEMENTED — PARTIAL]** The repository contains a district/province map, cities, a shared game clock, city income and construction, and basic infantry orders. Existing attack code is a legacy/limited path; it is not the complete proposed military system. Full military operations, autonomous NPC play, and a complete multiplayer experience are not implemented. See [Roadmap](ROADMAP.md) for development progress and [Geography](assets/GEOGRAPHY.md) for map-data facts.

## World, provinces and cities

**[DECIDED — FUTURE]** The world is made of countries, provinces and cities. Province movement, terrain, routes, city relationships and the ways these objects affect gameplay belong here, so their shared rules are defined once rather than scattered among unit or building catalogs.

**[DECIDED — FUTURE]** Provinces and cities both contribute population-weighted points to the world's victory total. Each scored province contributes its province population; each scored city contributes its city population. A city is therefore a separately valuable objective, generally worth much more than its surrounding province.

**[DECIDED — FUTURE; approximate target]** Province population should grow slowly. The intended scale is that many provinces may have only about 1–2 population after roughly 80 in-game days. “80 days” and “1–2” are examples of the desired scale, not finalized rates or caps.

**[UNRESOLVED]** Final population values and growth curves, how province population excludes or relates to city population in the underlying data, and detailed terrain and route effects still need exact rules. Do not double-count population accidentally when constructing the world-point denominator.

## Research and day gates

**[DECIDED — FUTURE]** Research is a cost-based unlock with an earliest eligible game day. It is not a separate accumulating research-points currency or an assumed per-unit tier tree. Once an item is eligible and its cost is paid, it unlocks; no extra research timer is part of this current design.

**[PROPOSED examples, not final balance]** Infantry could be a low-cost item available from Day 1; nuclear bombs could be unavailable until Day 45. These illustrate early versus late access, not approved costs or a complete research list.

**[UNRESOLVED]** Exact costs, which existing resource or resources pay for them, the complete day-gate list, and how an unlock applies to units/buildings or is displayed in the UI. Unit-specific unlocks and effects belong in [Unit Design](docs/UNIT_DESIGN.md); shared timing and world rules remain here.

## Movement and attacks

**[DECIDED — FUTURE]** Orders are made on the world map. Units use legal routes between provinces; the destination and current world state determine whether an order can proceed. Eligible units may capture an enemy province, while cities remain separately valuable world objects. The exact route, movement and capture rules belong here, not in each unit entry.

**[IMPLEMENTED — PARTIAL]** The current game has basic infantry movement/capture and a separate limited direct-fire path. This is not the final movement or combat design; do not infer full military behavior from those existing actions.

**[PROPOSED — shared combat calculation]** The legacy 43-unit proposal suggests calculating each unit's effective strength as:

`base strength × health efficiency × terrain modifier × research modifier × stacking efficiency × supply efficiency`

Its proposed health efficiency is `0.25 + 0.75 × (current HP / maximum HP)` for a surviving unit; a zero-HP unit is destroyed. Apply a unit's own attack or defense value against the target's class, with terrain effects applied to each unit and role. These are proposed rules copied from the earlier unit design, not confirmed or implemented game rules.

**[UNRESOLVED]** Distance and speed units, attack eligibility/range, combat timing, randomness or deterministic resolution, converting strength into HP loss, distributing damage across mixed formations, simultaneous attacks, rounding, and how legacy troop counts map to the proposed units. Do not use the proposed strength equation as an implementation contract until those decisions are settled.

See [Unit Design](docs/UNIT_DESIGN.md) for the 39 selected proposed unit definitions and their supplied baseline values.

## Victory and coalitions

**[DECIDED — FUTURE]** A player wins by controlling at least **80% of the world's total province-and-city population points**. The baseline calculation is:

`controlled points ÷ total world points ≥ 0.80`

The controller's score includes the populations of its controlled provinces and cities; the denominator includes all scored provinces and cities. Population changes can therefore change both the value of an objective and the world total.

**[DECIDED — FUTURE]** Coalitions will eventually be able to share a victory condition: add their members' controlled points for the coalition's score.

**[PROPOSED coalition scaling]** The threshold may vary by coalition size to make solo or smaller-coalition wins easier. Examples discussed: a five-player coalition at 80%, and a four-player coalition at about 75%. These examples and the scaling formula are not final.

**[UNRESOLVED]** Exact coalition-size thresholds, whether coalition membership is locked or can change during a game, and how neutral/NPC-owned points, ties and simultaneous victory claims are handled. The 80% solo baseline is decided; the scaling mechanics are not.

## Design-document boundaries

- Keep shared rules and cross-system formulas here.
- Keep each unit's identity, stats, target matchups and special abilities in [Unit Design](docs/UNIT_DESIGN.md).
- Keep resource generation, balances and spending details in [Economy Design](docs/ECONOMY_DESIGN.md).
- Keep building catalog entries and building-specific effects in [Building Design](docs/BUILDING_DESIGN.md).
- Older implementation notes may describe current code or unapproved proposals. They do not override a status-tagged rule here; migrate useful material into these canonical documents without turning an implementation detail into a design decision.
