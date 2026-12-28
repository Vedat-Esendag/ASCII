import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    // Style sheets are empty in tests, except where a test reads one as text.
    css: { include: [/\.css\?raw$/] },
  },
});
