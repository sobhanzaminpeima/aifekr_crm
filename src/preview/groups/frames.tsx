import {
  Building2,
  ChartColumn,
  Handshake,
  House,
  MessagesSquare,
  Shirt,
  Siren,
  SquareKanban,
  Stamp,
  Users,
  Wallet,
} from 'lucide-react';
import { headers } from 'next/headers';
import NextLink from 'next/link';
import type { ReactNode } from 'react';
import { BrandStyle } from '@/components/shell/brand-style';
import type { NavGroup } from '@/components/shell/navigation';
import { ShopFrame } from '@/components/shell/shop-frame';
import { WorkFrame, type Area } from '@/components/shell/work-frame';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { groups, shop } from '@/messages/preview';
import { samples } from '../samples';
import { SampleCommand } from './command';
import { groupHref, type Frame } from './names';
import { SampleTill } from './till';

const text = groups.frame;
const { items, groups: names } = text;

const Content = () => (
  <div className="grid max-w-2xl gap-3">
    <h1 className="text-xl lg:text-2xl">{text.place}</h1>
    <p className="text-secondary">{text.text}</p>
    <p>
      <NextLink href="/preview/parts" className="font-medium text-accent underline">
        {groups.back}
      </NextLink>
    </p>
  </div>
);

const reports = {
  href: groupHref('report'),
  label: items.reports,
  icon: <ChartColumn aria-hidden />,
};
const navigation: Record<Area, readonly NavGroup[]> = {
  business: [
    {
      label: names.work,
      items: [
        { href: '/preview/frames/business', label: items.today, icon: <House aria-hidden /> },
        {
          href: '/preview/b/messages',
          label: items.messages,
          icon: <MessagesSquare aria-hidden />,
          waiting: 3,
        },
        {
          href: '/preview/a/approval',
          label: items.approvals,
          icon: <Stamp aria-hidden />,
          waiting: 4,
        },
        { href: groupHref('customer'), label: items.customers, icon: <Users aria-hidden /> },
      ],
    },
    {
      label: names.sales,
      items: [
        { href: groupHref('stages'), label: items.stages, icon: <SquareKanban aria-hidden /> },
        { href: groupHref('order'), label: items.products, icon: <Shirt aria-hidden /> },
      ],
    },
    { label: names.money, items: [reports] },
  ],
  admin: [
    {
      label: names.platform,
      items: [
        { href: '/preview/frames/admin', label: items.attention, icon: <Siren aria-hidden /> },
        { href: groupHref('lists'), label: items.businesses, icon: <Building2 aria-hidden /> },
        { href: '/preview/frames/partner', label: items.partners, icon: <Handshake aria-hidden /> },
      ],
    },
    { label: names.income, items: [reports] },
  ],
  partner: [
    {
      items: [
        {
          href: '/preview/frames/partner',
          label: items.myBusinesses,
          icon: <Building2 aria-hidden />,
        },
        { href: groupHref('report'), label: items.income, icon: <Wallet aria-hidden /> },
      ],
    },
  ],
};

async function Work({ area, banner }: { area: Area; banner?: ReactNode }) {
  const [t, preferences] = await Promise.all([getT(), readPreferences()]);
  const place = {
    business: { name: shop.name, detail: shop.branch },
    admin: { name: text.admin },
    partner: { name: text.partner },
  }[area];
  return (
    <WorkFrame
      t={t}
      area={area}
      place={{ ...place, href: `/preview/frames/${area}` }}
      groups={navigation[area]}
      preferences={preferences}
      command={<SampleCommand />}
      banner={banner}
    >
      <Content />
    </WorkFrame>
  );
}

/** Each frame with a sample inside. Every link leads to a page of the preview. */
export async function FramePage({ frame }: { frame: Frame }) {
  const t = await getT();
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  if (frame === 'business') return <Work area="business" />;
  if (frame === 'admin') {
    const line = (
      <p className="bg-warning-soft px-4 py-2 text-sm text-warning lg:px-12">{text.support}</p>
    );
    return <Work area="admin" banner={line} />;
  }
  if (frame === 'partner') {
    return (
      <>
        <BrandStyle colour={samples.green} nonce={nonce} />
        <Work area="partner" />
      </>
    );
  }
  if (frame === 'till') return <SampleTill />;
  const { links, footer, title } = text.shop;
  return (
    <>
      <BrandStyle colour={samples.purple} nonce={nonce} />
      <ShopFrame
        t={t}
        shop={{ name: shop.name, href: '/preview/frames/shop' }}
        links={[
          { href: '/preview/frames/shop', label: links.coats, current: true },
          { href: groupHref('order'), label: links.shirts },
          { href: groupHref('customer'), label: links.track },
        ]}
        cart={{ href: '/preview/frames/till', count: 2 }}
        footer={footer}
      >
        <h1 className="pb-4 text-xl lg:text-2xl">{title}</h1>
        <Products />
      </ShopFrame>
    </>
  );
}

/** Empty places for products, because the product page comes in a later slice. */
const Products = () => (
  <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
    {text.till.products.slice(0, 4).map((name) => (
      <li key={name} className="grid gap-2">
        <div aria-hidden className="aspect-3/4 rounded-md bg-surface-2" />
        <p className="font-medium">{name}</p>
      </li>
    ))}
  </ul>
);
