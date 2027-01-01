# Economy Design

This document is the focused home for resource balances, income, spending, population growth and economic timing. Shared world rules and research timing/day eligibility live in the root [Game Design](../GAME_DESIGN.md); construction costs and per-building effects live in [Building Design](BUILDING_DESIGN.md).

## Status labels

- **[DECIDED — FUTURE]** Chosen product rule; not necessarily implemented.
- **[PROPOSED]** A documented candidate that is not confirmed as a rule.
- **[UNRESOLVED]** A value or behavior still needs a decision.
- **[IMPLEMENTED — PARTIAL]** Present in the current code, but not proof that the full design is finished or acceptance-tested.

## Current economy in code

**[IMPLEMENTED — PARTIAL]** The current server has a shared world clock and accepts any finite numeric `GAME_SPEED` from 1 through 40, inclusive; fractional speeds are supported. A game day lasts `86,400,000 / speed` milliseconds: `1` is 24 real hours, `4` is 6 hours, `20` is 72 minutes, and `40` is 36 minutes. The speed is server-wide. See `src/game-clock.js` and `../references/INFANTRY_ECONOMY.md` for current order timing and UI behavior.

**[IMPLEMENTED — PARTIAL]** The current settlement logic in `src/city-economy.js` uses these rules:

- A controlled province without a city produces 1 Money per game day.
- A controlled city produces `population × (100 + summed Money bonus) ÷ 10` Money per game day. Fractional Money is retained.
- A city produces `population × (1 + summed Recruitment Office manpower bonus)` Manpower per game day; the base is one Manpower per population.
- Each controlled city produces Components equal to its population and Supplies equal to twice its population per game day. Provinces without cities produce neither resource; the current building catalog has no Components or Supplies bonuses.
- City population grows over time up to the current cap. Exact growth bonuses are affected by completed buildings.
- A living, idle friendly unit garrisoned in its city recovers HP according to that city's completed Hospital level.
- National stockpiles contain Manpower, Supplies, Components, Fuel, Research and Electronics. Fuel and Electronics have no production source yet; Research is retained as a stored compatibility field and is not an accumulating currency.

**[IMPLEMENTED — PARTIAL; provisional balancing values]** A new player starts with 300 Money, 700 Components, 750 Supplies, and zero Manpower, Fuel, Research and Electronics. Existing valid balances are preserved; initialization only adds missing stockpile fields at zero. On initialization, each controlled city receives one free Motorized Infantry garrison, idempotently; the starter unit is not charged recruitment resources.

**[IMPLEMENTED — PARTIAL; provisional balancing values]** Motorized Infantry recruitment costs 500 Money, 100 Components, 150 Supplies and 100 Manpower, paid up front from the player's Money and stockpile. It takes one game day at a completed Army Base; orders are FIFO per production site. The values live in the authoritative unit definition in `public/js/unit-capabilities.js`, and the server validates every balance and deducts the complete cost atomically. See `../references/INFANTRY_ECONOMY.md` for current movement and order behavior.

**[IMPLEMENTED — PARTIAL]** The current playable map has 157 playable countries, each with nine cities and total city population 32. Before population growth, a typical full-control country therefore produces 32 Manpower, 32 Components and 64 Supplies per game day. Money forecast ranges from 331.5 to 423.5 per day across these countries, including seeded capital buildings and the 1-Money income from controlled non-city provinces. These are current-map estimates, not permanent design constants.

At 20× speed a game day is 72 minutes. The starting 750 Supplies pays for five recruits exactly; after that, Supplies production can cover 150 every 2.34 game days on average. Manpower and Components each produce 32 per day against a 100-per-unit cost, so they are the long-run bottleneck at 3.125 days per unit; whole-day settlement means the first purchase from zero Manpower takes four days (4h48m at 20×), with subsequent replenishment generally taking three to four days (3h36m–4h48m). The starting 300 Money reaches the 500 recruitment cost after one full income day. Production is therefore renewable and sustainable, but the first paid recruit is intentionally gated by Manpower rather than the Supplies reserve.

