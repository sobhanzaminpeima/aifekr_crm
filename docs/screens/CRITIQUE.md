# Critique of the prototypes

Stage 01b, slice 5. Every screen was looked at with 360, 768 and 1440 px, in light and dark, as a demanding designer and as a shop owner who sees it for the first time. This was done by the builder, not by real people: for that there is [TRY-IT.md](TRY-IT.md).

The pictures in this folder are the main screens after the fixes. In the pairs below, the left half is before and the right half is after. The grey bar at the top belongs to the preview; it is hidden in the pictures after.

## Weaknesses that were fixed

| # | What was wrong | What changed | Guarded by |
| --- | --- | --- | --- |
| 1 | **Product page, phone:** the fixed button covered the row of sizes, the one choice a buyer must make. | Smaller picture, price beside the name, size guide in one line. All sizes stand above the button. | `tasks.spec.ts` |
| 2 | **Home, phone:** the most important slip began below the middle, and its message was hidden behind the bar. | The command box moved into the top row and the spaces are tighter. The whole message can be read without scrolling. | `tasks.spec.ts` |
| 3 | **Home:** the list of the team was long and gave every agent the same weight. | Three agents, those that need the owner first, and a link to all. | pictures |
| 4 | **Customer, phone:** the whole history had to be passed on the way down. | The three newest entries, and a button for the older ones. | `tasks.spec.ts` |
| 5 | **Nobody could find how to connect Telegram:** there was no page for it. | Page «اتصال‌ها» in the menu, a button on the first day and in the empty messages. It says what will happen before it asks for permission. | `tasks.spec.ts` |
| 6 | **A product could not be added**, only the stock of those that exist. | «محصول تازه»: name, price, colours and sizes, then the stock in the usual grid. | `tasks.spec.ts` |
| 7 | **Order and stock, phone:** the button to save was far below the grid, so a finished order looked unfinished. | It stays in sight above the bar. | `tasks.spec.ts` |
| 8 | **Till:** four products say nothing about a real shop. | 28 products, groups to choose from, smaller cards, and basket and total in one row on phones. | `tasks.spec.ts` |
| 9 | **Busy day:** the same few names came again and again, so long lists were not really tried. | Twelve different people with their own next step, and six different slips. | `tasks.spec.ts` |
| 10 | **Admin and partner:** the name stood twice at the top. | Once: in the bar on phones, in the menu on desktops. | `tasks.spec.ts` |
| 11 | **Product page:** delivery and returns were written twice. | Once, with a link to it. | pictures |
| 12 | **The language switch gave a mix**, because the prototype texts are Persian only. | It is hidden there. The product keeps it. | `tasks.spec.ts` |
| 13 | **Preview bar:** long page names were cut. | Shorter names in groups, and the fields take the size of their text. | `tasks.spec.ts` |
| 14 | **Tables:** a narrow column broke words in the middle («اصفها-ن»). | Only the name may break inside a word. | pictures |
| 15 | **Side menu:** its last lines did not fit in a window 900 px high. | Tighter groups; all of it fits. | pictures |
| 16 | **Text at 200%:** more than ten pages scrolled sideways or lost text at 360 px, and the fixed bars covered most of a low window. | Grids, tables, the cart and the bars now wrap or get simpler. In a window lower than 32 rem the bars scroll away with the page. | every page test |
| 17 | **Slow phone, touch:** opening the sizes at the till took up to 216 ms, more than the limit of 200. | The touched button changes at once and the drawer follows (about 100 ms to the first answer). | `speed.spec.ts` |
| 18 | **Keyboard, phone:** a field that got the focus could stand behind the fixed save button. | Everything that gets the focus keeps a distance from the bars. | `tasks.spec.ts` |
| 19 | **Slow phone:** home jumped when the font came (layout shift 0.20, limit 0.1). | The font shown until then has the measured width and height of Vazirmatn (0.07). | `speed.spec.ts`, `fonts.spec.ts` |

![Home, phone](critique/home-360.webp)
![Product page, phone](critique/product-360.webp)
![Till, phone](critique/till-360.webp)
![Admin, desktop](critique/admin-1440.webp)
![Customers on a busy day, desktop](critique/customers-busy-1440.webp)

## The five tasks, tried by the builder

| Task | Where I hesitated | Now |
| --- | --- | --- |
| Connect Telegram | There was no way at all. Then: "will it write to my customers by itself?" | Button on the first day. The steps say that nothing is sent without permission. |
| Answer a customer | On a phone, "messages" and the slips looked alike. | The first sentence of home names both and leads to each. |
| Approve a message | The text was cut, so I had to scroll before I could decide. | The whole text is in the first view. |
| Add a product with sizes | No button. Then: "where do I write the stock?" | The button, and the form says that stock is the next step. |
| See the sales of today | On a phone it stands below the tasks. | Not moved: decisions come first. The report also has it. Watch this with real people. |

## Known and left

- On a phone, the sales of today need scrolling.
- On a dark page, black clothes in the till are only an outline.
- A list of only a few products has much empty space at 1440 px.
- After somebody approves a slip or sends a message, the next one takes its place, and what is below moves. The speed test prints this but does not judge it, because the person asked for it.
- The font shown until Vazirmatn comes is fitted for Windows, Linux and the fonts of Android itself, measured with their real files on a computer. A maker of phones may use another Persian font, which is not fitted, so the first visit there can still jump. This needs real phones.

## What is checked, and where

| Check | Windows | GitHub (Linux) |
| --- | --- | --- |
| Pictures of 14 screens, 3 widths, light and dark, against this folder (`pixels.spec.ts`) | yes | **no**: the systems draw fonts differently. The tests do not exist there and the run says `NOT RUN HERE` |
| Structure of the same 14 screens at 360 and 1440 px: headings, buttons, links, fields, texts (`structure.spec.ts`) | yes | yes |
| Accessibility in light and dark, side scroll, cut text, 200% text, dead links, outside addresses blocked, on every page | yes | yes |
| Speed on a slowed-down phone (`speed.spec.ts`) | yes | yes |

So a change of colour or spacing alone is noticed only on Windows, before the push.

After a wanted change of the look, make the pictures and the structure again, and look at each one that changed:

```
node tools/preview.mjs build
node tools/e2e.mjs --config playwright.preview.config.ts pixels.spec structure.spec --project=chromium --project=pixels --update-snapshots
```
