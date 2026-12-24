// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('conventional-commit.png', {
    width: 1280,
    dark: false,
    path: '/conventional-commit/',
    setup: async (page) => {
      await page.fill('#cvc-scope', 'auth');
      await page.fill('#cvc-description', 'aggiunge l’accesso con passkey');
      await page.check('[data-testid=cvc-breaking]');
      await page.fill('#cvc-breaking-text', 'l’accesso con password non esiste più');
      await page.fill('#cvc-footers', 'Refs: #123');
      await page.fill('#cvc-version', '1.4.2');
      await expectValue(page, '[data-testid=cvc-verdict]', 'Conforme a Conventional Commits 1.0.0', 'esito');
      await expectValue(page, '[data-testid=cvc-next]', 'Versione successiva: 2.0.0', 'versione');
      await expectValue(page, '[data-testid=cvc-preview]', 'feat(auth)!: aggiunge l’accesso con passkey\n\nBREAKING CHANGE: l’accesso con password non esiste più\nRefs: #123', 'messaggio');
    },
  });
}
