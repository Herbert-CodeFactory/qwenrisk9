# World design and implementation notes

> **[MIXED: PRODUCT DECISIONS AND IMPLEMENTATION NOTES]** The root [Game Design](../GAME_DESIGN.md) is the canonical home for shared world rules and their current status. This file preserves world-specific implementation decisions, operational guidance and acceptance checks; it is not a release manifest, and statements here do not imply that the complete rules are implemented.

The project is named **FossRisk**. See the [branding notes](brand-transition.md) for current naming and storage conventions.

Check `dev` for implementation status. This brief supplements the [military plan](../references/semi-real-time-military-plan.md) and [roadmap](../ROADMAP.md). At the 2026-12-29 pre-branding baseline, `origin/dev` included the merged full-v2 map; the separate local port-3000 runtime was left running from the `dev` worktree at `79b6b044`. This is a runtime snapshot, not release readiness. A code merge does not authorize restarting or migrating a live game.

## Working agreement

- Keep `dev` as the integration branch and `main` as a separate release target; do not retire `dev` merely because work is later promoted. Mew must explicitly approve any merge or promotion into `main`; approval for documentation alone is not approval for gameplay or graphics.
- Before implementation testing, identify the listener and save path. Do not restart or mutate the live port-3000 game as part of integration. Run mutating tests on separate ports with disposable saves; preserve runtime settings and user data.
- Deliver via Git. No delivery archives, duplicate checkouts or versioned runtime copies at workspace root. Remove only your own integrated task worktrees after confirming no active process or state depends on them. Protect saves, private data, uncommitted edits and design references.

## World model

Land provinces are territories, not cities. Each playable country has one capital (population 5) and eight regional cities (3 or 4). [Rural subdivisions](../references/map-direction.md) do not create cities. Capture changes control, not population or buildings. Joining later does not reclaim conquered settlements.

Make a city separately inspectable inside its province. A defender holding a city receives **1.66× Defense damage** once, never an attacking bonus. Apply it to the defender's first, Defense-based damage step; do not grant it to open ground. Distinguish the garrison from other units if movement within a province becomes possible.

See [city management](../references/city-management.md) for all seven buildings, their effects and server checks. Map houses illustrate population, not purchased upgrades.

## Production

Queue Motorized Infantry at a completed Army Base for the provisional cost of 500 Money, 100 Components, 150 Supplies and 100 Manpower, paid at acceptance. Use a serial queue per production site and independent queues between sites. Motorized Infantry sets the standard recruitment/deployment duration; National Guard's duration is much shorter. Exact per-unit durations remain unresolved, while the implemented Motorized Infantry order takes one game day. Persist deadlines and retry receipts. Resolve completion before movement at equal timestamps. A lost site cancels the previous owner's pending production without refund. City-produced Components and Supplies are renewable; see [Economy Design](ECONOMY_DESIGN.md) for rates and balance constraints.

## Seas and presentation

Use large inspectable water tiles, approximately eight or nine across the Baltic including its gulfs. Water is not taxable, recruitable or traversable by infantry. Keep existing special crossings and blockades distinct from a future naval navigation graph. Sea areas are gameplay abstractions, not jurisdictional claims.

**Great Lakes freshwater navigation is not implemented.** The current movement order (`POST /api/units/move` → `WorldOperations.orderMovement`) requires existing province IDs, routes through province-neighbor edges and registered special passages via `UnitRouting`, and arrival settlement rechecks those same edges in `advanceWorld`. Its persisted timed waypoint arrays could carry a route without adding water-node save state, but no freshwater route graph is registered. `waterways.js` only renders `assets/terrain/waterways.json`; that generated asset contains simplified, unnamed water geometry rather than a connected navigation graph. A geometric connectivity audit of the EPSG:8857 bundle (2.5 km feature-join tolerance) leaves the Ottawa River and Montreal-side centerlines separate from the St. Lawrence/Great Lakes component; for example, the nearest relevant river centerline features are about 83 km apart between the Ottawa River and the Montreal-side segment, and about 118 km from that Montreal-side segment to the St. Lawrence link at Lake Ontario. Those gaps are not a safe basis for inventing channel waypoints. The task authorizes Montreal as a named geographic waypoint only, not a playable district; `city-districts.json` has no Montreal city record. Existing IDs identify Toronto (`CAN_3`) and Chicago (`USA_4`). A safe gameplay slice can use existing province endpoints and keep Montreal as a non-stopping waypoint, but the missing connected route geometry must be selected and validated first. Naval IDs are currently limited to the blockade set in `SeaPassages`; `UnitCapabilities` has no naval movement capability, and existing `canEnter` rejects non-capturing units entering unowned or foreign-owned provinces. Any implementation must add naval-only route eligibility and arrival revalidation without making infantry freshwater-capable or changing land neighbors/ocean zones. The Great Lakes navigation follow-up remains open.

Future work also includes ports, fleet movement, straits, naval range and control.

Graphics work runs in parallel. Keep readable terrain under political colors, clear ownership, quiet internal boundaries, population-scaled waterfront-safe cities, and live unit controls. Preserve click selection, drag selection and hold-to-pan. Check the Baltic, dense coasts, mountains, deserts and tropics at multiple scales before releasing visual changes.

## Acceptance checks

Use disposable games to check queued orders before and after restart, insufficient cash and retries, conquest with pending units, identical building levels after capture, city vs field combat, and sea selection without land orders. Check both new and existing games, confirm the served UI and inspect CI for the exact target revision.
