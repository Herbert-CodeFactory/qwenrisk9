# Economy Design

This document is the focused home for resource balances, income, spending, population growth and economic timing. Shared world rules and research-day eligibility live in the root [Game Design](../GAME_DESIGN.md); construction costs and per-building effects live in [Building Design](BUILDING_DESIGN.md).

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

## Infantry recruitment direction

**[DECIDED — FUTURE]** Motorized Infantry is the default infantry and establishes the standard recruitment/deployment duration. National Guard has lower generic Attack and Defense than Motorized Infantry and a much shorter recruitment/deployment time; this supports last-line defense and mass-recruitment strategies. Exact Attack/Defense values, durations and cost differences remain unresolved. The current one-game-day implementation does not yet reflect this per-unit timing direction.

## Research and spending direction

**[DECIDED — FUTURE]** Research items have a cost and a minimum eligible game day. Research is not an accumulating research-points currency or a per-unit tier progression. See [Research and day gates](../GAME_DESIGN.md#research-and-day-gates) for the shared rule.

**[PROPOSED examples, not final balance]** Infantry is an example of a cheap Day 1 unlock; nuclear bombs are an example of a technology unavailable before Day 45.

**[UNRESOLVED]** Exact item costs, the resource or resource mix charged, the complete day-gate schedule, and any limits on how many unlocks a player can purchase at once. Do not invent a separate research-point income or timer.

## Principles and open economy work

**[DECIDED — FUTURE]** Keep resource balances and costs understandable, and make any future income/spending rules explicit rather than implying them from display fields.

**[UNRESOLVED]** Sources and spending rules for Supplies, Components and Fuel; national storage/capacity; trade; upkeep; unit-specific operating costs; the complete starting economy; and how NPCs receive or spend resources. These remain design work, not assumed mechanics.

Building prices, durations and effects are maintained in [Building Design](BUILDING_DESIGN.md). The root [Game Design](../GAME_DESIGN.md) remains authoritative for victory-point population and research eligibility.
