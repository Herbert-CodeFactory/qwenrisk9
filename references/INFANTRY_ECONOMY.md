# Infantry and basic economy: current implementation notes

> **[IMPLEMENTED — PARTIAL REFERENCE]** This file records current game-clock, infantry recruitment and movement behavior; it is not the canonical design for general movement, victory or economy. Use the root [Game Design](../GAME_DESIGN.md) and [Economy Design](../docs/ECONOMY_DESIGN.md) for status-tagged rules. Current code may differ from future design.

The server advances the world continuously, even with no browser connected. Set `GAME_SPEED` at startup to any finite numeric multiplier from 1 through 40, inclusive. The default `1` means 24 hours per game day; `4` means 6 hours, `20` means 72 minutes, and `40` means 36 minutes. Fractional speeds are accepted. For example, `GAME_SPEED=20 node server.js`. The HUD shows elapsed game days, time of day and speed. This clock uses `economy`, not the legacy turn counter or optional AI loop. `ECONOMY_DAY_MS` is a mutually exclusive test override with a wall-clock movement minimum.

Countries start with one infantry and 300 Money. Whole days settle once, including after restart. Speed changes settle elapsed days at the old rate and preserve partial-day progress. At a tied arrival the previous controller receives income first.

Infantry costs 1 Money and takes one game day per order at a completed Army Base. Movement uses district anchors and defaults to 2 km per game hour (`INFANTRY_SPEED_KMH`). Each leg takes at least 16 game seconds (twice `UNIT_MOVE_MS`), divided by the speed multiplier. Existing routes and training orders retain their accepted deadlines across speed changes. On arrival the server checks the destination again; if it is now defended, the unit remains at its origin.

Distance approximates great-circle travel between province anchors. [Water barriers](../assets/GEOGRAPHY.md) remove certain routes and add 50% to marked crossings.

Shift-right-click a land destination to add it after the last stop for each selected unit. Repeat to chain destinations, including a return trip. A plain right-click replaces the remaining itinerary after the current leg. Each leg is checked again as the unit travels; a new obstacle can interrupt the route. Attacks are not queued.

Units belonging to the same player in the same territory appear as a stack with a count. Left-click the stack to select a unit and click again to cycle, or left-drag to select multiple units. Hold right-click to preview a move, then release over a territory to order it; release over an enemy unit to attempt direct fire. A multi-unit command sends individual orders, not a formation order. Moving units appear separately along their routes.

Moving units can receive a new destination. They finish their current leg at its original arrival time, then follow the revised route; ordering them to their current next territory clears later legs. If the next territory becomes defended, the existing arrival checks can stop the unit instead. Individual orders in a group can still fail when their destinations are unreachable or blocked.

After the server accepts a move, a temporary local-clock ETA appears at the destination. For a group it shows the latest accepted unit's ETA. The unit bar shows the selected unit's next waypoint and final destination estimates. These use saved server timings, but are estimates: later rerouting or blocked territory can change or prevent arrival.

Infantry captures adjacent unclaimed or enemy territory on arrival if it has no defending troops or living enemy units. Friendly territory can be entered normally. Defenders are checked both when an order is issued and on arrival. The new controller receives production starting at the next income boundary.

New unit orders require the session issued at country selection. The browser keeps it in session storage; the server stores only its hash and expiration so it can validate orders after a restart. Old saves and sessions created before this feature have no recoverable session hash. Their players receive a starter infantry and balance on migration but cannot issue these new orders without a new session; account recovery is not implemented.

Distance-based infantry movement does not yet account for roads or terrain, and unit instances are not fully integrated with legacy troop counts. Capture is limited to undefended territory; the separate direct-fire attack is provisional. Existing legacy endpoints have separate authentication and security limitations; these changes do not make the game secure for multiplayer.
