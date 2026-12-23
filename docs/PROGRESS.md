# Progress
Update at the end of each stage.

| Stage | Status | Date | Verify result | Known gaps |
| --- | --- | --- | --- | --- |
| 00 | passed | 2026-12-22 | no code yet; gate checks Git and files only | Docker is missing on the build computer; its memory is 5.8 GB. The live site's cookies were not checked. |
| 01 | passed | 2026-12-23 | gate passed: 427 unit, 110 integration and 55 browser tests, build; a clean clone installs and passes `verify` | No independent review yet: it comes after 07 (owner). Lunar holidays must be entered from the official calendar. First CI run on GitHub: scans, image, types, unit and integration tests passed, the browser tests failed; they pass on Windows and in a Linux container, cause unknown. Not tested: Safari, Firefox, real phones, screen readers, a real transaction-mode pooler, `global-error.tsx`. Claiming an event takes about 170 ms with 50,000 waiting. |

## Credentials still needed
None for stages 01 to 02. Later: see the table in `START-HERE.md`.

## Behind feature flags
`/showcase` and the pseudo-language: only in development, or with `CRM_SHOWCASE=on`.
