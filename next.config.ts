import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

const config: NextConfig = {
  // Without this, Next may pick a parent folder that also has a lockfile.
  turbopack: { root: import.meta.dirname },
  // Only what belongs to customers, so that not even a list of files names the prototypes. All
  // other files are checked by `npm run typecheck`.
  typescript: { tsconfigPath: 'tsconfig.build.json' },
  poweredByHeader: false,
  // Our rules are in CLAUDE.md. Next must not write its own AGENTS.md into the project.
  agentRules: false,
  // It opens files beside itself, so it stays outside the bundle.
  serverExternalPackages: ['pdfkit'],
  experimental: {
    // Its compressed files in .next/cache cannot be searched for traces of the prototypes, and a
    // full build takes only seconds.
    turbopackFileSystemCacheForBuild: false,
    agentUpgrade: false,
    // Both are MAX_BODY_BYTES of src/lib/http/request-guard.ts, which refuses larger requests.
    proxyClientMaxBodySize: '1mb',
    serverActions: { bodySizeLimit: '1mb' },
  },
};

/**
 * The prototypes with invented data. Their routes end in `.preview.tsx`, which the normal build does
 * not know as a page, so nothing of them reaches it. Only the development server and
 * tools/preview.mjs know the ending. Both write into a folder of their own, so `.next` never holds
 * anything of the preview. tests/e2e/preview-absent.spec.ts searches it.
 */
const withPreview: NextConfig = {
  ...config,
  pageExtensions: ['preview.tsx', 'tsx', 'ts'],
  distDir: '.next-preview',
  // Next writes the folder of its types into this file, and must leave tsconfig.json alone. The
  // types themselves are checked by `npm run typecheck`, for all files.
  typescript: { tsconfigPath: 'tsconfig.preview.json', ignoreBuildErrors: true },
};

export default function nextConfig(phase: string): NextConfig {
  const preview = phase === PHASE_DEVELOPMENT_SERVER || process.env.CRM_PREVIEW_BUILD === 'yes';
  return preview ? withPreview : config;
}
