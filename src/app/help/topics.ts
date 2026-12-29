export const TOPICS = ['start', 'telegram', 'staff', 'approvals'] as const;
export type Topic = (typeof TOPICS)[number];
