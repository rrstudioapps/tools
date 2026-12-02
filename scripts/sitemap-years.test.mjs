// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { addYearPages, prerenderedYears, yearUrlBlocks, yearlyTools } from './sitemap-years.mjs';

const BASE = `<?xml version="1.0"?>\n<urlset>\n  <url>\n    <loc>https://tools.rrstudio.app/ponti-e-festivita</loc>\n    <lastmod>2026-12-02</lastmod>\n  </url>\n</urlset>\n`;

test('yearlyTools: legge dal registry solo le voci con yearPages', () => {
  const reg = `x\nexport const TOOLS = [\n  {\n    id: 'a',\n    path: 'a',\n    yearPages: true,\n  },\n  {\n    id: 'b',\n    path: 'b',\n  },\n];`;
  assert.deepEqual(yearlyTools(reg), ['a']);
});

test('il registry reale ha «ponti-e-festivita» con pagine per anno', async () => {
  const { readFileSync } = await import('node:fs');
  assert.ok(yearlyTools(readFileSync('src/app/tools/tools.registry.ts', 'utf8')).includes('ponti-e-festivita'));
});

test('prerenderedYears: solo cartelle di 4 cifre con index.html, in ordine', () => {
  const d = mkdtempSync(join(tmpdir(), 'sm-'));
  for (const y of ['2028', '2027', 'abcd', '20277']) {
    mkdirSync(join(d, 'ponti', y), { recursive: true });
    writeFileSync(join(d, 'ponti', y, 'index.html'), '');
  }
  mkdirSync(join(d, 'ponti', '2029'), { recursive: true }); // senza index.html
  assert.deepEqual(prerenderedYears(d, 'ponti', 'it'), [2027, 2028]);
  assert.deepEqual(prerenderedYears(d, 'ponti', 'en'), []);
});

test('yearUrlBlocks: it ed en con link alternate e x-default inglese', () => {
  const [it, en] = yearUrlBlocks('ponti-e-festivita', [2027], '2026-12-02');
  assert.match(it, /<loc>https:\/\/tools\.rrstudio\.app\/ponti-e-festivita\/2027<\/loc>/);
  assert.match(en, /<loc>https:\/\/tools\.rrstudio\.app\/en\/ponti-e-festivita\/2027<\/loc>/);
  assert.match(it, /hreflang="x-default" href="https:\/\/tools\.rrstudio\.app\/en\/ponti-e-festivita\/2027"/);
  assert.equal((it.match(/xhtml:link/g) ?? []).length, 3);
});

test('addYearPages: usa il lastmod dell’indice ed è idempotente', () => {
  const once = addYearPages(BASE, 'ponti-e-festivita', [2026, 2027]);
  assert.equal((once.match(/<loc>/g) ?? []).length, 5);
  assert.ok(once.includes('<loc>https://tools.rrstudio.app/en/ponti-e-festivita/2027</loc>\n    <lastmod>2026-12-02</lastmod>'));
  assert.equal(addYearPages(once, 'ponti-e-festivita', [2026, 2027]), once);
  assert.ok(once.trimEnd().endsWith('</urlset>'));
  assert.throws(() => addYearPages(BASE, 'altro', [2027]));
});
