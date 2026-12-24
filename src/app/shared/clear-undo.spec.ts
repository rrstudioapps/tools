// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { lostFields, restoreFields, snapshotFields } from './clear-undo';

describe('annulla dopo «Cancella»', () => {
  let root: HTMLElement;
  const el = (id: string) => root.querySelector<HTMLInputElement>('#' + id)!;

  beforeEach(() => {
    document.body.innerHTML = `<main>
      <textarea id="testo"></textarea><input id="nome"><input id="vuoto" type="text">
      <textarea id="risultato" readonly></textarea><input id="spento" disabled><input id="scelta" type="checkbox" value="1" checked>
    </main>`;
    root = document.querySelector('main')!;
    for (const id of ['testo', 'nome', 'risultato', 'spento']) el(id).value = 'dato ' + id;
  });

  it('prende nota solo dei campi scrivibili con del contenuto', () => {
    expect(snapshotFields(root).map((f) => f.el.id)).toEqual(['testo', 'nome']);
  });

  it('trova i campi svuotati e nient\'altro', () => {
    const before = snapshotFields(root);
    expect(lostFields(before)).toEqual([]);
    el('testo').value = '';
    expect(lostFields(before)?.map((f) => f.el.id)).toEqual(['testo']);
  });

  it('non propone nulla se un campo è stato tolto dalla pagina', () => {
    const before = snapshotFields(root);
    el('nome').remove();
    expect(lostFields(before)).toBeNull();
  });

  it('riscrive i valori e avvisa lo strumento con input e change', () => {
    const before = snapshotFields(root);
    const events: string[] = [];
    for (const type of ['input', 'change']) root.addEventListener(type, (e) => events.push(type + ':' + (e.target as HTMLElement).id));
    el('testo').value = '';
    restoreFields(before);
    expect(el('testo').value).toBe('dato testo');
    expect(events).toEqual(['input:testo', 'change:testo']);
  });
});
