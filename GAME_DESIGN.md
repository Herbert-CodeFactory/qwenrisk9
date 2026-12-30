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

**[DECIDED — FUTURE]** Research is defined per technology/level: each item has resource costs, a game-time research duration and, where specified, an earliest eligible game day. Research is not an accumulating research-points currency or an assumed universal tier tree; define each technology/level and its dependencies explicitly. An item unlocks after its cost is paid, its day gate is met and its duration elapses. Research durations use the same global in-game clock multiplier as other timed gameplay systems; they are not governed by one global research cooldown. See [Economy Design](docs/ECONOMY_DESIGN.md#research-and-spending-direction) for the current technology-specific examples.

**[PROPOSED examples, not final balance]** Infantry could be a low-cost item available from Day 1; nuclear bombs could be unavailable until Day 45. These illustrate early versus late access, not approved costs or a complete research list.

**[UNRESOLVED]** Exact resource types and amounts, the complete duration and day-gate schedule beyond the decided examples, research prerequisites, and how an unlock applies to units/buildings or is displayed in the UI. Unit-specific unlocks and effects belong in [Unit Design](docs/UNIT_DESIGN.md); shared timing and world rules remain here.

## Movement and attacks

**[DECIDED — FUTURE]** Orders are made on the world map. Units use legal routes between provinces; the destination and current world state determine whether an order can proceed. Eligible units may capture an enemy province, while cities remain separately valuable world objects. The exact route, movement and capture rules belong here, not in each unit entry.

**[IMPLEMENTED — PARTIAL]** The current game has basic infantry movement/capture and a separate limited direct-fire path. This is not the final movement or combat design; do not infer full military behavior from those existing actions.

**[DECIDED — FUTURE]** The default combat model uses one generic **Attack** and one generic **Defense** value per unit. Air units may have explicit domain-scoped air-to-air values and separately specified ground-attack modes; these are deliberate exceptions, not a return to the legacy per-target-class matrix. Each combat turn resolves in this order:

1. The defender applies its Defense value as damage to the attacker.
2. If the attacker survives, it applies its Attack value as damage to the defender.

This defender-first sequence intentionally favors the defender. For air-to-air combat, the applicable air Defense damages the attacker first; if it survives, the attacker's air Attack damages the defender. The default Level 1 Fighter Jet is an Air Superiority Fighter with 100 HP, 25 Attack and 25 Defense against air units. Its strafing attack against ground infantry deals 1 damage, not its 25 air Attack. The separate Multi-Purpose Fighter tree supports air-to-air combat and bombing; its air values and the bombing example are documented in [Unit Design](docs/UNIT_DESIGN.md). Values for other units and aircraft variants remain unresolved unless explicitly stated. Do not infer values from the separate legacy source database.

**[UNRESOLVED]** Combat-turn cadence; which units engage in a mixed formation and how damage is assigned among them; how simultaneous engagements resolve; how ground defenses or counterfire interact with aircraft strafing/bombing; and any future terrain, research, supply, stacking or other modifiers. Do not silently restore the legacy target-class formula or infer values from the separate legacy source database.

See [Unit Design](docs/UNIT_DESIGN.md) for the 39 selected unit definitions, roles, generic combat placeholders and explicit aircraft exceptions.

## Victory and coalitions

**[DECIDED — FUTURE]** A player wins by controlling at least **80% of the world's total province-and-city population points**. The baseline calculation is:

`controlled points ÷ total world points ≥ 0.80`

The controller's score includes the populations of its controlled provinces and cities; the denominator includes all scored provinces and cities. Population changes can therefore change both the value of an objective and the world total.

**[DECIDED — FUTURE]** Coalitions will eventually be able to share a victory condition: add their members' controlled points for the coalition's score.

**[PROPOSED coalition scaling]** The threshold may vary by coalition size to make solo or smaller-coalition wins easier. Examples discussed: a five-player coalition at 80%, and a four-player coalition at about 75%. These examples and the scaling formula are not final.

**[UNRESOLVED]** Exact coalition-size thresholds, whether coalition membership is locked or can change during a game, and how neutral/NPC-owned points, ties and simultaneous victory claims are handled. The 80% solo baseline is decided; the scaling mechanics are not.

## Design-document boundaries

- Keep shared rules and cross-system formulas here.
- Keep each unit's identity, generic Attack/Defense values, movement and special abilities in [Unit Design](docs/UNIT_DESIGN.md).
- Keep resource generation, balances and spending details in [Economy Design](docs/ECONOMY_DESIGN.md).
- Keep building catalog entries and building-specific effects in [Building Design](docs/BUILDING_DESIGN.md).
- Older implementation notes may describe current code or unapproved proposals. They do not override a status-tagged rule here; migrate useful material into these canonical documents without turning an implementation detail into a design decision.
