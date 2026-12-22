import type { NextConfig } from 'next';

const config: NextConfig = {
  // Without this, Next may pick a parent folder that also has a lockfile.
  turbopack: { root: import.meta.dirname },
  // Our rules are in CLAUDE.md. Next must not write its own AGENTS.md into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
