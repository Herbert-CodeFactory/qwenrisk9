# Building Design

This document is the focused home for building types, eligibility, construction, upgrades and building-specific effects. Shared world, population and combat rules live in the root [Game Design](../GAME_DESIGN.md). Resource accounting is in [Economy Design](ECONOMY_DESIGN.md).

## Status labels

- **[DECIDED — FUTURE]** Chosen product rule; not necessarily implemented.
- **[PROPOSED]** A documented candidate that is not confirmed as a rule.
- **[UNRESOLVED]** A value or behavior still needs a decision.
- **[IMPLEMENTED — PARTIAL]** Present in the current code, but not proof that the full design is finished or acceptance-tested.

## Current city-building system

**[IMPLEMENTED — PARTIAL]** The current code stores buildings as records with stable IDs, a city ID, a type and a positive level. The server catalog is `src/building-catalog.json`; clients do not supply building definitions. Only completed levels provide effects. The current model allows one building record per city and type.

**[IMPLEMENTED — PARTIAL]** One construction project runs at a time per city; queued projects wait in order. Separate cities can build independently. The next level is ordered explicitly. The current implementation deducts the cost when a project is accepted, retains deadlines across restarts/speed changes, cancels unfinished work on capture without a refund, and supports cancellation with a 50% refund. See `src/buildings.js`, `src/building-catalog.json` and `test/construction.test.js` for implementation details.

The following are the current catalog values in game days and Money. They are implementation facts, not a claim that final balance or every building effect has user approval.

| Building | Level | Cost | Build time | Current catalog effect / eligibility |
|---|---:|---:|---:|---|
| Army Base | I | 80 | 0.25 day | Unlocks ground-unit training; one level. |
| Recruitment Office | I / II / III | 60 / 120 / 240 | 0.25 / 0.5 / 1 day | Adds 1 / 2 / 3 to the city's per-population Manpower bonus. |
| Arms Industry | I / II / III | 100 / 200 / 400 | 0.5 / 1 / 1.5 days | Adds 10% / 25% / 50% Money output. |
| Hospital | I / II / III | 90 / 180 / 360 | 0.5 / 1 / 1.5 days | Growth bonus 10 / 20 / 30; unit recovery bonus 5 / 10 / 15 HP per day. |
| Fortifications | I / II / III | 75 / 150 / 300 | 0.25 / 0.5 / 1 day | Defense bonus 33% / 66% / 100%; applies to eligible city garrisons, not attacks or field units. |
| Air Base | I / II / III | 120 / 240 / 480 | 0.5 / 1 / 1.5 days | Adds 5% / 10% / 15% Money output and growth; aircraft operations remain future work. |
| Naval Port | I / II / III | 100 / 200 / 400 | 0.5 / 1 / 1.5 days | Coastal cities only; adds 10% / 20% / 30% Money output. Naval production remains future work. |

**[IMPLEMENTED — PARTIAL]** Current city-income and population-growth formulas are described in [Economy Design](ECONOMY_DESIGN.md). A city retains its identity, population and completed buildings through a change in province control; unfinished construction is canceled under the current implementation rules.

## Starting buildings and location rules

**[IMPLEMENTED — PARTIAL / current setup]** Current design notes say capitals start with Army Base I and Air Base I; coastal capitals start with Naval Port II. Verify the starting-state builder before treating this as a universal rule for every save or future mode.

**[UNRESOLVED]** Rural/province buildings, building destruction and repair, shared or captured project ownership, building prerequisites beyond current catalog checks, and future air/naval capabilities. Do not assign buildings to provinces that have no city unless a separate rural-building model is decided.

## Design boundary

The costs and effects above describe the current catalog. New buildings, revised balances or new gameplay effects require an explicit design decision before implementation. Do not use decorative map houses as building entities or infer an upgrade from artwork.
