# Stage 01b: Design system and key screens

Read `CLAUDE.md`, `docs/GAP.md`, `docs/SPEC.md`, `docs/DESIGN.md` and `docs/PROGRESS.md` first. Check that stage 01 is complete; if its tests fail, stop and tell me. Show a short plan, then do the work.

## Goal
I can see and approve the look and feel of the product before the features are built. Every later screen uses these parts.

## Build
0. First show three clearly different directions for home, messages and the approval slip, on phone and desktop, with real Persian content. All keep AIFekr's brand and DESIGN's rules but differ in layout, density and character: A calm and spacious, B conversation first, C lively with the team in front. Recommend one and say why. With the autopilot, continue with your recommendation, keep the other two in the preview, and let me choose at the stop after this stage.
1. Add the tokens of DESIGN section 2 to `tokens.css`, light and dark, with reseller colour support and an automatic contrast check. No raw colour, size or font in a component.
2. Extend `src/components/ui/foundation`; do not make a second set. Add: approval slip, agent draft in a composer, conversation, timeline, customer header, stage list and board, variant grid, money and Jalali date inputs, filter bar, saved view, bulk action bar, file drop, search and command box, chart with conclusion.
3. App frames for phone and desktop, plus the separate frames of `/admin`, `/partner`, shop and point of sale.
4. A development-only preview area with invented data, never included in the production build, that shows these screens as working prototypes: home, messages, approvals, customer, pipeline, order with variants, one agent's page, staff and access, report, super admin home, model management, reseller panel, shop product, point of sale, sign-in, first-time setup.
5. For each prototype show the states of DESIGN section 7 with a switch.
6. All text in the message files, written by the rules of DESIGN section 6. Show home and customer in three industries: online shop, clinic, lawyer.
7. Screenshots at 360, 768 and 1440 px, light and dark, saved in `docs/screens/`, with visual regression tests.
8. Look at your own screenshots as a strict designer. Write down at least ten real weaknesses in hierarchy, spacing, wording, Persian typography and usefulness, fix them, and take new screenshots.
9. Create `/design` in the preview area as a living reference of tokens, components and words.

## Acceptance
- Five tasks are tried as a first-time shop owner, using only what is visible: connect Telegram, answer a customer, approve an agent's message, add a product with sizes, see today's sales. Record every hesitation and fix it. Write a short script so that I can repeat this with three real people.
- Speed and accessibility limits of DESIGN "Standards for 2026" are measured, not assumed.
- An automatic accessibility test finds no serious problem in any prototype; every flow works by keyboard.
- No horizontal scroll at 360 px, also with very long names, large amounts and browser text at 200%.
- Lapis is used only for work waiting for a decision. A test or lint rule guards raw colours.
- Mixed Persian and Latin text, phone numbers, codes and prices show in the right order on every prototype.
- In the prototype, answering a message, approving, adding a customer and making an order each take at most three taps from home.
- The preview area is absent from the production build.
- The interface looks complete with outside addresses blocked.

## Finish
Run `npm run verify` and `npm run e2e`. Fix every failure at its cause. Then:
1. Compare the result with each acceptance line above and mark it pass or fail, with evidence.
2. Update `docs/PROGRESS.md` and `docs/DECISIONS.md`, and commit.
3. Show me the screenshots and the local address, and report in Persian. Ask me what I want to change.
4. Apply my changes, update `docs/DESIGN.md` to match, and stop only after I say the design is approved. Do not start the next stage.
