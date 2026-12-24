# Stage 02, step 4: for the three builders of /admin

The database, the guard, the frame and the empty places are ready. Migration `20261224002155_platform_admin` is the only one of `/admin`. Need another column or right? Ask the conductor. Do not edit files of others, `schema.prisma`, `package.json`, `src/proxy.ts`, `src/lib/{db,audit,http}`, `src/lib/platform/*.ts` (the files directly there), `src/app/admin/run.ts`, `src/app/admin/(work)/{layout,page,sign-out,actions}.tsx`, `src/app/app/{menu,layout}.tsx`, `src/messages/*/{index,ui,platform}.ts`, `tests/support/platform*.ts`.

## Who owns what
| | Code | Pages | Texts, menu |
| --- | --- | --- | --- |
| **d** | `src/lib/platform/people/`, `src/lib/security/passkeys.ts` | `src/app/admin/signin/`, `src/app/admin/(work)/{prove,staff,me,approvals}/` | `platform-people.ts`, `menu/people.tsx` |
| **e** | `src/lib/platform/{business,product}/`, `src/lib/plans/`, `src/lib/announcements/`, `src/lib/flags/` | `src/app/admin/(work)/{businesses,accounts,plans,flags,announcements,settings,health,mass}/` | `platform-business.ts`, `menu/business.tsx`, `src/app/app/banner/announcements.tsx` |
| **f** | `src/lib/platform/{support,security}/`, `src/lib/support/`, `src/lib/audit/search.ts` | `src/app/admin/(work)/{support,security,audit}/`, `src/app/app/{support-access,audit}/` | `platform-support.ts`, `support.ts`, `menu/support.tsx`, `support-access/menu.tsx`, `banner/support.tsx` |

- A menu entry comes in the same commit as its page. A new action goes into `src/lib/platform/actions.ts` and `tests/support/platform-table.ts`: ask the conductor.
- `src/worker/` goes to **e** (mass actions). The texts of an alert to a customer are in `security.alerts`, those to our people in `platform.alerts`; both are complete.

## Tables
| Table | Written by |
| --- | --- |
| `PlatformStaff`, `PlatformAuthenticator`, `PlatformRecoveryCode`, `PlatformPasskey`, `PlatformDevice`, `PlatformStep`, `PlatformSession`, `PlatformAlert.readAt` | **d** |
| `PlatformApproval` | only `approvals.ts`; **d** has the page, **d** and **e** use it |
| `Business.status`, `Subscription`, `SubscriptionLimit`, `ModuleSwitch`, `BusinessNote`, `Plan*`, `FeatureFlag`, `FeatureFlagChoice`, `Announcement`, `AnnouncementRead`, `PlatformSetting`, `MassAction`, `MassActionItem` | **e** |
| `SupportAccess`: open, refuse, end by `crm_app` in `withTenant()`; ask, take, end by the functions below. `SupportLog`: only `withSupport()` | **f** |

