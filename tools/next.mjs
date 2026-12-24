// Runs the Next.js command line with telemetry off. The same on every operating system.
process.env.NEXT_TELEMETRY_DISABLED = '1';
await import('next/dist/bin/next');
