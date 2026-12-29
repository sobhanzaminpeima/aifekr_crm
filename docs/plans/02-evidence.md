# Stage 02 acceptance evidence

Run the stage gate from a fresh local seed. Repeated browser runs on one seed can exhaust the demo phone quota. The gateway, confirmation and clock limits apply in tests.

| Acceptance | Evidence |
| --- | --- |
| Roles and direct calls | `tests/unit/access.test.ts` checks the rows and columns of the matrix. `tests/e2e/admin-attacks.spec.ts` checks every platform role against pages and server actions discovered from the build, including calls without a fresh proof. |
| Support grant | `tests/integration/support.test.ts` exercises row policies on test-only content and checks admission, expiry and revocation. `tests/e2e/support-access.spec.ts` follows the request, grant, visible visit, end and audit. `admin-attacks.spec.ts` checks the manager cannot decide on a grant. |
| Immediate revocation and last owner | `tests/integration/access.test.ts` covers inactive memberships, accounts and businesses. `tests/integration/staff.test.ts` covers concurrent owner changes. |
| Seller isolation | `tests/integration/access.test.ts` checks scoped lists and changed ids. Repeat with real contact and deal tables in 03. |
| Account protection | `tests/integration/sign-in.test.ts`, `sign-in-flow.test.ts`, `attacks-02b.test.ts` and `security-ends.test.ts` cover attempt limits, discovery, one-time use, session theft, additional proof and revocation. |
| Stoppable mass action | `tests/integration/platform-mass.test.ts` checks the exact count and sample, stopping between batches, simultaneous workers and resumption after failure. |

Local demo: run `npm run db:seed` and `npm run dev`. Use the number for Sam Rivera from `tools/db-seed.ts` at `/signin`, with the local log adapter only. For the platform use `npm run first-owner` on the local installation. No shared platform password is seeded.

On macOS, four local Chromium passes captured 51 routes at 360 and 1440 px in light and dark themes after the main heading appeared. All returned 200 with the requested path, theme and no horizontal overflow. Contact sheets show long forms and lists on mobile. Code entry, setup and recovery steps that need a pending action are covered separately by the flow tests, outside this set of pictures. Pictures stay in ignored local logs.
