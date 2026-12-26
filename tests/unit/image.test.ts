import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The image holds the build and not `src`. A file that the program opens while it runs works on every
// developer's computer and is missing on the server, so the Dockerfile has to name it.
describe('the image of the website', () => {
  const opened = globSync('src/**/*.{ts,tsx}', { exclude: ['src/preview/**', 'src/copies/**'] })
    .toSorted()
    .flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/process\.cwd\(\),\s*'([^']+)'/g)].map((m) => m[1]!),
    );
  const runtime = readFileSync('Dockerfile', 'utf8').split('AS runtime')[1]!;

  it('has every file that the program opens while it runs', () => {
    expect(opened).toContain('src/styles/tokens.css');
    expect(opened.filter((path) => !runtime.includes(`/app/${path}`))).toEqual([]);
  });
});
