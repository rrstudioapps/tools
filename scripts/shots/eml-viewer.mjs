// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di eml-viewer: un messaggio ostile non deve eseguire né chiedere nulla.
export default async function ({ shot, expectValue, must }) {
  await shot('eml-viewer.png', {
    width: 1280,
    dark: false,
    path: '/eml-viewer/',
    setup: async (page) => {
      const remote = [];
      page.on('request', (r) => {
        if (r.url().includes('tracker.example')) remote.push(r.url());
      });
      const eml = [
        'Received: from mx.example.org (mx.example.org [203.0.113.7]) by in.example.com with ESMTPS; Thu, 5 Mar 2026 10:00:05 +0100',
        'Authentication-Results: in.example.com; spf=pass smtp.mailfrom=example.org; dkim=pass header.d=example.org; dmarc=pass header.from=example.org',
        'From: =?utf-8?Q?Ada_Rossi?= <ada@example.org>',
        'To: bruno@example.com',
        'Subject: =?utf-8?Q?Relazione_di_marzo_=C3=A8_pronta?=',
        'Date: Thu, 5 Mar 2026 10:00:00 +0100',
        'MIME-Version: 1.0',
        'Content-Type: multipart/mixed; boundary=a',
        '',
        '--a',
        'Content-Type: text/html; charset=utf-8',
        '',
        '<meta http-equiv="refresh" content="0;url=https://tracker.example/r"><link rel="preconnect" href="https://tracker.example">',
        '<h2 style="background:url(https://tracker.example/bg.png)">Ciao Bruno</h2><p>trovi in allegato la relazione.</p>',
        '<img src="https://tracker.example/p.gif" alt=""><script>fetch("https://tracker.example/s")</script>',
        '<p><a href="https://tracker.example/login">Apri il documento</a></p>',
        '--a',
        'Content-Type: text/plain; name="relazione.txt"',
        'Content-Disposition: attachment; filename="relazione.txt"',
        '',
        'Vendite in crescita.',
        '--a--',
        '',
      ].join('\r\n');
      await page.setInputFiles('app-file-drop input[type=file]', { name: 'relazione.eml', mimeType: 'message/rfc822', buffer: Buffer.from(eml) });
      await expectValue(page, '[data-testid=eml-subject]', 'Relazione di marzo è pronta', 'oggetto');
      await expectValue(page, '[data-testid=eml-from]', 'Ada Rossi <ada@example.org>', 'mittente');
      // meta refresh, preconnect, url() nello stile, immagine (lo script si toglie senza src)
      await expectValue(page, '[data-testid=eml-blocked]', 'Risorse remote bloccate: 4', 'contatore');
      await expectValue(page, '[data-testid=eml-att-name]', 'relazione.txt', 'allegato');
      await page.frameLocator('[data-testid=eml-frame]').getByText('Ciao Bruno').waitFor();
      await page.frameLocator('[data-testid=eml-frame]').getByText('Apri il documento').click();
      await page.waitForTimeout(500);
      must((await page.frameLocator('[data-testid=eml-frame]').getByText('Ciao Bruno').count()) === 1, 'il riquadro ha navigato');
      must(remote.length === 0, 'richieste remote: ' + remote.join(', '));
    },
  });
}
