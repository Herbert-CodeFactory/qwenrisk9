# World design and implementation notes

> **[MIXED: PRODUCT DECISIONS AND IMPLEMENTATION NOTES]** The root [Game Design](../GAME_DESIGN.md) is the canonical home for shared world rules and their current status. This file preserves world-specific implementation decisions, operational guidance and acceptance checks; it is not a release manifest, and statements here do not imply that the complete rules are implemented.

Check `dev` for implementation status. This brief supplements the [military plan](../references/semi-real-time-military-plan.md) and [roadmap](../ROADMAP.md).

The former `dev2` work is integrated into `dev`. As of 2026-12-28, the port-3000 runtime serves integrated commit `97908634` from a separate fresh state file; historical saves are not migrated and remain outside the active runtime. This is a local runtime snapshot, not release readiness. See the [development handoff](../references/DEVELOPMENT_HANDOFF.md) for exact runtime and pending-asset details. A code merge does not authorize restarting or migrating a live game.

## Working agreement

- Keep `dev` as the integration branch and `main` as a separate release target; do not retire `dev` merely because work is later promoted. Mew must explicitly approve any merge or promotion into `main`; approval for documentation alone is not approval for gameplay or graphics.
- Before implementation testing, identify the listener and save path. Do not restart or mutate the live port-3000 game as part of integration. Run mutating tests on separate ports with disposable saves; preserve runtime settings and user data.
- Deliver via Git. No delivery archives, duplicate checkouts or versioned runtime copies at workspace root. Remove only your own integrated task worktrees after confirming no active process or state depends on them. Protect saves, private data, uncommitted edits and design references.

## World model

Land provinces are territories, not cities. Each playable country has one capital (population 5) and eight regional cities (3 or 4). [Rural subdivisions](../references/map-direction.md) do not create cities. Capture changes control, not population or buildings. Joining later does not reclaim conquered settlements.

Make a city separately inspectable inside its province. A defender holding a city receives **1.66× defense** once, never an attacking bonus. Use this factor on defensive strength in combat rolls; for direct fire without a roll, divide damage by the defense factor without rounding simulation HP. Do not grant the benefit to open ground. Distinguish the garrison from other units if movement within a province becomes possible.

See [city management](../references/city-management.md) for all seven buildings, their effects and server checks. Map houses illustrate population, not purchased upgrades.

## Production

Queue infantry at a completed Army Base. Deduct 1 Money at acceptance, never on a retry or at completion. Use a serial queue per production site and independent queues between sites. Reserve the unit ID on acceptance and deploy after one game day. Persist deadlines and retry receipts. Resolve completion before movement at equal timestamps. A lost site cancels the previous owner's pending production without refund.

## Seas and presentation

Use large inspectable water tiles, approximately eight or nine across the Baltic including its gulfs. Water is not taxable, recruitable or traversable by infantry. Keep existing special crossings and blockades distinct from a future naval navigation graph. Sea areas are gameplay abstractions, not jurisdictional claims. Future work: ports, fleet movement, straits, naval range and control.

Graphics work runs in parallel. Keep readable terrain under political colors, clear ownership, quiet internal boundaries, population-scaled waterfront-safe cities, and live unit controls. Preserve click selection, drag selection and hold-to-pan. Check the Baltic, dense coasts, mountains, deserts and tropics at multiple scales before releasing visual changes.

## Acceptance checks

Use disposable games to check queued orders before and after restart, insufficient cash and retries, conquest with pending units, identical building levels after capture, city vs field combat, and sea selection without land orders. Check both new and existing games, confirm the served UI and inspect CI for the exact target revision.
