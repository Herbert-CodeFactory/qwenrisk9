# World design and implementation decisions

This brief records decisions, not a release manifest. Check `dev` for implementation status. It supplements the [military plan](semi-real-time-military-plan.md) and [roadmap](../ROADMAP.md).

The former `dev2` branch is integrated into `dev`. Its expanded province map and city growth/building rules are not compatible with the existing port-3000 game as-is: a disposable copy failed startup validation. Preserve the active game and the separate former preview save until a safe state transition is chosen and tested. The code merge does not imply live deployment.

## Working agreement

- Retire `development` after integrating it into `main`. Work on `dev` thereafter, using isolated task worktrees based on it for parallel changes. Integrate and verify on `dev`. Mew must explicitly approve any merge into `main`; approval for documentation alone is not approval for gameplay or graphics.
- After each implementation restart the local game from `dev` on localhost:3000. Identify the listener, keep existing runtime settings and save file, back up before changing state formats, check game identity and compare the served client to `dev`. Run mutating tests only on other ports with disposable saves.
- Deliver via Git. No delivery archives, duplicate checkouts or versioned runtime copies at workspace root. Use scratch for transient output and remove integrated task worktrees. Protect saves, private data, uncommitted edits and design references.

## World model

Land provinces are territories, not cities. Each playable country has one capital (population 5) and eight regional cities (3 or 4). [Rural subdivisions](map-direction.md) do not create cities. Capture changes control, not population or buildings. Joining later does not reclaim conquered settlements.

Make a city separately inspectable inside its province. A defender holding a city receives **1.66× defense** once, never an attacking bonus. Use this factor on defensive strength in combat rolls; for direct fire without a roll, divide damage by the defense factor without rounding simulation HP. Do not grant the benefit to open ground. Distinguish the garrison from other units if movement within a province becomes possible.

See [city management](city-management.md) for all seven buildings, their effects and server checks. Map houses illustrate population, not purchased upgrades.

## Production

Queue infantry at a completed Army Base. Deduct 1 Money at acceptance, never on a retry or at completion. Use a serial queue per production site and independent queues between sites. Reserve the unit ID on acceptance and deploy after one game day. Persist deadlines and retry receipts. Resolve completion before movement at equal timestamps. A lost site cancels the previous owner's pending production without refund.

## Seas and presentation

Use large inspectable water tiles, approximately eight or nine across the Baltic including its gulfs. Water is not taxable, recruitable or traversable by infantry. Keep existing special crossings and blockades distinct from a future naval navigation graph. Sea areas are gameplay abstractions, not jurisdictional claims. Future work: ports, fleet movement, straits, naval range and control.

Graphics work runs in parallel. Keep readable terrain under political colors, clear ownership, quiet internal boundaries, population-scaled waterfront-safe cities, and live unit controls. Preserve click selection, drag selection and hold-to-pan. Check the Baltic, dense coasts, mountains, deserts and tropics at multiple scales before releasing visual changes.

## Acceptance checks

Use disposable games to check queued orders before and after restart, insufficient cash and retries, conquest with pending units, identical building levels after capture, city vs field combat, and sea selection without land orders. Check both new and existing games, confirm the served UI and inspect CI for the exact target revision.
