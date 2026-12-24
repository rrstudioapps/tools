// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { I18nService } from '../core/i18n/i18n.service';
import { lostFields, restoreFields, snapshotFields } from './clear-undo';
import {
  SHORTCUT_ACTIONS,
  ShortcutAction,
  altShortcutKeys,
  ariaKeyShortcuts,
  findTarget,
  isTypingTarget,
  markedButtons,
  matchShortcut,
  shortcutKeys,
} from './shortcuts';

/** Quanto resta visibile il messaggio e quanto vale la conferma di "Pulisci" (ms). */
const MESSAGE_MS = 2500;
const CONFIRM_MS = 4000;
/** Quanto resta disponibile «Annulla» dopo aver cancellato (ms). */
const UNDO_MS = 10_000;

/** Stato completo dello strumento: lo fornisce «Copia link» quando il link contiene tutto il contenuto. */
export interface StateSource {
  read(): string | null;
  restore(state: string): void;
}

/**
 * Scorciatoie da tastiera dello strumento corrente (vedi shortcuts.ts). Va fornito dalla cornice `tool-frame`,
 * che gli passa il proprio elemento: i pulsanti marcati si cercano solo lì dentro. Il feedback sta in `message`
 * (da mostrare in una regione aria-live) e il pannello di aiuto si apre con `helpOpen`.
 */
@Injectable()
export class ShortcutsService {
  private readonly i18n = inject(I18nService);
  private readonly destroyRef = inject(DestroyRef);
  readonly message = signal('');
  readonly helpOpen = signal(false);
  /** Riporta i dati appena cancellati; null se non c'è niente da annullare. */
  readonly undo = signal<(() => void) | null>(null);
  private source: StateSource | null = null;
  /** Seconda parte di un «Annulla» appena premuto, finché non è conclusa. */
  private finishUndo: (() => void) | null = null;
  /** Mac (⌘, ⌥, ⇧) o altro: decide come si mostrano i tasti. */
  readonly mac = signal(false);
  private root: HTMLElement | null = null;
  private msgTimer: ReturnType<typeof setTimeout> | undefined;
  private clearArmedAt = 0;
  private observer: MutationObserver | undefined;
  private scanPending = false;

