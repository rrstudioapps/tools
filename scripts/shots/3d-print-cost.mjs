// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('3d-print-cost.png', {
    width: 1280,
    dark: false,
    path: '/3d-print-cost/',
    setup: async (page) => {
      // 100 g + 10% a 20 €/kg = 2,20; 600 Wh a 0,25 = 0,15; 300 € / 5000 h · 5 h = 0,30; extra 0,50; ricarico 100%
      const fields = { amount: '100', spool: '20', waste: '10', hours: '5', mins: '0', power: '120', energy: '0,25', printer: '300', life: '5000', other: '0,5', markup: '100', copies: '3' };
      for (const [id, value] of Object.entries(fields)) await page.fill('#tdp-' + id, value);
      await expectValue(page, '[data-testid=tdp-cost]', '3,15\u00a0€');
      await expectValue(page, '[data-testid=tdp-price]', '6,30\u00a0€');
      await expectValue(page, '[data-testid=tdp-totalPrice]', '18,90\u00a0€');
      await expectValue(page, '[data-testid=tdp-used]', '110 g');
    },
  });
}
