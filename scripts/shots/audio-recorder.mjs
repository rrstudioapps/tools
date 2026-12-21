// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di audio-recorder.
export default async function ({ shot, expectValue }) {
  await shot('audio-recorder.png', {
    width: 1280,
    dark: false,
    path: '/audio-recorder/',
    setup: async (page) => {
      const text = (id) => page.getByTestId(id).innerText();
      const has = async (sel, re, what) => {
        await page.waitForFunction(([s, src, fl]) => new RegExp(src, fl).test(document.querySelector(s)?.textContent ?? ''), [sel, re.source, re.flags], { timeout: 5000 }).catch(() => {});
        const got = (await page.locator(sel).first().textContent().catch(() => '')) ?? '';
        if (!re.test(got)) throw new Error(what + ': atteso ' + re + ', trovato «' + got.trim() + '»');
      };
      // stato iniziale
      await expectValue(page, '[data-testid=arec-time]', '0:00', 'durata iniziale');
      await has('[data-testid=arec-status]', /pronto/i, 'stato iniziale');
      if ((await page.getByTestId('arec-pause').count()) !== 0) throw new Error('arec: Pausa visibile prima di registrare');
      if ((await page.getByTestId('arec-player').count()) !== 0) throw new Error('arec: anteprima visibile prima di registrare');
      // microfono finto: stream da AudioContext, con modalità per simulare permesso negato e assenza di dispositivo
      await page.evaluate(() => {
        window.__arec = 'denied';
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: {
            getUserMedia: async () => {
              if (window.__arec === 'denied') throw new DOMException('negato', 'NotAllowedError');
              if (window.__arec === 'none') throw new DOMException('assente', 'NotFoundError');
              const ac = new AudioContext();
              await ac.resume();
              const dest = ac.createMediaStreamDestination();
              const osc = ac.createOscillator();
              osc.connect(dest);
              osc.start();
              return dest.stream;
            },
            enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'fake-1', label: 'Microfono di prova' }],
            addEventListener() {},
            removeEventListener() {},
          },
        });
      });
      await page.getByTestId('arec-start').click();
      await has('[data-testid=arec-error]', /permesso/i, 'errore di permesso negato');
      await page.evaluate(() => { window.__arec = 'none'; });
      await page.getByTestId('arec-start').click();
      await has('[data-testid=arec-error]', /nessun microfono/i, 'errore di microfono assente');
      await has('[data-testid=arec-status]', /pronto/i, 'dopo gli errori resta pronto');
      // registrazione riuscita: avvia, pausa, riprendi, ferma
      await page.evaluate(() => { window.__arec = 'ok'; });
      await page.getByTestId('arec-start').click();
      await has('[data-testid=arec-status]', /in registrazione/i, 'stato in registrazione');
      if ((await page.getByTestId('arec-error').count()) !== 0) throw new Error('arec: errore ancora visibile durante la registrazione');
      await page.getByTestId('arec-pause').click();
      await has('[data-testid=arec-status]', /in pausa/i, 'stato in pausa');
      await page.getByTestId('arec-pause').click();
      await has('[data-testid=arec-status]', /in registrazione/i, 'ripresa');
      await page.waitForTimeout(1300);
      await page.getByTestId('arec-stop').click();
      await page.waitForSelector('[data-testid=arec-player]');
      await has('[data-testid=arec-status]', /finita/i, 'stato finale');
      const info = await text('arec-info');
      if (!/Durata 0:0[1-4]/.test(info)) throw new Error('arec: durata inattesa: ' + info);
      if (!(await page.getByTestId('arec-download').isEnabled())) throw new Error('arec: download non attivo');
    },
  });
}
