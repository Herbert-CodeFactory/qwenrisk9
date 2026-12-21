# City management and economy

## What the player decides

Open **Cities & buildings** to compare controlled cities by daily output. Pick a city there or on the map, then choose its **Production focus**. Open **Economy** to see national balances and daily production. The rates below are provisional tuning, not a finalized resource or building design.

Each controlled province pays $1 per game day, even without a city. A city produces one additional unit per population point in exactly one category: money, manpower, supplies, components, fuel or research. Population is an abstract game value, not a head count. The default is supplies, keeping the previous cash flow until a player opts in. A city at zero population produces nothing; its province still pays tax.

Example: with nine provinces and all cities on supplies, income is $9/day. Switching a population-five capital to money brings income to $14/day and reduces supplies by five per day. Losing that district costs the former controller $6/day while the focus remains unchanged. Accumulated national reserves do not transfer.

Money is spendable now: infantry still costs $1 up front. Other reserves start at zero and accumulate; they have **no spending rules yet**. Rates are gross output, not a forecast of orders. No passive upkeep, trading, growth, morale, terrain bonuses or research unlocks are implied. This keeps future unit and building costs open. No implicit links to the old turn-based resource system.

## Ownership, authority and timing

- Provinces define control and movement. Cities have independent IDs, selection, population, focus and garrisons. Control comes from the linked province, never a second mutable owner. Capture preserves the city's identity, focus and buildings. Existing recruitment cancellation rules still apply.
- `POST /api/cities/focus` requires a bearer session, matching `gameId`, controlled `cityId` and supported `focus`. It sets an absolute choice, never credits resources. Changing focus is free; the last accepted choice before the payout wins. The server settles due events before changing focus. No prorating.
- The world clock pays whole days, including catch-up after downtime. At a tie, training finishes first and the existing controller receives the day's income before movement transfers the district. Each interval uses the owners at that point. The persisted day anchor prevents duplicate payments. See [clock and recruitment](INFANTRY_ECONOMY.md).
- `src/city-economy.js` supplies both settlement and the public `/api/game` forecast. `player.cash` is the only treasury. `player.stockpile` holds non-cash balances; `player.daily` and `city.output` are derived, not saved. Balances saturate at the safe integer limit. As with the existing treasury, amounts and focuses are public in this prototype; fog of war is a separate decision.

## Buildings are entities, not artwork

`state.buildings` is a registry keyed by stable ID. A record contains `id`, `cityId`, `type` and positive integer `level`. Its city reference is the only location link. The inspector lists that city's records; decorative map houses are unrelated. Neither city nor province carries a duplicate level table.

The existing upgrade path supports one instance of a type per city. The first accepted level creates the record, subsequent levels retain its ID. `src/cities.js` checks control; `src/buildings.js` checks server definitions, next-level cost, funds and cap. The **live catalog is empty**. No player can create a type by submitting a definition. Tests inject a fixture only to exercise creation, upgrades, capture and reload.

Before enabling construction, decide types, repeatable instances, prerequisites, costs, durations, queue capacity, cancellation, capture damage and effects. The current level operation is immediate, not a timed construction queue. Require retry-safe paid orders before exposing it as a build control.
