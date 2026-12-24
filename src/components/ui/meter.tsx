/** How much of a limit is used. The words beside it say the same, so it is only for the eyes. */
export function Meter({ percent, tone = 'neutral' }: { percent: number; tone?: MeterTone }) {
  return (
    <svg aria-hidden className="h-2 w-full rounded-sm bg-surface-3 rtl:-scale-x-100">
      <rect
        width={`${Math.min(Math.max(percent, 0), 100)}%`}
        height="100%"
        rx="4"
        className={tones[tone]}
      />
    </svg>
  );
}

export type MeterTone = 'neutral' | 'warning' | 'danger';
const tones: Record<MeterTone, string> = {
  neutral: 'fill-primary',
  warning: 'fill-warning',
  danger: 'fill-danger',
};
