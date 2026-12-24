// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di weekly-timetable.
export default async function ({ shot, expectValue }) {
  await shot('weekly-timetable.png', {
    width: 1280,
    dark: false,
    path: '/weekly-timetable/',
    setup: async (page) => {
      await page.fill('#wtt-name-0', 'Matematica');
      await page.fill('#wtt-teacher-0', 'Prof.ssa Rossi');
      await page.fill('#wtt-room-0', 'Aula 12');
      await page.getByTestId('wtt-add-subject').click();
      await page.fill('#wtt-name-1', 'Storia');
      await page.fill('#wtt-teacher-1', 'Prof. Bianchi');
      await page.fill('#wtt-title', 'Classe 3ª B');
      for (const [row, day, label] of [[0, 0, 'Matematica'], [1, 0, 'Storia'], [0, 1, 'Storia'], [2, 2, 'Matematica'], [4, 3, 'Matematica'], [5, 4, 'Storia']]) {
        await page.selectOption(`[data-testid=wtt-cell-${row}-${day}]`, { label });
      }
      await expectValue(page, '[data-testid=wtt-table] tbody tr:nth-child(1) td:nth-child(2) small', 'Prof.ssa Rossi', 'docente nella casella');
      if (!(await page.getByTestId('wtt-ics').isDisabled())) throw new Error('ICS attivo senza data di partenza');
      await page.fill('#wtt-from', '2026-09-14');
      await page.waitForSelector('[data-testid=wtt-ics]:not([disabled])');
      await page.waitForTimeout(200);
    },
  });
}
