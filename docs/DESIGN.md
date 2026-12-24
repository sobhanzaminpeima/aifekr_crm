# Design and UX

## 1. Idea
The product is a team's desk, not a control panel. The owner opens it to answer one question: "what did my team do, and what needs me?" Details are one step away, never in the way.

AIFekr CRM belongs to the AIFekr family (charcoal and orange) but is its own product: own name mark, own navigation, lighter and simpler. Nothing from AIFekr's menus or tools appears here.
- **Orange**: actions and the current place, from the existing tokens.
- **Lapis (لاجورد)**: ONLY "waiting for your decision". Never use it for decoration, links or information. When the owner sees lapis, there is something to decide.

Signature element: the **approval slip** (section 5). Spend the visual care there; keep the rest quiet.

### The person we design for
A shop or clinic owner who has never used a CRM, works from a phone, is interrupted all the time and is afraid of breaking something. If this person needs training, the screen has failed. Experts get speed through search, shortcuts and saved views, not through a harder first screen.

- **Simple first.** Every business starts in simple view: five places, plain words, one main action per screen. More options appear behind «گزینه‌های بیشتر» or when the business starts to use them. Full view is a setting per person.
- **Talk instead of search.** One line at the top of home: «چه کاری انجام بدهم؟» accepts text now and voice later. It answers, opens the right page or prepares an approval slip.
- **Start in ten minutes.** Sign up, answer four questions, see your own business name, words and sample data, connect one channel or bring one file, approve the first piece of work. Everything else can wait.
- **Nothing scary.** Undo wherever it is possible, a clear sentence before anything that cannot be undone, no red unless something is truly wrong.
- **Help where it is needed.** A short example inside empty pages and «این یعنی چه؟» beside business terms. No long tours.

### Feeling
Modern, warm and lively, easy on the eyes for eight hours. Light theme is the default for the CRM; dark is one tap away. Life comes from good type, generous space, real content, small smooth movements and the team itself:
- Each agent has its own seal: a simple geometric mark in its own colour, the same in the list, on slips and in reports. Six soft colour families, always with the name. This is where colour variety lives; buttons, text and tables stay calm.
- Orange is used with restraint: one filled main button per area.
- Real moments get a little joy: the first order, a target reached. Short, silent, once.
- Data screens are attractive through order and alignment, not through decoration.

## 2. Tokens
Copy `tokens.css`, the fonts and the foundation components from AIFekr once (see PORTING). From then on `src/styles/tokens.css` in this project is the only source. Add these tokens:
| New token | Light | Dark |
| --- | --- | --- |
| waiting | #1D4F91 | #8DB4EA |
| on-waiting | #FFFFFF | #0F151C |
| waiting-soft | #E4ECF7 | #1E2E44 |

- Resellers may replace the action colour and the logo; the system derives the soft and dark versions and refuses a colour with poor contrast. `waiting`, `success` and `danger` never change.
- Font: Vazirmatn, served locally. Weights 400, 500, 700. Sizes from the existing scale. Body 14 on desktop, 16 on phones. Line height 1.8 for reading text, 1.4 for headings, 1.5 in tables. No letter-spacing on Persian text, no fake italics, no all-caps labels.
- Numbers: Persian digits, with their natural width in sentences and headings and with equal widths in tables, grids and columns. Codes, phones, emails and tracking numbers are isolated left-to-right and stay in one piece.
- Space: steps of 4. Radius from the existing tokens; not everything is a rounded card. Lines and spacing separate content before boxes do. Shadow only for things that float.
- Motion: 120 to 200 ms, only to show where something went (an approved slip leaves the list). Respect reduced motion.
- Icons: one outline set. Mirror direction icons in RTL; do not mirror clocks, media or logos. An icon alone needs a tooltip and an accessible name.
- Charts: few, with direct labels and a one-line conclusion. Time runs from right to left in Persian. Never colour alone.

## 3. Navigation
- Phone: bottom bar with five items: امروز، پیام‌ها، تأییدها، مشتری‌ها، بیشتر. Lapis count on تأییدها.
- Desktop: right side menu, grouped: کار روزانه، فروش، مالی، تیم، تنظیمات. Only modules that are on and permitted. Collapsible.
- Search and command box everywhere (Ctrl or Cmd + K): customers, orders, pages, and a command to the Team lead.
- The current business and branch are always visible. `/admin` and `/partner` have a clearly different top bar, so nobody mistakes where they are.

