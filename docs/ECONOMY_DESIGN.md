# Economy Design

This document is the focused home for resource balances, income, spending, population growth and economic timing. Shared world rules and research timing/day eligibility live in the root [Game Design](../GAME_DESIGN.md); construction costs and per-building effects live in [Building Design](BUILDING_DESIGN.md).

## Status labels

- **[DECIDED — FUTURE]** Chosen product rule; not necessarily implemented.
- **[PROPOSED]** A documented candidate that is not confirmed as a rule.
- **[UNRESOLVED]** A value or behavior still needs a decision.
- **[IMPLEMENTED — PARTIAL]** Present in the current code, but not proof that the full design is finished or acceptance-tested.

## Current economy in code

**[IMPLEMENTED — PARTIAL]** The current server has a shared world clock. `GAME_SPEED=1` is one real day per game day; `4` is six real hours per game day; `20` is 72 real minutes per game day. The speed is server-wide. See `src/game-clock.js` and `../references/INFANTRY_ECONOMY.md` for current order timing and UI behavior.

**[IMPLEMENTED — PARTIAL]** The current settlement logic in `src/city-economy.js` uses these rules:

- A controlled province without a city produces 1 Money per game day.
- A controlled city produces `population × (100 + summed Money bonus) ÷ 10` Money per game day. Fractional Money is retained.
- A city produces `population × (1 + summed Recruitment Office manpower bonus)` Manpower per game day; the base is one Manpower per population.
- City population grows over time up to the current cap. Exact growth bonuses are affected by completed buildings.
- A living, idle friendly unit garrisoned in its city recovers HP according to that city's completed Hospital level.
- Current national stockpile fields include Manpower, Supplies, Components, Fuel and Research, but the settlement function does not currently generate all of these resources. A stored field is not evidence that its economy is implemented.

**[IMPLEMENTED — PARTIAL]** Infantry recruitment currently costs 1 Money and trains for one game day at a completed Army Base. This is the current infantry path, not a price/time rule for the proposed 39-type roster. See `../references/INFANTRY_ECONOMY.md` for current movement and recruitment behavior.

## City production direction

**[DECIDED — FUTURE]** Do not add a player-selectable city-production focus. City baseline output is determined by population; completed buildings add explicit, predictable effects. With equal population and the same completed building levels, cities have equal baseline output. Any location-specific exception must be separately specified as an explicit modifier before implementation; this rule does not imply a particular location bonus.

**[IMPLEMENTED — PARTIAL]** The current code has no per-city production-focus setting or focus-selection API. The `focuses` list in `src/city-economy.js` is a resource-name allowlist used to validate construction costs, not a city setting.

## Infantry recruitment direction

**[DECIDED — FUTURE]** Motorized Infantry is the default infantry and establishes the standard recruitment/deployment duration. National Guard has lower generic Attack and Defense than Motorized Infantry and a much shorter recruitment/deployment time; this supports last-line defense and mass-recruitment strategies. Exact Attack/Defense values, durations and cost differences remain unresolved. The current one-game-day implementation does not yet reflect this per-unit timing direction.

## Research and spending direction

**[DECIDED — FUTURE]** Each technology/level has resource costs and its own research duration in game time; an earliest eligible game day applies where specified. These durations use the shared global in-game clock multiplier. Research is not an accumulating research-points currency or one global cooldown, and a tier progression must not be assumed for every unit. See [Research and day gates](../GAME_DESIGN.md#research-and-day-gates) for the shared rule.

**[DECIDED — FUTURE examples]** Motorized Infantry L1 and Fighter Jet L1 each require resources and take 1 game-time minute to research. Tanks L1 requires resources, takes 24 game-time hours and is available from Day 3 onward. No additional prerequisites were specified for the first two examples. Fighter Jet L1 is the default Air Superiority Fighter / air-dominance role. Multi-Purpose Fighters are a completely separate research tree, not an upgrade path from Air Superiority Fighters; see [Unit Design](UNIT_DESIGN.md#fighters-and-multirole-aircraft). Existing examples such as a cheap Day 1 infantry unlock and nuclear bombs unavailable before Day 45 remain proposals, not final balance.

**[UNRESOLVED]** Exact item costs and resource mix, the complete duration/day-gate schedule beyond the examples above, and any limits on how many unlocks a player can research at once. The current research action is immediate; the per-item costs, timers and gates are future design and are not implemented yet.

## Principles and open economy work

**[DECIDED — FUTURE]** Keep resource balances and costs understandable, and make any future income/spending rules explicit rather than implying them from display fields.

**[UNRESOLVED]** Sources and spending rules for Supplies, Components and Fuel; national storage/capacity; trade; upkeep; unit-specific operating costs; the complete starting economy; and how NPCs receive or spend resources. These remain design work, not assumed mechanics.

Building prices, durations and effects are maintained in [Building Design](BUILDING_DESIGN.md). The root [Game Design](../GAME_DESIGN.md) remains authoritative for victory-point population and research eligibility.
