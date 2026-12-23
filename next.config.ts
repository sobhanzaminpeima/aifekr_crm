import type { NextConfig } from 'next';

const config: NextConfig = {
  // Without this, Next may pick a parent folder that also has a lockfile.
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  // Our rules are in CLAUDE.md. Next must not write its own AGENTS.md into the project.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // Both are MAX_BODY_BYTES of src/lib/http/request-guard.ts, which refuses larger requests.
    proxyClientMaxBodySize: '1mb',
    serverActions: { bodySizeLimit: '1mb' },
  },
};

export default config;