## Functions
| Function | Use |
| --- | --- |
| `requirePlatform(action)` | first line of every page; not signed in: 404, wrong role: `/admin/no-access` |
| `requireOpenDoor()` | first line of every page and server action that needs no session (sign-in). An action can be sent to any address, so the proxy alone is not enough |
| `change(here, (scope, proof) => ..., problems)`, `read(staff, ...)` in `src/app/admin/run.ts` | server actions and pages: one transaction, proof redirect, texts |
| `authorizePlatform(scope, action, proof)` | first line of every service; reads the role again |
| `askApproval`, `decideApproval`, `withdrawApproval`, `useApproval(scope, wanted)` | second person. In the service of a `second` action after `authorizePlatform()`, with exactly the same `wanted`; keep the returned id in the audit |
| `scope.forBusiness(id)` | from here the transaction may change this one business. Without it a change touches 0 rows, silently: look at `count` |
| `scope.businesses`, `owners`, `account`, `setAccountStatus`, `createBusiness`, `alertOwners` | the only ways to customers. Around `setAccountStatus` and opening a business: `keepingOwner()` |
| `scope.requestSupport`, `takeSupport`, `endSupport` | write the audit of the business themselves. `endSupport` does not check whose it is: the service does (`support.end_other`) |
| `platformDatabase().withSupport({ staffId, sessionId, accessId, what }, fn)` | the only look into a business; `null`: not allowed. Every page load is one line in the log of the owner |
| `startStaffSession`, `endStaffSessions`, `liveStaffSessions`, `markStaffProved` | `session.ts`. After a change of role, password or factor end the other sessions |
| `keepingPlatformOwner(change)` | around role and status of our people: `platform_staff.last_owner` |
| `countPlatform(scope, counts)` | limits of the sign-in; keys from `createKeyedHash` |
| `personSecrets().encrypt(scope, staffSecretPlace(rowId), secret)` | authenticator of our people; id from `platformDatabase().newId()` |
| `alertStaff(scope, ids, kind, data)`, `staffIdsOf(scope, { roles, except })` | alerts to our people |
| `writePlatformAudit(scope, ...)`; `writeBusinessAudit(scope, own, businessId, ...)` | every write into the first; what touches a business into both |
| `TypedConfirmDialog`, `isTypedRight()` | closing a business and mass actions. The server compares again |

## Values and rules
- A session lives 8 hours, 30 minutes without a request, a proof 5 minutes, a yes 24 hours, support access 1 to 72 hours.
- Ways in: login, password and authenticator (or a recovery code), or a passkey with user verification. Never SMS, never a password alone: the database refuses the session. The answer and its time are the same for an unknown login.
- The emergency account has no password: only a recovery code opens it, `emergency_used` goes to all owners, and it does not decide approvals. **d** makes it with `staff.emergency` and shows its codes once.
- A new colleague gets a one-time link (`PlatformStep` with `setup`, only the hash is saved). `PlatformStaff` is no `User`: never look one up by the number of the other.
- `staff.make_owner` and `business.close` are the two actions with a second person. When there is nobody else, one is enough.
- **e**: `prices` are append-only: a new price is a new row with `validFrom`. An unknown flag is off. Settings are read by the application: never a secret. A mass action saves its items first, runs in batches of one transaction for each business, asks between two whether it was stopped, and is confirmed by typing the number of the affected. It may be run again without doing an item twice (`status = 'waiting'`).
- **f**: only an owner opens (`support_access.grant` with a proof). The database sets the end. The banner shows who, until when, and a button to end it.

## Tenant tables of later stages
One line in the migration opens a table for support access: `SELECT allow_support('"Contact"');`. Then `SUPPORT` in `tests/support/isolation-registry.ts` says `open`, otherwise the reason why not. The isolation test fails without one of them. For the scope `write` the migration also gives `INSERT` and `UPDATE` to `crm_platform`.

## Tests
- One file at a time: `npx vitest run --project integration tests/integration/<file>`, never two builders at once.
- Helpers: `tests/support/platform.ts` (`emptyPlatform`, `newStaff`, `newStaffSession`); examples in `platform.test.ts` and `support.test.ts`. `startAt()`: **d** 100, **e** 220, **f** 340, fifty numbers each.
- Each action: allowed role, refused role, without proof, without the second person, other business, two at once where a rule counts.

## Traps
- `/admin` needs `CRM_ADMIN`, `CRM_ADMIN_DATABASE_URL` and `CRM_ADMIN_ADDRESSES` in `.env`, otherwise every page is a 404. First person: `npm run first-owner`.
- The cookie of `/admin` has the path `/admin` and is `Strict`: an API route outside of it never sees it, and a link from an e-mail opens a 404 until the page is loaded again.
- No `loading.tsx` above `(work)/layout.tsx`: the answer would begin with 200 before the guard says 404.
- `crm_platform` cannot read `AuditLog`, `User`, `Membership`. A Prisma `create` reads the row back: for `AuditLog` only `createMany`.
- Inside a transaction never open a second one. An error of the database ends the transaction: catch it outside.
