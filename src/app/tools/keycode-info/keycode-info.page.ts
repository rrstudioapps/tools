// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { addToHistory, combo, describeKey, infoJson, locationName, snippets, type HistoryRow, type KeyInfo } from './keycode-info';
import { KCI_DICTIONARIES } from './keycode-info.i18n';
import { SHARE_SCHEMA } from './keycode-info.share';

@Component({
  selector: 'app-keycode-info',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './keycode-info.page.html',
  styleUrl: './keycode-info.page.scss',
})
export class KeycodeInfoPage {
  protected readonly i18n = inject(I18nService);

  protected readonly block = signal(true);
  protected readonly info = signal<KeyInfo | null>(null);
  protected readonly history = signal<HistoryRow[]>([]);
  private readonly held = signal<ReadonlyMap<string, string>>(new Map());

  protected readonly pressed = computed(() => [...this.held().values()]);
  protected readonly combo = computed(() => {
    const i = this.info();
    return i ? combo(i) : '';
  });
  protected readonly json = computed(() => {
    const i = this.info();
    return i ? infoJson(i) : '';
  });
  protected readonly snippets = computed(() => {
    const i = this.info();
    return i ? snippets(i) : [];
  });
  protected readonly rows = computed(() => {
    const i = this.info();
    if (!i) return [];
    const t = (k: string) => this.i18n.t(k);
    const yesNo = (v: boolean) => t(v ? 'kci.yes' : 'kci.no');
    const mods = [i.ctrl && 'Ctrl', i.alt && 'Alt', i.shift && 'Shift', i.meta && 'Meta', i.altGraph && 'AltGraph', i.capsLock && 'CapsLock', i.numLock && 'NumLock']
      .filter(Boolean)
      .join(', ');
    return [
      { id: 'key', name: 'key', value: i.key === ' ' ? `" " ${t('kci.space')}` : i.key },
      { id: 'code', name: 'code', value: i.code || '—' },
      { id: 'keycode', name: `keyCode ${t('kci.deprecated')}`, value: String(i.keyCode) },
      { id: 'which', name: `which ${t('kci.deprecated')}`, value: String(i.which) },
      { id: 'location', name: t('kci.location'), value: `${i.location} (${t('kci.location.' + locationName(i.location))})` },
      { id: 'mods', name: t('kci.mods'), value: mods || t('kci.mods.none') },
      { id: 'repeat', name: t('kci.repeat'), value: yesNo(i.repeat) },
      { id: 'composing', name: t('kci.composing'), value: yesNo(i.composing) },
    ];
  });
  protected readonly historyRows = computed(() => this.history().map((r) => ({ n: r.n, combo: combo(r.info), code: r.info.code || '—', keyCode: r.info.keyCode })));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ block: this.block() });
  protected restoreShared(data: ShareData): void {
    if (typeof data['block'] === 'boolean') this.block.set(data['block']);
  }

  constructor() {
    this.i18n.register(KCI_DICTIONARIES);
  }

  protected onKeyDown(e: KeyboardEvent): void {
    this.swallow(e);
    this.record(e);
    this.held.update((m) => new Map(m).set(e.code || e.key, e.key === ' ' ? 'Space' : e.key));
  }

  protected onKeyUp(e: KeyboardEvent): void {
    this.swallow(e);
    // alcuni sistemi inviano per Stamp solo il rilascio
    if (e.key === 'PrintScreen') this.record(e);
    this.held.update((m) => {
      // su macOS con Meta premuto i rilasci degli altri tasti non arrivano: si svuota tutto
      if (e.key === 'Meta') return new Map();
      const next = new Map(m);
      next.delete(e.code || e.key);
      return next;
    });
  }

  protected release(): void {
    this.held.set(new Map());
  }

  protected clear(): void {
    this.info.set(null);
    this.history.set([]);
    this.release();
  }

  private record(e: KeyboardEvent): void {
    const info = describeKey(e);
    this.info.set(info);
    this.history.update((h) => addToHistory(h, info));
  }

  /** Con il blocco attivo il tasto non arriva al browser né alle scorciatoie del sito; Tab resta sempre libero. */
  private swallow(e: KeyboardEvent): void {
    if (!this.block() || e.key === 'Tab') return;
    e.preventDefault();
    e.stopPropagation();
  }
}
