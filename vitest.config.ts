import { defineConfig } from 'vitest/config';
import { readFileSync } from 'node:fs';

const packageVersion = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string;

export default defineConfig({
  define: {
    __XFACTOR_VERSION__: JSON.stringify(packageVersion),
    __XFACTOR_BUILD__: JSON.stringify('dev-test'),
    __XFACTOR_COMMIT__: JSON.stringify('testsha'),
    __XFACTOR_BUILD_DATE__: JSON.stringify('2026-12-16'),
    __XFACTOR_DEMO__: JSON.stringify(false),
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['src/test/setup.ts'],
  },
});
