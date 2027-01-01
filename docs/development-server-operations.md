# FossRisk continuous development server

## Invariant

The shared playable development instance is reserved on `127.0.0.1:3000`, runs the latest **verified** `dev` release at `GAME_SPEED=20`, and is supervised independently from feature worktrees and temporary test servers. Do not stop or change this service to begin development. Do not run `node server.js` directly on port 3000.

Agents use dedicated worktrees under `/workspace/FossRisk/.worktrees/`, unique state files, and alternate ports for implementation and mutation tests. The live service starts from the immutable detached release worktree selected by `/workspace/FossRisk-runtime/releases/current`; it never runs from an unfinished feature worktree. Existing retained WIP under `/workspace/FossRisk-worktrees/` remains separate and must be reviewed before any move or cleanup. The shared `verify` instance on port 3001 is separate and must not be repurposed as the live service.

## Runtime layout

- Release checkouts: `/workspace/FossRisk-runtime/releases/dev-<short-sha>`.
- Active release pointer: `/workspace/FossRisk-runtime/releases/current` (symlink to one detached, clean release checkout).
- Supervised service: `/workspace/FossRisk-runtime/services/development/run`.
- Development state: `/workspace/FossRisk-runtime/state/development-state.json`.
- Log: `/workspace/FossRisk-runtime/logs/development.log`.
- Supervisor: s6 (`/command/s6-svscan` and `/command/s6-svc`). A crashed Node process is restarted by `s6-supervise`.

The state is disposable. Do not make backups, add legacy-save migrations, or commit state files. A deployment may reset the state and start a fresh game. An ordinary process crash may reuse the current state file.

## Starting and checking the service

Use the wrappers rather than launching a second Node process. `start` and `restart` bootstrap the s6 scan supervisor if it is absent, wait for the service supervisor to become available, and then control the development service:

```bash
./start-server.sh
./scripts/dev-server-service.sh status
./scripts/dev-server-service.sh check
```

`start` is idempotent and does not restart an already-running server. If the s6 scan process is absent, the wrapper launches it detached and waits up to five seconds for supervision to come online. `check` performs read-only checks of the page, `/api/game`, `/api/map`, and the province asset. It derives speed from `economy.dayLengthMs` (`86,400,000 / dayLengthMs`), requires `dayLengthMs=4,320,000`, and checks that both API shapes represent the expected 4,698 provinces: `/api/game.provinces` is an object keyed by ID, while `/api/map` is a top-level array.

## Development and test isolation

1. Fetch and inspect `origin/dev`, then create a task branch and a dedicated worktree under `/workspace/FossRisk/.worktrees/`.
2. Do not edit the active release checkout, `/workspace/FossRisk-runtime/state/development-state.json`, or the service `run` file while its process is active.
3. Run automated tests with `bash scripts/run-isolated-tests.sh`. Start any manual candidate on a free alternate port with a unique file under `/workspace/FossRisk-runtime/state/`; never point tests at the live state.
4. Keep the canonical `/workspace/FossRisk` checkout on `dev` for integration, but do not use it for feature work or run the live service from it. The service must stay on the immutable release path; existing unrelated checkout changes remain untouched.

## Verified release deployment

Deploy only a release whose exact commit is integrated into `origin/dev`, whose required local suite and CI checks are green, and whose candidate server passes the checks below. A merge alone is not deployment approval.

1. Fetch `origin/dev` and record its SHA. Create a clean detached release worktree at that exact SHA under `releases/dev-<short-sha>`; install or copy the matching dependencies there, then run `npm run build:map-assets` in the release. Never point `current` at a dirty worktree. The generated `.gz` sidecars and `.gz.meta` provenance files are ignored build artifacts; the server falls back to runtime compression if either file is missing or their recorded source/sidecar identity does not match.
2. Start the candidate from that release on an alternate port (for example 3002), with `GAME_SPEED=20`, a unique disposable candidate-state path, and test-only movement overrides. These overrides speed up only the candidate's movement test; they do not change the 20x game clock and must never be set on the live service. For example, from the release checkout in a separate terminal:

   ```bash
   candidate_state="/workspace/FossRisk-runtime/state/candidate-$(date -u +%Y%m%dT%H%M%SZ)-$$.json"
   HOST=127.0.0.1 PORT=3002 GAME_SPEED=20 INFANTRY_SPEED_KMH=1000000 UNIT_MOVE_MS=200 \
     GAME_STATE_FILE="$candidate_state" node server.js
   ```

   Run `BASE_URL=http://127.0.0.1:3002 python3 scripts/check-development-server.py` from that release. Then run `BASE_URL=http://127.0.0.1:3002 INFANTRY_SPEED_KMH=1000000 UNIT_MOVE_MS=200 python3 scripts/smoke-development-progression.py`. The smoke test deliberately joins a temporary player and moves a unit; it reports candidate-only overrides separately from game speed. Only run it against a fresh disposable candidate state. Stop the candidate and remove only its disposable state/log after the test.
3. Record the current target of `releases/current`. Atomically replace the symlink with one pointing to the verified release, then restart the supervised service:

   ```bash
   previous=$(readlink -f /workspace/FossRisk-runtime/releases/current)
   ln -s /workspace/FossRisk-runtime/releases/dev-<short-sha> /workspace/FossRisk-runtime/releases/.current-next
   mv -Tf /workspace/FossRisk-runtime/releases/.current-next /workspace/FossRisk-runtime/releases/current
   ./scripts/dev-server-service.sh restart
   ./scripts/dev-server-service.sh check
   ```

4. Confirm the page, APIs, map asset, province counts, speed, and day length after the restart. The exact release was exercised for movement progression on its isolated candidate before switching. Keep the prior immutable release available until the new release passes.
5. If startup or any post-switch health check fails, atomically restore the prior symlink target, restart the service, and run the health check again. If the state is incompatible, delete the disposable development state while the service is down and let the restored release initialize a fresh game; do not make a backup or add a migration. Report the failed release and rollback evidence.

Do not remove the prior release or its worktree while it is the active target, needed for rollback, or used by a running process.

## Supervision boundary

The s6 scanner is launched as a detached long-lived process; it survives individual chat/agent session termination. Its `s6-supervise` child restarts the application after an unexpected Node exit. Host/container/gateway-restart survival is not verified; do not claim that boundary unless a corresponding startup hook is installed and tested.