The 700 starting Components cover five recruits and leave 200 only before research. Motorized Infantry L1 research still costs 50 Components, so research plus five recruits leaves 150 Components, not the stated 200 reserve. Keeping the explicitly requested 700 starting balance means this reserve target is not met; 750 would be needed to preserve 200 after both costs. The current research cost also includes 1,000 Credits and 2,500 Manpower; at 32 Manpower per day, that is 79 full game days (about 94.8 real hours at 20×) of gross production before accounting for recruitment spending. This is a substantial provisional research gate, and research completion is not yet connected to recruitment availability.

## City production direction

**[DECIDED — FUTURE]** Do not add a player-selectable city-production focus. City baseline output is determined by population; completed buildings add explicit, predictable effects. With equal population and the same completed building levels, cities have equal baseline output. Any location-specific exception must be separately specified as an explicit modifier before implementation; this rule does not imply a particular location bonus.

**[IMPLEMENTED — PARTIAL]** The current code has no per-city production-focus setting or focus-selection API. The `focuses` list in `src/city-economy.js` is a resource-name allowlist used to validate construction costs, not a city setting.

## Infantry recruitment direction

**[DECIDED — FUTURE]** Motorized Infantry is the default infantry and establishes the standard recruitment/deployment duration. National Guard has lower generic Attack and Defense than Motorized Infantry and a much shorter recruitment/deployment time; this supports last-line defense and mass-recruitment strategies. Exact Attack/Defense values, durations and cost differences remain unresolved. The current one-game-day implementation does not yet reflect this per-unit timing direction.

## Research and spending direction

**[IMPLEMENTED — PARTIAL]** Each configured technology has its own resource cost and duration; an earliest eligible game day applies where specified. The server deducts costs when an order starts, then records completion after the technology-specific duration. Durations use the shared global in-game clock multiplier. Research is not an accumulating research-points currency or one global cooldown, and a tier progression is not assumed for every unit. Distinct technologies can run concurrently for one player; duplicate work on the same technology is rejected. See [Research and day gates](../GAME_DESIGN.md#research-and-day-gates) for the shared rule.

**[IMPLEMENTED — PARTIAL; provisional costs]** The current server catalog contains only these three entries. Costs are provisional: the Motorized Infantry and Fighter Jet examples use the placeholder amounts supplied by the user; Tank L1's placeholder amounts are not user-approved.

| Technology | Credits | Components | Manpower | Electronics | Fuel | Duration | Earliest day |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Motorized Infantry L1 | 1,000 | 50 | 2,500 | — | — | 1 game-time minute | No gate |
| Fighter Jet L1 | 2,500 | 250 | 100 | 100 | 100 | 1 game-time minute | No gate |
| Tank L1 | 5,000 | 1,000 | 1,000 | 50 | 250 | 24 game-time hours | Day 3 |

Credits are charged from the player's cash balance; the other listed resources are charged from the national stockpile. Costs are paid up front. The research endpoints are `GET /api/research` and authenticated `POST /api/actions/research`; active and completed orders are scoped to the authenticated player. A timer is converted using the server's current game-day length when research starts, so an existing order keeps its saved deadline if the server speed later changes. Completion is stored server-side but is not yet connected to unit production or a research UI. Components can now be acquired from city production; Electronics and Fuel still have no implemented income source.

**[UNRESOLVED]** Final costs for the three entries, the complete duration/day-gate schedule and prerequisites for the rest of the 39-type roster, resource income for Electronics/Fuel, and how research completion changes unit availability. The current backend has no overall per-player concurrency cap; whether one is desired remains a gameplay decision.

## Principles and open economy work

**[DECIDED — FUTURE]** Keep resource balances and costs understandable, and make any future income/spending rules explicit rather than implying them from display fields.

**[UNRESOLVED]** Final balancing of the provisional starting balances, production rates and recruitment prices; national storage/capacity; trade; upkeep; unit-specific operating costs; Fuel and Electronics sources; and how NPCs receive or spend resources. These remain design work, not assumed mechanics.

Building prices, durations and effects are maintained in [Building Design](BUILDING_DESIGN.md). The root [Game Design](../GAME_DESIGN.md) remains authoritative for victory-point population and research eligibility.
