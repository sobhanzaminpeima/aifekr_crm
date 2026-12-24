import { cx } from '@/components/ui/cx';

const bubble = 'w-fit max-w-full min-w-0 rounded-lg px-3.5 py-2 text-md lg:text-sm';

/** What the customer says, at the start side. */
export const theirBubble = cx(bubble, 'rounded-ss-sm border border-border bg-surface-1');
/** What the business says, a person or an agent, at the end side. */
export const ourBubble = cx(bubble, 'rounded-es-sm bg-surface-3');
