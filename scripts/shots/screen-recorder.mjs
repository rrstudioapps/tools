// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di screen-recorder.
export default async function ({ shot, expectValue }) {
  await shot('screen-recorder.png', {
    width: 1280,
    dark: false,
    path: '/screen-recorder/',
    setup: async (page) => {
      const text = (id) => page.getByTestId(id).innerText();
      const has = async (sel, re, what) => {
        await page.waitForFunction(([s, src, fl]) => new RegExp(src, fl).test(document.querySelector(s)?.textContent ?? ''), [sel, re.source, re.flags], { timeout: 5000 }).catch(() => {});
        const got = (await page.locator(sel).first().textContent().catch(() => '')) ?? '';
        if (!re.test(got)) throw new Error(what + ': atteso ' + re + ', trovato «' + got.trim() + '»');
      };
      // stato iniziale: pulsante attivo, avviso sull'audio, nessun errore
      await expectValue(page, '[data-testid=srec-time]', '0:00', 'durata iniziale');
      await has('[data-testid=srec-status]', /pronto/i, 'stato iniziale');
      await has('[data-testid=srec-hint]', /telefon/i, 'avviso su audio e telefoni');
      if ((await page.getByTestId('srec-pause').count()) !== 0) throw new Error('srec: Pausa visibile prima di registrare');
      if (!(await page.getByTestId('srec-start').isEnabled())) throw new Error('srec: Avvia non attivo');
      // schermo finto: canvas.captureStream, con audio solo nella modalità «ok»
      await page.evaluate(() => {
        window.__srec = 'denied';
        Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', {
          configurable: true,
          value: async (opts) => {
            if (window.__srec === 'denied') throw new DOMException('negato', 'NotAllowedError');
            const canvas = document.createElement('canvas');
            canvas.width = 320;
            canvas.height = 180;
            const g = canvas.getContext('2d');
            let n = 0;
            setInterval(() => { g.fillStyle = n++ % 2 ? '#246' : '#ca4'; g.fillRect(0, 0, 320, 180); }, 100);
            const stream = canvas.captureStream(10);
            if (opts && opts.audio && window.__srec === 'ok') {
              const ac = new AudioContext();
              await ac.resume();
              const dest = ac.createMediaStreamDestination();
              const osc = ac.createOscillator();
              osc.connect(dest);
              osc.start();
              dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
            }
            return stream;
          },
        });
      });
      await page.getByTestId('srec-start').click();
      await has('[data-testid=srec-error]', /permesso negato/i, 'errore di permesso negato');
      // senza audio di sistema: si registra comunque, con l'avviso
      await page.evaluate(() => { window.__srec = 'noaudio'; });
      await page.getByTestId('srec-start').click();
      await has('[data-testid=srec-status]', /in registrazione/i, 'stato in registrazione');
      await has('[data-testid=srec-note]', /audio del sistema/i, 'avviso audio mancante');
      if ((await page.getByTestId('srec-error').count()) !== 0) throw new Error('srec: errore visibile durante la registrazione');
      await page.waitForTimeout(600);
      await page.getByTestId('srec-stop').click();
      await page.waitForSelector('[data-testid=srec-player]');
      // registrazione completa: pausa, ripresa, stop
      await page.evaluate(() => { window.__srec = 'ok'; });
      await page.getByTestId('srec-start').click();
      await has('[data-testid=srec-status]', /in registrazione/i, 'seconda registrazione');
      if ((await page.getByTestId('srec-note').count()) !== 0) throw new Error('srec: avviso audio ancora visibile con audio presente');
      await page.getByTestId('srec-pause').click();
      await has('[data-testid=srec-status]', /in pausa/i, 'stato in pausa');
      await page.getByTestId('srec-pause').click();
      await has('[data-testid=srec-status]', /in registrazione/i, 'ripresa');
      await page.waitForTimeout(1300);
      await page.getByTestId('srec-stop').click();
      await page.waitForSelector('[data-testid=srec-player]');
      await has('[data-testid=srec-status]', /finita/i, 'stato finale');
      const info = await text('srec-info');
      if (!/Durata 0:0[1-4]/.test(info)) throw new Error('srec: durata inattesa: ' + info);
      if (!(await page.getByTestId('srec-download').isEnabled())) throw new Error('srec: download non attivo');
    },
  });
}
