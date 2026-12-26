import type { Shape } from '../shape';
import type { outreach as fa } from '../fa/outreach';

export const outreach: Shape<typeof fa> = {
  why: {
    wrote: 'wrote a short time ago',
    far: 'is near the end of the pipeline',
    big: 'is worth more than most',
    quoted: 'has a quote',
    cold: 'has not moved for a month',
  },
  call: 'Call {customer}',
  source: 'Conversation',
  silent: 'No answer for {days} days',
  text: 'Hello {customer}, is there anything about your request that we can help with? {business}',
  advice: 'Advice',
};