  /** Da chiamare nel browser, dopo il primo render della cornice. */
  attach(root: HTMLElement): void {
    this.root = root;
    this.mac.set(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    const onKey = (e: KeyboardEvent) => this.onKey(e);
    document.addEventListener('keydown', onKey);
    // «Cancella» (clic o scorciatoia): in cattura, cioè prima che lo strumento svuoti i dati
    const onClear = (e: Event) => {
      if ((e.target as Element | null)?.closest?.('[data-shortcut=clear]')) this.watchClear();
    };
    root.addEventListener('click', onClear, true);
    // chi ricomincia a scrivere non vuole più tornare indietro
    const onInput = (e: Event) => {
      if (e.isTrusted && this.undo()) this.dismissUndo();
    };
    root.addEventListener('input', onInput);
    // aria-keyshortcuts sui pulsanti marcati, anche quelli che compaiono dopo (risultati, schede)
    this.observer = new MutationObserver(() => this.scheduleScan());
    this.observer.observe(root, { childList: true, subtree: true });
    this.scan();
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('keydown', onKey);
      root.removeEventListener('click', onClear, true);
      root.removeEventListener('input', onInput);
      this.observer?.disconnect();
      clearTimeout(this.msgTimer);
    });
  }

  /** Azioni disponibili ora nello strumento (almeno un pulsante marcato), con i tasti da mostrare. */
  available(): { action: ShortcutAction; keys: string[]; alt: string[] | null }[] {
    if (!this.root) return [];
    return SHORTCUT_ACTIONS.filter((a) => markedButtons(this.root!, a).length > 0).map((action) => ({ action, keys: this.keys(action), alt: altShortcutKeys(action, this.mac(), { shift: this.i18n.t('shortcuts.key.shift') }) }));
  }

  keys(action: ShortcutAction): string[] {
    return shortcutKeys(action, this.mac(), { enter: this.i18n.t('shortcuts.key.enter'), shift: this.i18n.t('shortcuts.key.shift') });
  }

  openHelp(): void {
    this.helpOpen.set(true);
  }

  private onKey(e: KeyboardEvent): void {
    // niente mentre un pannello modale è aperto (aiuto, "Usa offline"): gestisce i tasti da sé
    if (e.defaultPrevented || this.helpOpen() || document.querySelector('dialog[open]')) return;
    const m = matchShortcut(e, isTypingTarget(e.target));
    if (!m || !this.root) return;
    if (m.kind === 'help') {
      e.preventDefault();
      this.openHelp();
      return;
    }
    const { present, target } = findTarget(this.root, m.action);
    // lo strumento non ha quell'azione: la combinazione resta al browser
    if (!present) return;
    e.preventDefault();
    if (!target) {
      this.say(this.i18n.t('shortcuts.unavailable'));
      return;
    }
    if (m.action === 'clear' && !this.confirmClear()) return;
    target.click();
    if (m.action === 'send') target.focus();
    // "Copia" si annuncia da sé (pulsante "Copiato"); le altre azioni hanno il loro messaggio
    if (m.action !== 'copy' && m.action !== 'next' && m.action !== 'prev') this.say(this.i18n.t('shortcuts.done.' + m.action));
  }

  /** Pulisci cancella dei dati: alla prima pressione chiede conferma (annunciata), alla seconda entro 4 s procede. */
  private confirmClear(): boolean {
    const now = Date.now();
    if (now - this.clearArmedAt <= CONFIRM_MS) {
      this.clearArmedAt = 0;
      return true;
    }
    this.clearArmedAt = now;
    this.say(this.i18n.t('shortcuts.confirmClear', { keys: this.keys('clear').join('+') }), CONFIRM_MS);
    return false;
  }

  /** Registra lo stato completo dello strumento (null quando il componente se ne va). */
  setStateSource(source: StateSource | null): void {
    this.source = source;
  }

  /** Prima della cancellazione prende nota dei dati; subito dopo, se qualcosa è andato perso, propone «Annulla». */
  private watchClear(): void {
    if (!this.root) return;
    // un ripristino ancora a metà riscriverebbe i dati dopo questa cancellazione: si conclude prima
    this.finishUndo?.();
    const source = this.source;
    const state = source?.read() ?? null;
    const fields = snapshotFields(this.root);
    setTimeout(() => {
      const lost = lostFields(fields);
      const stateLost = state !== null && source === this.source && source?.read() !== state;
      if (!stateLost && !lost?.length) return;
      this.say(this.i18n.t(stateLost ? 'shortcuts.done.clear' : 'shortcuts.undo.text'), UNDO_MS);
      this.undo.set(() => {
        this.dismissUndo();
        if (stateLost) source!.restore(state);
        // dopo il ripristino restano da riscrivere solo i campi che il link non porta
        this.finishUndo = () => {
          this.finishUndo = null;
          restoreFields(fields);
          this.say(this.i18n.t('shortcuts.undo.done'));
        };
        setTimeout(() => this.finishUndo?.(), 60);
      });
    }, 60);
  }

  private dismissUndo(): void {
    this.undo.set(null);
    this.message.set('');
    clearTimeout(this.msgTimer);
  }

  say(text: string, ms = MESSAGE_MS): void {
    this.undo.set(null);
    this.message.set(text);
    clearTimeout(this.msgTimer);
    this.msgTimer = setTimeout(() => this.dismissUndo(), ms);
  }

  private scheduleScan(): void {
    if (this.scanPending) return;
    this.scanPending = true;
    queueMicrotask(() => {
      this.scanPending = false;
      this.scan();
    });
  }

  private scan(): void {
    if (!this.root) return;
    for (const action of SHORTCUT_ACTIONS) {
      for (const el of markedButtons(this.root, action)) {
        if (!el.hasAttribute('aria-keyshortcuts')) el.setAttribute('aria-keyshortcuts', ariaKeyShortcuts(action));
      }
    }
  }
}
