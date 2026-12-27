# Historical reports and release notes

This is a consolidated index of earlier reports, written when the project was called QwenRisk9. It is not an acceptance report. See [README](../README.md) for current evidence and [Roadmap](../ROADMAP.md) for next steps.

## What the earlier reports contained

- Early release notes and phase reports described prototypes, API endpoints, persistence, multiplayer, AI, combat and map work. Their descriptions and test counts conflict across reports and were not independently verified as current.
- Prior map and restoration reports attributed failures to coordinate transformations and claimed successful rendering. Those claims do **not** establish that the current map is recognizable or playable. Current investigation found distorted legacy geometry and an inspected saved state with empty neighbor lists.
- Earlier Phase 1 goals included geographic territory coverage, two human players, AI opponents, turn-based recruitment and combat, server persistence, multiplayer and automated tests. Later goals include additional units, resources, research, naval mechanics, performance and accessibility. These remain goals; do not lower or delete acceptance criteria because implementation is difficult.
- Earlier database and Docker documents described possible deployment paths. See [Persistence and deployment notes](database-support.md); switching backends, migration, containers and production readiness remain unverified.

## Security and game-loop handbacks

Three overlapping handbacks described work on static-file restrictions, player sessions, action authorization, recruitment, revision polling, API errors, resource collection and potential fog-of-war support. They also recorded outstanding AI behavior, resource production, test isolation and privacy work. Their claims conflict: one reported complete fog-of-war filtering and adversarial tests, while another said those files had been removed; test totals and cited final commits also differed. Claims of complete security or production readiness in those reports are historical assertions, not current verification. Use [the current development handoff](DEVELOPMENT_HANDOFF.md) and [mutation-route inventory](API_MUTATION_INVENTORY.md) for present investigation.

The original reports remain available in Git at commit `d18026a`:

```bash
git show d18026a:docs/HANDBACK.md
git show d18026a:docs/HANDBACK_COMPLETE.md
git show d18026a:docs/PROGRESS_UPDATE_SECURITY.md
```

## Original documents

To reduce duplication, the following historical Markdown files were consolidated here: `IMPLEMENTATION_STATUS.md`, `RESTORATION-SUMMARY.md`, `STATUS-REPORT.md`, and in `docs/`: `CHANGELOG.md`, `GEOPHYSICAL_IMPROVEMENTS.md`, `GITHUB_STATUS.md`, `IMPROVEMENTS_SUMMARY.md`, `PHASE1_ACCEPTANCE_REPORT.md`, `PHASE_1_COMPLETE.md`, `PHASE_1_COMPLETION.md`, `PHASE_1_REPORT.md`, `PHASE_2_STATUS.md`, `RELEASE_NOTES.md`, and `docker-support.md`.

Their tracked versions before consolidation can be inspected with `git show 919c474:<path>` where present. They contain inconsistent or outdated claims and, in some cases, unsafe state-reset instructions; do not follow those instructions. A separate backup of the Markdown working files made immediately before consolidation is available outside the repository at `/workspace/QwenRisk9-docs-before-consolidation.zip`.
