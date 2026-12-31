# Development instructions

## Concurrent work and Git

Multiple agents may work on FossRisk at the same time. Each agent is responsible for implementing, testing, integrating and merging its own work.

1. Inspect the repository status, existing changes, active worktrees and the target integration branch before starting. Preserve other agents' changes and do not discard or overwrite their work.
2. Before modifying files, create a dedicated task-specific branch and a separate Git worktree. Do not develop directly on `main` or in another agent's working directory. Use an up-to-date integration base appropriate to the task, without silently publishing unrelated commits.
3. Develop, test locally, review the changes and make small, coherent commits with descriptive messages. Push the task branch using the established repository workflow. Never include secrets or live game saves in commits.
4. Regularly synchronize the task branch with the latest changes from its target integration branch. Inspect conflicts and resolve them by preserving the intended functionality of both sides; do not blindly choose one side.
5. Before integration, review the entire task diff and verify compatibility with changes from other agents. Run relevant tests against the integrated result, not only the isolated branch. Use disposable state and separate ports for tests that mutate a game.
6. Coordinate integration through the repository's existing branching, pull-request and merge conventions. Do not force-push shared branches, bypass protections, rewrite shared history or overwrite existing work. Merge the completed work into the appropriate target branch and push it; verify that the remote contains the integrated changes. If another agent merges first, synchronize, resolve conflicts, retest and retry.
7. Inspect applicable CI results for the exact integrated commit. Report missing, skipped, pending or inaccessible checks accurately; never call them passed without evidence. Follow the established recovery workflow for introduced failures.
8. Preserve the running application, services and saved games throughout development. A merge does not authorize deployment, restart or state migration.
9. Handle routine Git operations and conflicts autonomously. Ask for assistance only when resolution requires a genuine architectural, gameplay, security or data-integrity decision, or when an external access/protection blocker prevents completion.

## Shared development server

- Keep `127.0.0.1:3000` reserved for the continuously available, playable development instance at `GAME_SPEED=20`. It must run from the immutable, clean release checkout selected by `/workspace/FossRisk-runtime/releases/current`, never from an unfinished worktree.
- Do not stop or change the shared service to begin development. Use dedicated worktrees and alternate ports with unique disposable state for implementation and mutation tests. Use `./start-server.sh` and `./scripts/dev-server-service.sh status|check`; do not launch an unmanaged Node process on port 3000.
- Deploy only an exact commit already integrated into `origin/dev`, after local tests, required exact-head CI and an isolated 20x candidate/progression smoke test pass. Switch the release pointer atomically, restart through the wrapper, then verify frontend, game/map APIs, province asset, speed and simulation progression. Roll back to the prior release if any post-switch check fails.
- Development state is disposable: reset it when needed without backups or legacy-save migration. Do not claim survival across gateway/host restart unless a corresponding boot hook has been installed and tested. See `docs/development-server-operations.md` for the runbook.

**Definition of done:** A task is complete only after its changes have been successfully merged, pushed and verified against the integrated codebase, and all required approvals have been obtained. Implementation, passing branch tests, commits or an open pull request alone do not satisfy this definition.
