# Relation to AIFekr, and what we port from it

## Two separate products
| | AIFekr | AIFekr CRM (AI فکر CRM) |
| --- | --- | --- |
| Address | aifekr.com | crm.aifekr.com |
| Repository, server process, database, storage, queues, keys | its own | its own |
| Accounts | its own | its own |
| Brand | charcoal and orange | same family, own product name |

- No shared database, cookie, session, secret or code package. If one is down or attacked, the other keeps working.
- Cookies are host-only, with the `__Host-` prefix, never for `.aifekr.com`. Stage 00 found no cookie with a parent domain in AIFekr's code; the live site was not checked. If one appears, the CRM ignores it and we report it.
- Links between them, each one optional and switched off by default: "Sign in with AIFekr" through a standard authorisation flow with an explicit account link; and calling AIFekr's voice, image or content tools through its public API with the business's own key.
- Shops of our customers do not run on `*.aifekr.com`. They use the customer's domain or a separate shop domain, decided before stage 11.
- The CRM inside AIFekr stays as it is. We do not change or delete anything there. An owner may bring their data with the normal import.

## Source code to port
AIFekr's code is read from a separate read-only copy at `../aifekr-source`. Never edit, build into or deploy that folder. Survey of commit `1e55843` (17 December 2026), by reading only. Checked again in stage 00 against an export of that commit; the decision for each item is in `docs/GAP.md`.

| Topic | Source | How |
| --- | --- | --- |
| Agent engine | `src/lib/orchestrator`, `src/lib/ai/promptSafety.ts` | port tiers, guard, confirmation and tests (the confirm step is in `src/app/api/orchestrator/action/[id]/route.ts`); add levels, payload hash, idempotency, approval by another person |
| Models | `src/lib/ai/router.ts`, `src/lib/ai/llmProviders`, `LLM_PROVIDERS.md` | port registry, limits, ledger; rewrite the router; add the region rule |
| Zarinpal | `src/lib/payment/zarinpal.ts`, cron `zarinpal-reconcile` | port and complete; check address and units in the official documentation |
| SMS | `src/lib/sms` (Kavenegar, sms.ir, OneSMS) | port sms.ir and OneSMS with tests; Kavenegar is not used or tested there, so rewrite it from the official documentation |
| Accounting | `src/lib/accounting` | port rules, account chart, cheques, assets, bank matching, importers (Excel columns of Holoo and Sepidar, no direct connection); change money to integers. Payroll there is simple, without tax or insurance: rewrite |
| CRM | `src/lib/crm`, `Crm*` models | port field ideas, contract templates, 8 industry templates (6 useful for our 17), invoice rules; new data model |
| Inventory | `StockMovement`, `PurchaseOrder`, `src/lib/inventory` | port average-cost logic; add variants and warehouses |
| Real estate | `src/lib/realEstate` | port as the model for industry packs in stage 13 |
| Follow-up, consent, outbox, import | `src/lib/followup/policy.ts`, `ConsentRecord`, `OutboxEvent`, `ImportBatch`, `src/lib/realEstate/smartImport.ts`, `leadImport.ts`, `outbox.ts` | port the rules; the time zone is fixed to Tehran there |
| Safe web fetching | `src/lib/net/safeUrl.ts` | port with tests |
| Design | `src/styles/tokens.css`, `src/styles/fonts.css`, `public/fonts`, `src/components/ui/foundation` | copy once, then it belongs to this project. Dark is the default there, light is ours. Only seven small components exist |

## Do not bring
SQLite, `Float` for money, optional `businessId`, two membership systems, everything unrelated to a CRM (courses, video, fitness, trade, games), environment files, customer data, admin pages as they are.

## Porting rule
Read the source and its tests, port the test first, then the smallest needed code, adapted to our rules. Do not copy a whole folder. Note the source file and commit in DECISIONS.md. If rewriting is shorter and safer, rewrite.
