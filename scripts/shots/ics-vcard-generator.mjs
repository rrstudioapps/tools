// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di ics-vcard-generator.
export default async function ({ shot }) {
  await shot('ics-vcard-generator.png', {
    width: 1280,
    dark: false,
    path: '/ics-vcard-generator/',
    setup: async (page) => {
      // DTSTAMP legge l'ora corrente: la si fissa perché lo screenshot sia sempre uguale
      await page.clock.setFixedTime(new Date('2026-12-07T10:00:00Z'));
      const outText = async () => (await page.getByTestId('ics-output').innerText()).replace(/\r/g, '');
      const waitOut = async (needle) => {
        await page.waitForFunction(`(document.querySelector('[data-testid=ics-output]')?.textContent ?? '').includes(${JSON.stringify(needle)})`, null, { timeout: 5000 }).catch(() => {});
        const t = await outText();
        if (!t.includes(needle)) throw new Error('nel testo manca «' + needle + '»: ' + t.slice(0, 300));
      };
      // contatto
      await page.getByRole('button', { name: 'Contatto (.vcf)', exact: true }).click();
      await page.fill('#ics-given', 'Mario');
      await page.fill('#ics-family', 'Rossi');
      await page.fill('#ics-org', 'Rossi, Bianchi & C.');
      await page.fill('#ics-phone-0', '+39 333 1234567');
      await page.fill('#ics-email-0', 'mario@example.com');
      await waitOut('FN:Mario Rossi');
      await waitOut('ORG:Rossi\\, Bianchi & C.');
      await waitOut('TEL;TYPE=CELL:+39 333 1234567');
      await page.fill('#ics-email-0', 'non-valida');
      await page.waitForSelector('[data-testid=ics-error]');
      await page.fill('#ics-email-0', 'mario@example.com');
      // evento
      await page.getByRole('button', { name: 'Evento (.ics)', exact: true }).click();
      await page.fill('#ics-title', 'Riunione di progetto');
      await page.fill('#ics-location', 'Sala 2, Via Roma 1');
      await page.fill('#ics-start-date', '2026-03-05');
      await page.fill('#ics-start-time', '10:00');
      await page.fill('#ics-end-time', '11:30');
      await page.selectOption('#ics-zone', 'Europe/Rome');
      await page.selectOption('#ics-reminder', '15');
      await page.selectOption('#ics-freq', 'WEEKLY');
      await waitOut('DTSTART;TZID=Europe/Rome:20260305T100000');
      await waitOut('DTEND;TZID=Europe/Rome:20260305T113000');
      await waitOut('LOCATION:Sala 2\\, Via Roma 1');
      await waitOut('RRULE:FREQ=WEEKLY');
      await waitOut('TRIGGER:-PT15M');
      await waitOut('DTSTAMP:20261207T100000Z');
      await waitOut('RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU');
      await page.waitForTimeout(200);
    },
  });
}
