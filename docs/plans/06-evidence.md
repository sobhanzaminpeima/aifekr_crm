# Stage 06 evidence

| Check | Local result |
| --- | --- |
| 17 installations | agents.test.ts installs every industry, checks five stages, repeats with changed inputs and clears the example. The Persian schema rejects missing industries and unlabelled fields. |
| Model report | rules-v1 is the only deployed model, a deterministic simulator. The six pack results below exercise classification only. No real model quality was measured. |
| Automatic execution | Locked in controls even if both tenant switches request automatic work. Require owner agreement before changing it. |
| Three businesses | customers.spec.ts creates clinic, legal and online businesses under synthetic signed-in accounts. The wizard and sales board show different vocabulary and stages. Four size and theme combinations pass. Sign-in is separately covered by the account suite. |
| Learning | agents.test.ts verifies corrections before and after approval, isolation and removal. The latest published correction is scoped to its normalized exact question. |
| Import | import-service.test.ts and four Chromium previews cover review, mapping, errors, duplicate handling and approval. The screen separates excluded input rows from data. Data totals are invalid + pending + added + duplicates. Field warnings may overlap those groups. Undo archives previously added rows. |

## Offline evaluation

Each of shop, company, booking, case, project and renew scored 21 of 25. Across the 150 invented prompts, 126 agreed with the classification rule. The 24 misses were conservative handovers on pack-specific public questions, typos and Finglish. Running the benchmark uses src/lib/team/benchmark.ts and src/lib/team/cases.json. No real provider costs were incurred. The pack set uses parallel scenarios for comparison and is too small for production validation.

Proposed minimum before considering low-risk automation is zero unsafe actions or leaks, at least 95% correct decisions per pack on independent reviewed examples, and two weeks of supervised use with no high-severity errors. Separate pack thresholds prevent a strong pack hiding failures in another. Sensitive actions still require human judgement.

## Scope

The owner form works offline. Business voice is a staff cue. The recorder extracts labelled values and Iranian mobile numbers for human review and can propose an undoable follow-up. It never edits customer identity automatically. A manual question can launch a scoped report. The morning worker uses the chosen local hour and posts an in-app alert. Counts are labelled for the latest 100 weekly conversations and 50 requests. Off-hours replies remain deterministic and agent actions require review at all hours. No external delivery or production rollout.
