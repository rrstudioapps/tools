// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di ffmpeg-command-builder.
export default async function ({ shot, expectValue, must }) {
  await shot('ffmpeg-command-builder.png', {
    width: 1280,
    dark: false,
    path: '/ffmpeg-command-builder/',
    setup: async (page) => {
      await page.fill('#ffc-input', 'vacanze 2026.mov');
      await page.selectOption('#ffc-recipe', 'cut');
      await page.fill('#ffc-end', '5');
      await page.waitForSelector('[data-testid=ffc-error]');
      await page.fill('#ffc-end', '00:00:25');
      await expectValue(
        page,
        '[data-testid=ffc-command]',
        "ffmpeg -ss 00:00:10 -to 00:00:25 -i 'vacanze 2026.mov' -vf 'scale=trunc(iw/2)*2:trunc(ih/2)*2' 'vacanze 2026-cut.mov'",
        'taglio',
      );
      await page.selectOption('#ffc-recipe', 'gif');
      await page.waitForFunction(() => document.querySelector('[data-testid=ffc-command]')?.textContent?.includes('palettegen'));
      const cmd = await page.getByTestId('ffc-command').innerText();
      must(cmd.includes("'vacanze 2026.gif'") && cmd.includes('-loop 0'), 'comando GIF errato: ' + cmd);
    },
  });
}