## 4. Main screens
**امروز (home):** a greeting with the date, a three-sentence morning report with linked numbers, then slips waiting for approval, then today's tasks, then what each agent did. No wall of number boxes.
```
phone                         desktop (right to left)
[ report, 3 lines      ]      [ menu ][ report            ][ team activity ]
[ slip ][ slip ] more →       [      ][ slips             ][ today's tasks ]
[ tasks                ]      [      ][ sales vs target   ][               ]
[ team activity        ]
```
**پیام‌ها:** desktop three columns: list, conversation, customer. Phone: one at a time, customer opens as a drawer. An agent draft appears inside the composer: send, edit, discard. Always clear whether a person or an agent is answering, with one button «خودم جواب می‌دهم».
**مشتری:** name and next step at the top, then one timeline. Custom fields in a side panel. The main action depends on the situation.
**قیف فروش:** Kanban on desktop; on phones a list with stage tabs and "move to", not a tiny board. Overdue cards rise by themselves.
**سفارش و محصول:** variants as a colour × size grid that can be edited like a sheet; bulk actions.
**ایجنت‌ها:** each agent is a colleague's page: what it does, what it may do alone, what it did this week, how often it was corrected, stop button. Permission levels as three plain sentences, not a technical matrix.
**صندوق فروش:** very large targets, works with barcode reader and keyboard, total and pay always visible.
**گزارش:** answer first in one sentence, then chart, then table, then "how was this calculated".
**سوپرادمین:** denser; a list of things that need attention first; every table has filter, saved view and export by permission.
**فروشگاه و تلگرام:** the buyer sees the shop's brand, not ours. Unavailable variants are visible but clearly not selectable. Telegram messages are short, with at most three buttons in a row.

## 5. Approval slip
Order of content, always the same:
1. Which agent, and when.
2. One sentence with a verb: «برای ۳ مشتری که از هفته‌ی پیش جواب نداده‌اند پیام بفرستم؟»
3. The exact result: the message text, or before → after.
4. Why, in one line, with a link to the source.
5. Buttons: main verb (بفرست), edit (ویرایش), reject (نه). Never "OK / Cancel".
Risky actions show amount and number of people in larger type, cannot be approved in a group, and ask again. After approval, show the result and undo when undo is possible. A lapis edge marks a waiting slip and disappears once decided.

## 6. Words
- Plain, short, polite Persian («شما»), correct half-spaces, active verbs. The same action has the same name everywhere: button «انتشار», message «منتشر شد».
- Use the industry's own words (بیمار، موکل، هنرجو). Avoid technical words: say «اتصال به تلگرام», not "webhook"; «اجازه», not "permission level".
| Situation | Not | Write |
| --- | --- | --- |
| Error | خطایی رخ داد | پیام ارسال نشد، چون اتصال تلگرام قطع است. [دوباره وصل کنید] |
| Empty | داده‌ای یافت نشد | هنوز مشتری ندارید. فایل اکسل را بیاورید یا اولین مشتری را بسازید. |
| Agent unsure | پاسخ نامشخص | جواب این سؤال را ندارم. به شما سپردم. |
| Delete | آیا مطمئن هستید؟ | «سفارش ۱۲۰۴» حذف شود؟ تا ۳۰ روز قابل برگشت است. [حذف سفارش] |

## 7. Behaviour
- Ordinary daily work in at most three taps from home: answer a message, approve, add a customer, make an order.
- Touch targets at least 44 px. Visible keyboard focus. Contrast at least 4.5:1 for text and 3:1 for controls.
- Forms: one column, label above, only needed fields first, the right keyboard on phones, errors next to the field, input never lost, draft saved.
- Skeletons for loading over 300 ms; show the result at once only for actions that are safe to undo, never for payments.
- Every screen has: loading, empty, few items, many items, long text, error, offline, no permission, module off.
- Tables become lists on phones; no horizontal page scroll at 360 px.

### Standards for 2026
- WCAG 2.2 level AA, including minimum target size, visible focus not hidden by sticky bars, an alternative to dragging, and sign-in without memory puzzles.
- Speed on a mid-range Android phone with slow mobile internet: largest content within 2.5 seconds, response to a touch within 200 ms, layout shift below 0.1, for at least 75% of visits.
- Components adapt to their container, not only to the window. Support text zoom to 200%, reduced motion, high contrast, foldable and very wide screens.
- Smooth change between list and detail where the browser supports it; without it everything still works.
- AI is visible and controllable: who did it, why, how sure, how to correct or stop it.
- Follow trends only when they help the task.

## 8. Do not
Purple or multicolour gradients, glass effects, glowing dark dashboards, robot pictures or sparkle icons for AI, rows of identical number cards, decorative emoji, text in the centre of long pages, pop-ups over pop-ups, tours that block the screen, hidden costs or tricks to stop a cancellation, another product's look.
