// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di systemd-unit-generator.
export default async function ({ shot, expectValue, must }) {
  await shot('systemd-unit-generator.png', {
    width: 1280,
    dark: false,
    path: '/systemd-unit-generator/',
    setup: async (page) => {
      await page.fill('#sdu-name', 'backup');
      await page.fill('#sdu-exec', '/usr/local/bin/backup.sh --quiet');
      await page.fill('#sdu-desc', 'Copia di sicurezza notturna');
      await page.fill('#sdu-user', 'backup');
      await page.selectOption('#sdu-type', 'oneshot');
      // oneshot non ammette il riavvio «sempre»
      await page.selectOption('#sdu-restart', 'always');
      await page.waitForSelector('[data-testid=sdu-error]');
      await page.selectOption('#sdu-restart', 'no');
      await page.getByTestId('sdu-timer').check();
      await page.fill('#sdu-calendar', '*-*-* 03:00');
      await page.waitForSelector('[data-testid=sdu-timer-out]');
      await page.waitForTimeout(150);
      const service = await page.getByTestId('sdu-service').innerText();
      must(service.includes('ExecStart=/usr/local/bin/backup.sh --quiet'), 'ExecStart mancante: ' + service);
      must(!service.includes('[Install]'), 'con il timer il servizio non ha [Install]');
      const timer = await page.getByTestId('sdu-timer-out').innerText();
      must(timer.includes('OnCalendar=*-*-* 03:00') && timer.includes('WantedBy=timers.target'), 'timer errato: ' + timer);
      const commands = await page.getByTestId('sdu-commands').innerText();
      must(commands.includes('sudo systemctl enable --now backup.timer'), 'comandi errati: ' + commands);
      await expectValue(page, '#sdu-calendar', '*-*-* 03:00', 'calendario');
    },
  });
}
