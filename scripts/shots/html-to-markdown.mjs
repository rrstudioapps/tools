// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di html-to-markdown: titolo, elenco annidato e tabella convertiti.
export default async function ({ shot, expectValue }) {
  await shot('html-to-markdown.png', {
    width: 1280,
    dark: false,
    path: '/html-to-markdown/',
    setup: async (page) => {
      const html = [
        '<h1>Verbale</h1>',
        '<p>Riunione del <strong>gruppo</strong>: <a href="https://example.org/ordine">ordine del giorno</a>.</p>',
        '<ul><li>Bilancio<ul><li>entrate</li></ul></li><li>Calendario</li></ul>',
        '<table><tr><th>Voce</th><th align="right">Euro</th></tr><tr><td>Sede</td><td align="right">120</td></tr></table>',
      ].join('\n');
      await page.fill('#h2m-input', html);
      const expected =
        '# Verbale\n\nRiunione del **gruppo**: [ordine del giorno](https://example.org/ordine).\n\n' +
        '- Bilancio\n  - entrate\n- Calendario\n\n| Voce | Euro |\n| --- | ---: |\n| Sede | 120 |'; // expectValue toglie l'a capo finale
      await expectValue(page, '#h2m-output', expected, 'Markdown');
      await page.waitForSelector('[data-testid=h2m-stats]');
    },
  });
}
