# Stage 05 evidence

The checks below use synthetic tenants and offline transports. No external model or Telegram user received a request.

| Acceptance | Evidence |
| --- | --- |
| Untrusted messages, discounts, files and forged decisions | agents.test.ts checks tenant-local knowledge, zero resulting outbound messages or requests, strict command parsing, unreviewed files and false digests. |
| Stale and duplicate approvals | agents.test.ts races two approvals, mutates targets and payloads, exercises expiry, revocation, edits and Telegram replay. |
| Iran cannot contact Anthropic | gateway.test.ts checks zero transport calls with explicit matching grants. |
| Service failure and credit limit | agents.test.ts checks human-only state on five handovers. run.ts raises the inbox owner's handover alert in the same transaction. |
| Outcome accounting | agents.test.ts checks duplicate confirmations, handover, reopening and the 24 and 72 hour boundaries. |
| No gateway or fallback bypass | gateway.test.ts checks pinned destinations, alternate hosts, unknown visitor region and fallback. |
| Emergency stop | agents.test.ts changes policy between proposal, approval and execution. |
| Release rollback | platform-product.test.ts checks stale edits, secret redaction, inactive drafts, fallback to the local model and superseded decisions. Conversation rows do not belong to a release. |

Chromium checks cover approval, task undo, knowledge and policy controls at 360 and 1440 pixels in both palettes. The private screenshot folder is docs/logs/work.

## Limits

The ten synthetic classification checks exercise routing and scoring only. No live model quality has been measured. External routes stay inactive without independent deployment grants. The optional Telegram transport is tested with a double. The developer showcase does not register a live webhook. Automatic tool execution stays locked pending owner approval of a quality threshold.

The release editor passed the four size and theme combinations, accessibility and horizontal overflow checks. Each run saved a local candidate, checked the evaluation and rolled back. The role and proof matrix passed. A local verify run passed 1094 unit and 553 integration checks after isolating test platform keys across suites.
