// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools

/**
 * Test di sola logica con vitest semplice: ambiente node, molto più leggero di `ng test`
 * (che compila tutta l'app). I file che usano il DOM dichiarano `// @vitest-environment jsdom`
 * in cima; quelli con TestBed si chiamano `*.ng.spec.ts` e girano con `ng test`.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    exclude: ['src/**/*.ng.spec.ts'],
  },
});
