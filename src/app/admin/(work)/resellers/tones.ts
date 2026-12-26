import type { BadgeTone } from '@/components/ui/badge';

export const STATES: Record<string, BadgeTone> = {
  applied: 'warning',
  active: 'success',
  stopped: 'warning',
  ended: 'neutral',
  refused: 'neutral',
};
export const STAGES: Record<string, BadgeTone> = {
  good: 'success',
  late: 'warning',
  blocked: 'danger',
  released: 'danger',
};
export const MOVES: Record<string, BadgeTone> = { asked: 'info', done: 'success' };
