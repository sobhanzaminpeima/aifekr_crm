# Stage 02, step 2: for the three builders

The database, the shared functions and the empty places are ready. Migration `20261223200000_plans_staff_security` is the only one of parts B and C. Need another column or right? Ask the conductor. Do not edit files of others, `schema.prisma`, `package.json`, `src/messages/*/{index,ui,signin}.ts`, `src/app/app/{menu,layout,person-menu}.tsx`, `src/lib/{db,access,crypto,sms}`.

## Who owns what
| | Code | Pages | Texts, menu |
| --- | --- | --- | --- |
| **a** | `src/lib/business/`, `src/lib/plans/` | `src/app/app/settings/{business,branches,modules,plan}/`, `src/app/signin/{new-business,business}/` | `business.ts`, `settings/menu.tsx` |
| **b** | `src/lib/staff/` | `src/app/app/{staff,roles}/`, `src/app/invite/` | `staff.ts`, `staff/menu.tsx` |
| **c** | `src/lib/{security,alerts,accounts}/` | `src/app/app/account/`, `src/app/signin/{password,passkey,recover}/` | `security.ts`, `account/menu.tsx` |

- `src/app/signin/{page,phone-form,actions}.tsx` and `src/app/signin/code/` go to **c** (links to the other ways, second factor, new device). `src/app/signin/business/` goes to **a**: a link to `new-business`, and one to `/invite` when `db.invitationsOf()` is not empty.
- `src/worker/` goes to **c** (due changes of a number).
- A menu entry comes in the same commit as its page. `menuOf()` hides what the person may not see (`action`) and what is off (`module`); the page and the service still ask `authorize()`, and `modulesOn()` for a module.

## Tables
| Table | Written by |
| --- | --- |
| `Plan`, `PlanPrice` (append-only), `PlanLimit`, `PlanModule` | only `crm_platform`; seeded with SPEC section 7 |
| `Subscription`, `SubscriptionLimit` | only the platform (stage step 4); the application reads |
| `ModuleSwitch`, `Business.name/industry`, `Branch` | **a** |
| `Invitation`, `InvitationBranch`, `Membership` (update only), `MembershipBranch`, `CustomRole` | **b** |
| `UserPassword`, `Authenticator`, `RecoveryCode`, `Passkey`, `UserDevice`, `Alert.readAt`, `PhoneChange`, `SecurityStep`, `Session.name/deviceId`, `User.name` | **c** |

Inside `withTenant()` nothing of a person is visible. Tables of a person: `withAccounts(async (scope) => { const own = await scope.actAs(userId); ... })`, one person for each transaction. Write `where: { userId }` as well.

## Functions
| Function | Use |
| --- | --- |
| `createBusiness(db, ...)` | the only way to make a business; writes the audit |
| `currentPlan`, `limitOf`, `requireRoomForMembers` (`src/lib/plans`) | the only readers of plans and limits. After adding or reactivating a member: `requireRoomForMembers` in the same transaction |
| `moduleStates`, `modulesOn`; `member.modules` of `requireMember()` | in the plan and switched on |
| `db.invitationsOf(userId)`, `acceptInvitation(db, ...)` | an invitation is bound to the phone number, there is no link with a secret |
| `keepingOwner(change)` | around every change of role or status; gives `staff.last_owner` |
| `TRANSFER_KINDS`, `countRecords`, `giveRecords` | records of a member who leaves |
| `accounts().signOutOf(businessId, userId, actor)` | after a deactivation: sessions in this business only |
| `raiseAlert(scope, userId, kind, data)` | the only way to add an alert, in the transaction of the change |
| `requireProof(person)`, `checkProof(scope, proof)`, `markProved(tx, person, means)` | proof again, see below |
| `accounts().ask({ use })`, `takeCode(scope, input, use)` | SMS code for `prove_again` or `new_phone` |
| `startSession(tx, { userId, oldToken, provedWith })` | after every way of signing in |
| `scope.userWithPhone`, `scope.userWithPasskey` | who it could be. Same answer and same time for "nobody" |
| `scope.applyPhoneChange(id)`, `db.duePhoneChanges(limit)` | after the waiting time, by the worker |
| `personSecrets().encrypt(scope, { purpose, rowId }, text)` | make the id with `db.newId()`, encrypt, then save the row with that id |

## Proof again
`requireProof((await requireMember()).person)` in the server action gives a `Proof`; the service takes it as a parameter and calls `checkProof`. It is good for 10 minutes. On `proof.needed` lead to `/app/account/prove?next=...` (page by **c**, use `withNext`). Check the proof on the server, never only in the page.
- **a**: change of the plan request, closing a branch. **b**: change of a role, new or changed custom role, deactivation, transfer of ownership, invitation of an owner or manager.
- **c**: password, passkeys, authenticator, recovery codes, change of the number, sign out everywhere.

## Audit and alerts
- Every write: `writeAudit(scope, ...)` inside a business, `writePlatformAudit({ tx, actor }, ...)` for a person. Numbers only with `maskPhone`, never a hash, secret, code or token.
- **b** raises `role_changed`, `access_closed`, `ownership_received`. **c** raises the others. A new kind goes into `src/lib/alerts` and `security.alerts`; ask **c**.
- **c**: the waiting time of a number is at least 24 hours in the database; choose 72 for a recovery. During it, show the change to the person, let any session cancel it, and end all sessions when it is done. An authenticator code counts only when its step is later: `updateMany({ where: { id, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }] } })` and look at `count`. The same with `usedAt: null` for a recovery code and `endedAt` for a `SecurityStep`.
- **c**: before deleting a `UserDevice`, set `deviceId` of its sessions to null.

## Tests
- One file at a time: `npx vitest run --project integration tests/integration/<file>`. All integration tests share one database, so never run two at the same time as another builder.
- Helpers: `tests/support/{database,members,sign-in}.ts`; examples in `membership.test.ts` and `person.test.ts`. `startAt()` takes a free range of numbers: **a** 200, **b** 300, **c** 720.
- Each action: allowed role, refused role, other business, other branch, two requests at once where a rule counts.
- The seed gives both demo businesses the professional plan; a new business gets the free one (1 user).
