# FossRisk naming transition

FossRisk is the new name for the game and project previously called QwenRisk9. Use **FossRisk** for new user-facing copy, UI labels, package metadata, logs, and current project documentation.

## What remains unchanged for now

This is a phased branding change, not a repository rename. The GitHub repository and local checkout remain `qwenrisk9` / `QwenRisk9` until a later, separately coordinated rename. Keep remote URLs and repository-specific filesystem paths unchanged for now.

Do not casually rename persisted or compatibility-sensitive identifiers as part of a display-name change. Existing browser storage keys under `qwenrisk9.*`, the `window.QwenRisk9` compatibility namespace, and saved-game formats must continue to work until a deliberate migration is designed and tested. Keep the existing CI workflow/check name stable until branch-protection dependencies have been verified. Historical records may retain the former name when needed for accuracy.

## Follow-up before changing the repository name

When the repository rename is authorized, update the GitHub repository, remotes, checkout/worktree paths, scripts and CI references together. Verify GitHub redirects and access, local services, scheduled jobs, documentation links, and save paths before removing compatibility references. Do not combine that operation with a deployment or game-state migration without separate authorization.
