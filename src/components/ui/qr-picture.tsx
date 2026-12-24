import encodeQR from 'qr';

/** The empty edge that every reader needs, in modules (ISO/IEC 18004). */
const QUIET = 4;

/**
 * A QR code, drawn here and by no other service. Always dark on a white field, also in the dark
 * theme: many readers do not find it the other way round. Only for the server; give it to a client
 * component as a child. `label` says what it is, for people who cannot see it.
 */
export function QrPicture({ text, label }: { text: string; label: string }) {
  const rows = encodeQR(text, 'raw', { border: QUIET });
  const size = rows.length;
  // One bar for each run of dark modules.
  const path = rows
    .flatMap((row, y) =>
      [
        ...row
          .map((dark) => (dark ? '1' : '0'))
          .join('')
          .matchAll(/1+/g),
      ].map(({ 0: run, index }) => `M${index} ${y}h${run.length}v1h-${run.length}z`),
    )
    .join('');
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="aspect-square w-full max-w-56 rounded-md"
    >
      <rect width={size} height={size} fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
}
