# City management and economy

## What the player decides

Open **Cities & buildings** to compare controlled cities by daily output. Pick a city there or on the map, then choose its **Production focus**. Open **Economy** to see national balances and daily production. The rates below are provisional tuning, not a finalized resource or building design.

Each controlled province pays $1 per game day, even without a city. A city produces one additional unit per population point in exactly one category: money, manpower, supplies, components, fuel or research. Population is an abstract game value, not a head count. The default is supplies, keeping the previous cash flow until a player opts in. A city at zero population produces nothing; its province still pays tax.

Example: with nine provinces and all cities on supplies, income is $9/day. Switching a population-five capital to money brings income to $14/day and reduces supplies by five per day. Losing that district costs the former controller $6/day while the focus remains unchanged. Accumulated national reserves do not transfer.

Infantry still costs $1 up front. Other reserves start at zero. Construction can use any combination of the six balances. Rates are gross output, not a forecast of orders. No passive upkeep, trading, growth, morale, terrain bonuses or research unlocks are implied. No implicit links to the old turn-based resource system.

## Ownership, authority and timing

- Provinces define control and movement. Cities have independent IDs, selection, population, focus and garrisons. Control comes from the linked province, never a second mutable owner. Capture preserves the city's identity, focus and buildings. Existing recruitment cancellation rules still apply.
- `POST /api/cities/focus` requires a bearer session, matching `gameId`, controlled `cityId` and supported `focus`. It sets an absolute choice, never credits resources. Changing focus is free; the last accepted choice before the payout wins. The server settles due events before changing focus. No prorating.
- The world clock pays whole days, including catch-up after downtime. At a tie, training finishes first and the existing controller receives the day's income before movement transfers the district. Each interval uses the owners at that point. The persisted day anchor prevents duplicate payments. See [clock and recruitment](INFANTRY_ECONOMY.md).
- `src/city-economy.js` supplies both settlement and the public `/api/game` forecast. `player.cash` is the only treasury. `player.stockpile` holds non-cash balances; `player.daily` and `city.output` are derived, not saved. Balances saturate at the safe integer limit. As with the existing treasury, amounts and focuses are public in this prototype; fog of war is a separate decision.

## Buildings are entities, not artwork

`state.buildings` is a registry keyed by stable ID. A record contains `id`, `cityId`, `type` and positive integer `level`. Its city reference is the only location link. The inspector lists that city's records; decorative map houses are unrelated. Neither city nor province carries a duplicate level table.

## Construction and upgrades

The **live catalog is empty** pending building specifications. `src/building-catalog.json` maps stable type IDs to a display `name` and ordered `levels`. Each level has positive `days` in game time, a `cost` object and optional `bonus` object. Keys are resource IDs (`cash`, `manpower`, `supplies`, `components`, `fuel`, `research`); amounts are nonnegative integers. The array length is the cap. See `test/construction.test.js` for test-only definitions. No player can submit a definition.

- Select a controlled city. Its Buildings section shows the next available level, cost, duration and any focus bonuses. The Cities & buildings list shows outstanding work per city. Costs are checked and paid in full on acceptance. A disabled purchase indicates missing funds or a completed level cap.
- `POST /api/cities/upgrade` targets a specific game, city, type and absolute level. Level one constructs, later levels upgrade the same record. Only the next level can be ordered. Repeating an active or completed target is a no-op, not an instruction to buy the following level.
- One project runs per city; other types wait in order. Other cities and military recruitment run independently. Accepted start and completion timestamps survive restarts and speed changes. Old levels stay active until completion. At a tie, construction completes before recruitment, payout and movement. Capture preserves completed buildings and cancels unfinished work without a refund. No manual cancellation yet.
- Optional bonuses are additional units per day when a populated city has the matching production focus. Use the completed level's total bonus, not the sum of its past levels. Different buildings stack. No specific bonuses, prerequisites, damage or research unlocks have been chosen.
