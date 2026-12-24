// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('snowflake-id-decoder.png', {
    width: 1280,
    dark: false,
    path: '/snowflake-id-decoder/',
    setup: async (page) => {
      await page.getByTestId('snw-example').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=snw-card]').length === 4);
      const text = await page.getByTestId('snw-card').first().textContent();
      if (!text.includes('2016-04-30T11:18:25.796Z')) throw new Error('data dello Snowflake di Discord assente');
      await page.fill('#snw-when', '2016-04-30 11:18:25.796');
      // (175928847299117063 >> 22) << 22
      await expectValue(page, '[data-testid=snw-first]', '175928847298985984', 'primo ID');
    },
  });
}
