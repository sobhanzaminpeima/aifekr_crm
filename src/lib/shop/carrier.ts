import { z } from 'zod';
import { shippingFor } from './setting';
import { barcodeOf } from './barcode';

export const carrierName = z.enum(['manual', 'test']);
export const parcelState = z.enum(['ready', 'sent', 'out_for_delivery', 'delivered', 'cancelled']);
export type ParcelState = z.infer<typeof parcelState>;
type Rate = { fee: bigint; freeFrom: bigint | null; days: number };
type Step = { position: number; state: string; createdAt: Date };

/** All operations are local. In particular a test number is never sent to a postal service. */
export interface Carrier {
  rate(goods: bigint, zone: Rate): { fee: bigint; days: number };
  prepare(orderCode: string, code: string | null): { trackingCode: string; label: string };
  label(code: string): ReturnType<typeof barcodeOf>;
  tracking(events: readonly Step[]): Step[];
}

const manual: Carrier = {
  rate: (goods, zone) => ({
    fee: shippingFor(goods, { shippingFee: zone.fee, freeShippingFrom: zone.freeFrom }),
    days: zone.days,
  }),
  prepare(orderCode, code) {
    const trackingCode = code ?? 'LOCAL-' + orderCode;
    return { trackingCode, label: trackingCode };
  },
  label: barcodeOf,
  tracking: (events) => events.toSorted((a, b) => a.position - b.position),
};
const simulated: Carrier = {
  ...manual,
  prepare: (orderCode) => manual.prepare(orderCode, 'TEST-' + orderCode),
};
export const carrierFor = (name: string): Carrier =>
  carrierName.parse(name) === 'test' ? simulated : manual;
