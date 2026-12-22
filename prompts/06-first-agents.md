# Stage 06: First team and 17 industry templates

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md` and `docs/PROGRESS.md` first. Check that stage 05 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
A new business goes from sign-up to a working digital team without a CRM operator.

## From AIFekr
Use as a source: ideas from the CRM, sales and manager agents and industry templates. Rewrite the instructions for the team in SPEC. See `docs/GAP.md`.

## Build
1. Setup agent: short Persian conversation (what do you do, how do customers reach you, what do you sell, who works with you), proposes a template, shows a preview, applies after approval, imports Excel. A plain form does the same when AI is off.
2. Versioned templates for all 17 industries in SPEC section 4: labels, pipeline, fields, canned replies, knowledge questions, dashboard. Write natural, industry-specific Persian, not one text with changed names.
3. Template updates never overwrite a business's own changes.
4. Responder agent: answers from knowledge and tools, asks one clear question when needed, hands over with a summary. Starts at suggest level.
5. Recorder agent: extracts name, phone, need, budget and next step, with source message and confidence; low confidence becomes a suggestion; every change can be undone.
6. Team lead agent: understands owner commands such as «مشتری‌هایی که این هفته جواب ندادیم کی‌ها هستن؟», delegates, returns one result, collects approvals.
7. Text morning report at the owner's chosen hour with real numbers only and links to records.
8. At least 150 Persian evaluation cases across the six packs: informal writing, typos, Finglish, voice-to-text style, unknown answers, angry customer, price bargaining, medical and legal questions, attacks.
9. Smart import: the Setup agent maps unknown columns, explains the cleaning in Persian, and imports after approval. The model suggests only the mapping and rules; ordinary code transforms every row.
10. Learning from corrections, wrong-answer report, business voice, level outside working hours.
11. Clearable sample data and a start checklist.

## Acceptance
- All 17 templates apply cleanly to a new business and pass a schema and Persian-text check.
- The evaluation report exists for each configured model. Auto mode stays locked until a threshold I approve is reached; propose the threshold with reasons.
- With no real model credentials, everything works with the fake and the report says clearly that quality is not yet measured.
- End-to-end: sign up as a clinic, a lawyer and an online shop; labels, pipeline and agent behaviour differ correctly.
- A learned rule has no effect before approval, can be removed, and never appears in another business.
- Row counts before and after smart import are explained completely; no row disappears silently.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence (test name or steps).
2. Compare every new screen with `docs/DESIGN.md` using screenshots at 360 and 1440 px, light and dark, and fix what does not match.
3. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
4. Report in Persian: what works, how I can try it (address and demo login), what is missing, what I must provide.
5. Stop. Do not start the next stage.
