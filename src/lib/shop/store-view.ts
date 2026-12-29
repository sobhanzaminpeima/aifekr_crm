import { z } from 'zod';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { translator } from '@/lib/i18n/translator';
import { formatMoney } from '@/lib/money';
import { shop as words } from '@/messages/fa/shop-pages';
import { buyerProduct, isThere } from './buyer';
import { titleOf } from './catalog';
import { currencyOf } from './common';
import { parcelState } from './carrier';
import { statusOf } from './orders';
import { shopSetting } from './setting';
import { basket, receipt, visit } from './web-cart';
import type { Address } from './store';
import { listings } from './window';

const w = words.web;
const t = translator('fa');
class Fragment {
  constructor(readonly text: string) {}
}
type Value = string | number | bigint | Fragment | null | false | Value[];
const encode = (value: Value): string =>
  Array.isArray(value)
    ? value.map(encode).join('')
    : value instanceof Fragment
      ? value.text
      : value === false || value === null
        ? ''
        : String(value)
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
const html = (strings: TemplateStringsArray, ...values: Value[]) =>
  new Fragment(strings.reduce((out, str, i) => out + str + encode(values[i] ?? null), ''));
const css = `
*{box-sizing:border-box}body{--accent:#9b3915;--surface:white;--edge:#ddd7cc;--fg:#282621;--bg:#faf8f4;margin:auto;max-width:1140px;padding:0 clamp(16px,4vw,48px);font:16px/1.95 Tahoma,Arial,sans-serif;overflow-wrap:anywhere;color:var(--fg);background:var(--bg)}
.garden{--accent:#176355;--bg:#f2f8f5}.ink{--accent:#404589;--bg:#f3f4fb}
nav,.line,footer{display:flex;align-items:center;gap:12px;flex-wrap:wrap}nav,footer{padding:24px 0;border-bottom:1px solid var(--edge)}nav strong{margin-inline-end:auto;font-size:1.2rem}
h1,h2,p{margin:0 0 .5em}h1{font-size:clamp(24px,4vw,42px);letter-spacing:-.05em}h2{font-size:1.15rem}
main{padding:28px 0;min-height:60vh}a{display:inline-flex;align-items:center;min-block-size:44px;min-inline-size:44px;max-inline-size:100%;color:var(--accent);text-underline-offset:5px}input,select,button{max-width:100%;min-width:0;background:var(--surface);color:inherit;border:1px solid var(--edge);border-radius:10px;font:inherit;padding:6px 12px;min-height:46px}
form,label{display:grid;gap:6px}form{gap:16px}button{background:var(--accent);color:white;font-weight:bold;border:0;cursor:pointer;min-width:46px}
article,.box{display:block;background:var(--surface);border-radius:16px;border:1px solid var(--edge);padding:20px;min-width:0}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,256px),1fr));margin:24px 0}.grid article{display:flex;flex-direction:column;gap:10px}.grid p{flex:1}.box{max-width:660px;margin-bottom:18px}
.price{color:var(--accent);font-weight:bold}aside{padding:12px 0;font-size:.9rem}footer{border-top:1px solid var(--edge)}.copy{white-space:pre-line}summary{min-block-size:44px;cursor:pointer;color:var(--accent);font-weight:bold}.filter{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));align-items:end}
.filter{gap:12px;grid-template-columns:repeat(6,minmax(0,1fr))}.filter label{min-width:0;font-size:.94rem}.filter input:not([type=checkbox]),.filter select{width:100%}
.grid article{border-block-start:4px solid var(--accent)}.garden article{border-start-start-radius:32px}.ink article{border-radius:4px}
@media(max-width:980px){.filter{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:580px){.filter{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.filter label{font-size:.875rem;gap:2px}.filter .line{gap:6px}nav{padding:14px 0;gap:10px}main{padding:16px 0}}
@media(prefers-color-scheme:dark){body{--bg:#171819;--fg:#f6f5ee;--surface:#202325;--accent:#ffb58b;--edge:#656568}.garden{--accent:#9cdec9;--bg:#18201e}.ink{--accent:#babaff;--bg:#181822}button{color:#131518}}
`;
type RequestView = {
  address: Address;
  path: string;
  q: URLSearchParams;
  token: string;
  tracking: string;
  inquiry?: string;
  payment: string;
  nonce: string;
};
export async function renderStore(
  s: TenantScope,
  { address, path, q, token, tracking, payment, nonce, inquiry }: RequestView,
) {
  const { shop, cart } = await visit(s, address, token);
  const { currency } = await shopSetting(s);
  const money = (amount: bigint) => formatMoney({ amount, currency }, t);
  const branchId = shop.branch.id;
  const root = 'https://' + address.host;
  const pages = await s.tx.storePage.findMany({
    where: { published: true, deletedAt: null },
    select: { slug: true, title: true },
    orderBy: { slug: 'asc' },
  });
  const privatePage = path === '/cart' || path === '/track';
  let title = shop.name,
    desc = shop.intro;
  const change = (id: string, delta: number, text: string) =>
    html`<form method="post" action="/cart">
      <input type="hidden" name="version" value="${cart?.version ?? 0}" /><input
        type="hidden"
        name="variant"
        value="${id}"
      /><button name="delta" value="${delta}">${text}</button>
    </form>`;
  let main: Fragment;
  if (path === '/sitemap.xml') {
    const products = await s.tx.product.findMany({
      where: { status: 'active', currency, variants: { some: { enabled: true } } },
      select: { id: true },
      take: 49000,
    });
    const paths = [
      '/',
      ...pages.map((p) => '/p/' + p.slug),
      ...products.map((p) => '/product/' + p.id),
    ];
    return html`<?xml version="1.0" encoding="UTF-8"?><urlset
        xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        >${paths.map((p) => html`<url><loc>${root + p}</loc></url>`)}</urlset
      >`.text;
  }
  if (path === '/robots.txt')
    return 'User-agent: *\nDisallow: /cart\nDisallow: /track\nSitemap: ' + root + '/sitemap.xml';
  if (path === '/') {
    const { products, more } = await listings(s, branchId, currency, q);
    const categories = await s.tx.productCategory.findMany({
      where: {
        deletedAt: null,
        products: { some: { status: 'active', currency, variants: { some: { enabled: true } } } },
      },
      select: { name: true, id: true },
      orderBy: { position: 'asc' },
    });
    const unit = currency === 'IRR' ? t('ui.amount.unit') : currency;
    main = html`<p>${desc}</p>
      <form action="/" class="filter">
        <label>${w.find}<input type="search" name="q" value="${q.get('q')}" /></label>
        <label
          >${w.cat}<select name="category">
            <option value="">${w.all}</option>
            ${categories.map((c) => html`<option value="${c.id}" ${c.id === q.get('category') ? 'selected' : ''}>${c.name}</option>`)}
          </select></label
        >
        ${(['min', 'max'] as const).map((k) => html`<label>${w[k]} · ${unit}<input name="${k}" inputmode="decimal" value="${q.get(k)}" /></label>`)}
        <label class="line"
          ><input
            type="checkbox"
            name="stock"
            ${q.has('stock') ? 'checked' : ''}
          />${w.stock}</label
        ><button>${w.filter}</button>
      </form>
      <div class="grid">
        ${products.map(
          (p) =>
            html`<article>
              <h2><a href="/product/${p.id}">${p.name}</a></h2>
              <p>${p.description?.slice(0, 120) ?? ''}</p>
              <strong class="price">${p.available ? money(p.price) : w.gone}</strong>
            </article>`,
        )}
      </div>
      ${!products.length && words.noMatchTitle}${more && html`<a href="${more}">${w.more}</a>`}`;
  } else if (path.startsWith('/product/')) {
    const p = await buyerProduct(s, z.uuid().parse(path.slice(9)), branchId);
    if (!p) throw new AppError('not_found');
    title = p.name;
    desc = p.description ?? shop.intro;
    main = html`<p class="copy">${desc}</p>
      <div class="grid">
        ${p.variants.map(
          (v) =>
            html`<article>
              <h2>${titleOf(p.name, v.values)}</h2>
              <strong class="price">${money(v.price)}</strong
              >${isThere(v) ? change(v.id, 1, w.add) : w.gone}
            </article>`,
        )}
      </div>`;
  } else if (path.startsWith('/p/')) {
    const page = await s.tx.storePage.findFirst({
      where: { slug: path.slice(3), published: true, deletedAt: null },
    });
    if (!page) throw new AppError('not_found');
    title = page.title;
    desc = page.description || page.body;
    main = html`<article class="copy">${page.body}</article>`;
  } else if (path === '/cart') {
    title = w.cart;
    const route = z.union([z.literal('pickup'), z.uuid()]).parse(q.get('route') || 'pickup');
    const zones = await s.tx.shippingZone.findMany({
      where: { branchId, deletedAt: null, currency },
      orderBy: { name: 'asc' },
    });
    const message = z.object({ reminder: z.string() }).safeParse(cart?.draft).data?.reminder;
    const view = cart && !cart.orderId ? await basket(s, cart.id, branchId, route) : null;
    main =
      !cart || !view || (!view.lines.length && !view.gone.length)
        ? html`<p>${w.empty}</p>`
        : html` ${view.gone.map((l) => html`<div class="line box">${w.gone}${change(l, -1, w.remove)}</div>`)}
            ${view.lines.map(
              (l) =>
                html`<article class="box">
                  <h2>${l.title}</h2>
                  <p>${money(l.unitPrice)} × ${l.quantity}</p>
                  <div class="line">
                    ${change(l.variantId, -1, w.remove)}${change(l.variantId, 1, w.add)}
                  </div>
                </article>`,
            )}
            ${
              cart.reminded
                ? message
                  ? html`<aside>${message}</aside>`
                  : ''
                : html`<section class="box">
                    <h2>${w.reminder}</h2>
                    <form method="post" action="/reminder">
                      <input type="hidden" name="version" value="${cart.version}" /><input
                        type="hidden"
                        name="route"
                        value="${route}"
                      />
                      ${
                        cart.consentedAt
                          ? html`<p>${w.enabledReminder}</p>
                              <button name="mode" value="stop">${w.stopReminder}</button>`
                          : html`<p>${w.reminderHint}</p>
                              <label
                                >${w.reminderPhone}<input
                                  type="tel"
                                  name="phone"
                                  autocomplete="off"
                                  required
                                  maxlength="40"
                              /></label>
                              <label class="line"
                                ><input
                                  type="checkbox"
                                  required
                                  name="consent"
                                  value="yes"
                                />${w.consent}</label
                              >
                              <button name="mode" value="start">${w.startReminder}</button>`
                      }
                    </form>
                  </section>`
            }
            <form class="box" action="/cart">
              <label
                >${w.delivery}<select name="route">
                  <option value="pickup">${words.freight.pickup} · ${shop.branch.name}</option>
                  ${zones.map((z) => html`<option value="${z.id}" ${route === z.id ? 'selected' : ''}>${z.name} · ${money(z.fee)} · ${Array.isArray(z.places) ? z.places.join('، ') : ''}</option>`)}
                </select></label
              ><button>${w.reprice}</button>
            </form>
            <p>${words.setting.shippingFee} · ${money(view.shipping)}</p>
            <h2>${w.total} · ${money(view.total)}</h2>
            ${
              !view.gone.length &&
              html`<form method="post" action="/checkout">
                <input type="hidden" name="version" value="${cart.version}" /><input
                  type="hidden"
                  name="total"
                  value="${view.total}"
                /><input type="hidden" name="route" value="${route}" />
                <label>${w.buyer}<input required name="name" maxlength="120" /></label
                ><label>${w.phone}<input type="tel" required name="phone" /></label
                >${route !== 'pickup' && html`<label>${w.address}<input required name="address" maxlength="500" /></label>`}<button>
                  ${w.pay} ·
                  ${route === 'pickup' ? words.freight.pickup : (zones.find((z) => z.id === route)?.name ?? '')}
                </button>
              </form>`
            }`;
  } else if (path === '/track') {
    title = w.track;
    const order = tracking ? await receipt(s, address, tracking) : null;
    main = order
      ? html`<article>
          <h2>${words.orders.status[statusOf(order)]}</h2>
          <p>${order.number} · <bdi>${order.trackingCode}</bdi></p>
          <p>${formatMoney({ amount: order.total, currency: currencyOf(order.currency) }, t)}</p>
          ${order.rowsParcel_order.map((p) => html`<p>${words.freight[parcelState.parse(p.state)]} · ${order.shipmentCode}</p>`)}
          ${
            !!inquiry &&
            html`<p>${w.inquiryHelp}</p>
              <p><code dir="ltr">${inquiry}</code></p>`
          }
          <form method="post" action="/track">
            <input type="hidden" name="version" value="${order.receiptVersion}" />
            <button>${w.inquiry}</button>
          </form>
          ${order.status === 'waiting' && payment && html`<a href="${process.env.CRM_APP_URL! + '/pay/' + s.businessId + '/' + payment}">${w.pay}</a>`}
        </article>`
      : html`<p>${w.noOrder}</p>`;
  } else throw new AppError('not_found');
  return html`<!doctype html>
    <html lang="fa" dir="rtl">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${title === shop.name ? title : title + ' | ' + shop.name}</title>
        <meta name="description" content="${desc.slice(0, 170)}" />
        <meta name="keywords" content="${shop.keywords.join(', ')}" />
        ${privatePage || q.size ? html`<meta name="robots" content="noindex,nofollow" />` : html`<link rel="canonical" href="${root + path}" />`}
        <style nonce="${nonce}">
          ${new Fragment(css)}
        </style>
      </head>
      <body class="${shop.theme}">
        <nav>
          <strong>${shop.name}</strong><a href="/">${w.home}</a><a href="/cart">${w.cart}</a
          ><a href="/track">${w.track}</a>
        </nav>
        <main>
          <h1>${title}</h1>
          ${main}
        </main>
        <footer>${pages.map((p) => html`<a href="/p/${p.slug}">${p.title}</a>`)}</footer>
        <aside>${w.test}</aside>
      </body>
    </html>`.text;
}
