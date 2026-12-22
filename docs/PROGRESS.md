# Progress
Update at the end of each stage.

| Stage | Status | Date | Verify result | Known gaps |
| --- | --- | --- | --- | --- |
| 00 | passed | 2026-12-22 | no code yet; gate checks Git and files only | Docker is missing on the build computer; its memory is 5.8 GB. The live site's cookies were not checked. |

## Needed before stage 01
- WSL 2 with Ubuntu, then Docker Engine with Compose inside it, with a memory limit (see DECISIONS).

## Credentials still needed
None for stage 01. Later: see the table in `START-HERE.md`.

## Behind feature flags
Nothing yet.
