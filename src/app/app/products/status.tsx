import type { ReactNode } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/badge';

export const PRODUCT_STATUS = ['active', 'draft', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUS)[number];
const TONES: Record<ProductStatus, BadgeTone> = {
  active: 'success',
  draft: 'warning',
  archived: 'neutral',
};
export const isProductStatus = (text: string): text is ProductStatus =>
  (PRODUCT_STATUS as readonly string[]).includes(text);
export const StatusBadge = ({
  status,
  children,
}: {
  status: ProductStatus;
  children: ReactNode;
}) => <Badge tone={TONES[status]}>{children}</Badge>;
