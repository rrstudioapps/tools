// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('wire-voltage-drop.png', {
    width: 1280,
    dark: false,
    path: '/wire-voltage-drop/',
    setup: async (page) => {
      // DC in rame a 20 °C: 2 · 10 m · 10 A / 58 / 2,5 mm² = 1,38 V
      await page.getByRole('button', { name: 'DC', exact: true }).click();
      for (const [id, value] of [['length', '10'], ['current', '10'], ['section', '2,5'], ['temperature', '20'], ['maxDropPct', '3']]) {
        await page.fill('#wvd-' + id, value);
      }
      await expectValue(page, '[data-testid=wvd-drop]', '1,38 V');
      await expectValue(page, '[data-testid=wvd-pct]', '11,49%');
      await expectValue(page, '[data-testid=wvd-standard]', '10 mm²');
      await expectValue(page, '[data-testid=wvd-verdict]', 'La caduta supera il limite del 3%.');
    },
  });
}
