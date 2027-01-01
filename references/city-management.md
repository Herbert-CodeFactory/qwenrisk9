# City management and economy: current implementation notes

> **[IMPLEMENTED — PARTIAL REFERENCE]** This file records current city-management behavior and server details; it is not the canonical place for shared design decisions. Use [Economy Design](../docs/ECONOMY_DESIGN.md), [Building Design](../docs/BUILDING_DESIGN.md), and the root [Game Design](../GAME_DESIGN.md) for status-tagged design rules. Current code may differ from future design.

## What the player decides

Open **Cities & buildings** or select a city on the map. Beside **Buildings**, choose **Build** to compare costs, time and effects. Open **Economy** for national balances and forecasts. All cities use one production model; there is no focus selector.

Each population point produces 10 Money, one Manpower, one Component and two Supplies per game day, before applicable Money or Manpower building bonuses. Only provinces without cities pay a flat 1 Money and do not produce those city resources. Population is an abstract game value. Percentages from different buildings add, and only the completed level counts. Fractional Money is retained.

Example: Stockholm starts at population five with Air Base I and Naval Port II. Its daily income is 50 × (1 + 0.05 + 0.20) = 62.5 Money. Arms Industry I increases that to 67.5.

Provisional starting economy: 300 Money, 700 Components, 750 Supplies, zero Manpower, and one free Motorized Infantry in every controlled city. Motorized Infantry costs 500 Money, 100 Components, 150 Supplies and 100 Manpower, paid at acceptance, and trains for one game day at a completed Army Base. With the current 32 population across nine cities, Manpower and Components each replenish at 32/day and Supplies at 64/day; see [Economy Design](../docs/ECONOMY_DESIGN.md) for the full balance assessment. Controlled, populated cities gain 10% of the next population point daily, carrying excess progress to the next point up to population 20. Growth applies after payout. Visual tiers stop at six. Recovery is for living idle friendly garrisons and stops at maximum HP; current infantry have just 10 HP, so even baseline recovery can fully heal them in a day.

## Ownership, authority and timing

- Cities retain identity, growth, population and completed buildings through capture. Control follows the linked province. National reserves stay with the previous controller.
- The world clock pays whole days, including catch-up after downtime. At a tie, training finishes first and the existing controller receives the day's income before movement transfers the district. Each interval uses the owners at that point. The persisted day anchor prevents duplicate payments. See [clock and recruitment](INFANTRY_ECONOMY.md).
- `src/city-economy.js` supplies settlement and the public forecast. `player.cash` stores Money; `player.stockpile` holds other balances. `player.daily` and `city.output` are derived, not saved. Balances saturate at the safe integer limit. Fog of war is a separate decision.

## Buildings are entities, not artwork

`state.buildings` is a registry keyed by stable ID. A record contains `id`, `cityId`, `type` and positive integer `level`. Its city reference is the only location link. The inspector lists that city's records; decorative map houses are unrelated. Neither city nor province carries a duplicate level table.

## Construction and upgrades

The [server catalog](../src/building-catalog.json) defines provisional costs and durations in game days. No player can submit a definition. One record per city and type.

| Site | Completed effect |
|---|---|
| Army Base | Unlocks ground training; one level. |
| Recruitment Office | Each level adds one daily Manpower per population (provisional). |
| Arms Industry | +10%, +25%, +50% Money. |
| Hospital | +10% growth per level; daily recovery 10 → 15 → 20 → 25 HP. |
| Fortifications | Multiply the existing 1.66 garrison defense by 1.33, 1.66 or 2. No field or attack bonus. |
| Air Base | Capitals start at I. Each level adds 5% Money and growth. Aircraft operations later. |
| Naval Port | Coastal cities only; coastal capitals start at II. Each level adds 10% Money. Naval production later. |

- The city list shows outstanding work. Costs are checked and paid in full on acceptance. A disabled purchase indicates missing funds or a completed level cap.
- `POST /api/cities/upgrade` targets a specific game, city, type and absolute level. Level one constructs, later levels upgrade the same record. Only the next level can be ordered. Repeating an active or completed target is a no-op, not an instruction to buy the following level.
- One project runs per city; other types wait in order. Other cities and military recruitment run independently. Accepted start and completion timestamps survive restarts and speed changes. Old levels stay active until completion. At a tie, construction completes before recruitment, payout and movement. Capture preserves completed buildings and cancels unfinished work without a refund. Players may cancel an active or waiting project in a controlled city for a 50% refund of its original cost; Money can be fractional, while fractional non-Money refunds round down to whole units. Later projects in that city move forward to fill the canceled time.
- Rural upgrades are deferred. Keep a separate catalog and location key rather than giving rural provinces phantom cities. See [map direction](map-direction.md).
