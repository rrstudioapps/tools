// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('graphql-formatter.png', {
    width: 1280,
    dark: false,
    path: '/graphql-formatter/',
    setup: async (page) => {
      // errore di sintassi: riga e colonna
      await page.fill('#gql-in', '{\n  a(\n}');
      await expectValue(page, '[data-testid=gql-status]', 'Riga 3, colonna 1: atteso un nome, trovato «}».', 'errore');
      await page.fill('#gql-in', '{a{b}}');
      await expectValue(page, '#gql-out', '{\n  a {\n    b\n  }\n}', 'formattazione');
      await page.getByTestId('gql-sample-query').click();
      await expectValue(page, '[data-testid=gql-status]', 'Sintassi corretta · operazioni: 1 · frammenti: 1 · definizioni di schema: 0', 'stato');
      await page.waitForFunction(() => document.querySelector('#gql-out')?.value.startsWith('query Orders($customer: ID!, $limit: Int = 10) {\n'));
    },
  });
}
