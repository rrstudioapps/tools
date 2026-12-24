// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, afterNextRender, computed, inject, signal, viewChild,
} from '@angular/core';
import { ActivatedRoute, type CanDeactivateFn } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  LIMITS, closableSet, matchWinner, parsePoints, replay, resultText, setWinner, standings, type GameEvent, type Rules, type Winning,
} from './scoreboard';
import { SCB_DICTIONARIES } from './scoreboard.i18n';
import { SHARE_SCHEMA } from './scoreboard.share';

type Entry = 'tap' | 'round';
const HISTORY_ROWS = 50;

@Component({
  selector: 'app-scoreboard',
  imports: [CopyButton, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './scoreboard.page.html',
  styleUrl: './scoreboard.page.scss',
  host: {
    '(window:beforeunload)': 'onUnload($event)',
    '(document:fullscreenchange)': 'onFullscreen()',
  },
})
export class ScoreboardPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly playerCounts = Array.from({ length: LIMITS.players[1] - 1 }, (_, i) => i + LIMITS.players[0]);
  protected readonly steps = [1, 2, 3, 5, 10, 25, 50, 100];
  protected readonly maxName = LIMITS.name;

  /** Nomi scritti dall'utente; «» = nome predefinito. */
  protected readonly typed = signal<string[]>(['', '']);
  protected readonly names = computed(() => this.typed().map((n, i) => n.trim() || this.i18n.t('scb.default', { n: i + 1 })));
  protected readonly entry = signal<Entry>('tap');
  protected readonly entries = computed<SegmentOption<Entry>[]>(() =>
    (['tap', 'round'] as const).map((value) => ({ value, label: this.i18n.t('scb.entry.' + value) })),
  );
  protected readonly step = signal(1);
  protected readonly winning = signal<Winning>('high');
  protected readonly targetText = signal('0');
  protected readonly twoAhead = signal(false);
  protected readonly setsText = signal('1');

  private readonly number = (text: string, [min, max]: readonly [number, number]) =>
    /^\d{1,7}$/.test(text.trim()) && +text >= min && +text <= max ? +text : null;
  protected readonly rulesError = computed(() => this.number(this.targetText(), LIMITS.target) === null || this.number(this.setsText(), LIMITS.sets) === null);
  protected readonly rules = computed<Rules>(() => ({
    winning: this.winning(),
    target: this.number(this.targetText(), LIMITS.target) ?? 0,
    twoAhead: this.twoAhead(),
    sets: this.number(this.setsText(), LIMITS.sets) ?? 1,
  }));

  protected readonly events = signal<GameEvent[]>([]);
  protected readonly state = computed(() => replay(this.events(), this.typed().length));
  protected readonly champion = computed(() => matchWinner(this.state(), this.rules()));
  protected readonly setDone = computed(() => setWinner(this.state().scores, this.rules()));
  protected readonly closable = computed(() => closableSet(this.events(), this.state(), this.rules()));
  /** Con il set o la partita decisi non si aggiungono altri punti (si può togliere o annullare). */
  protected readonly frozen = computed(() => this.champion() !== null || this.setDone() !== null);
  protected readonly leaders = computed(() => {
    if (this.events().length === 0) return new Set<number>();
    const list = standings(this.state(), this.winning());
    return new Set(list.filter((s) => s.rank === 1 && list.some((o) => o.rank > 1)).map((s) => s.player));
  });
  protected readonly announcement = computed(() => {
    const champion = this.champion();
    if (champion !== null) return this.i18n.t('scb.win.match', { name: this.names()[champion] });
    const set = this.setDone();
    return set === null ? '' : this.i18n.t('scb.win.set', { name: this.names()[set] });
  });
  protected readonly summary = computed(() =>
    resultText(this.state(), this.names(), this.rules(), { points: this.i18n.t('scb.points'), sets: this.i18n.t('scb.sets') }),
  );

  // --- turno ---
  protected readonly roundTexts = signal<string[]>(['', '']);
  protected readonly roundValues = computed(() => this.roundTexts().map(parsePoints));
  protected readonly roundInvalid = computed(() => this.roundValues().includes(null));
  protected readonly roundEmpty = computed(() => this.roundTexts().every((t) => t.trim() === ''));
  protected readonly maxPoints = LIMITS.points;
  protected readonly roundNumber = computed(() => this.events().filter((e) => e.kind === 'round').length + 1);

  protected readonly history = computed(() => {
    const events = this.events();
    const names = this.names();
    const rows = events.map((e, i) => ({
      n: i + 1,
      set: e.kind === 'set' ? this.i18n.t('scb.history.set', { name: names[e.winner] }) : '',
      values: names.map((_, p) => (e.kind === 'round' ? signed(e.values[p] ?? 0) : e.kind === 'points' && e.player === p ? signed(e.value) : '')),
    }));
    return rows.slice(-HISTORY_ROWS).reverse();
  });
  protected readonly historyRows = HISTORY_ROWS;

  // --- schermo intero ---
  private readonly board = viewChild<ElementRef<HTMLElement>>('board');
  protected readonly canFullscreen = signal(false);
  protected readonly full = signal(false);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    names: this.typed().map((n) => n.slice(0, LIMITS.name)),
    winning: this.winning(),
    target: this.rules().target,
    twoAhead: this.twoAhead(),
    sets: this.rules().sets,
    entry: this.entry(),
    step: this.step(),
  });

  constructor() {
    this.i18n.register(SCB_DICTIONARIES);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => this.canFullscreen.set(document.fullscreenEnabled === true));
    // beforeunload non scatta quando si cambia pagina dentro il sito: lì chiede conferma la rotta
    const config = inject(ActivatedRoute, { optional: true })?.routeConfig;
    if (config && this.browser) {
      const previous = config.canDeactivate;
      const guard: CanDeactivateFn<unknown> = () => this.events().length === 0 || window.confirm(this.i18n.t('scb.leave'));
      config.canDeactivate = [...(previous ?? []), guard];
      destroyRef.onDestroy(() => (config.canDeactivate = previous));
    }
    destroyRef.onDestroy(() => {
      if (this.browser && this.full() && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    });
  }

  protected restoreShared(d: ShareData): void {
    const names = d['names'];
    // a partita iniziata il link non cambia il numero di giocatori
    if (Array.isArray(names) && names.length >= LIMITS.players[0] && this.events().length === 0) {
      this.typed.set(names);
      this.roundTexts.set(names.map(() => ''));
    }
    if (d['winning'] === 'high' || d['winning'] === 'low') this.winning.set(d['winning']);
    if (typeof d['target'] === 'number') this.targetText.set(String(d['target']));
    if (typeof d['twoAhead'] === 'boolean') this.twoAhead.set(d['twoAhead']);
    if (typeof d['sets'] === 'number') this.setsText.set(String(d['sets']));
    if (d['entry'] === 'tap' || d['entry'] === 'round') this.entry.set(d['entry']);
    if (typeof d['step'] === 'number') this.step.set(d['step']);
  }

  protected setPlayers(n: number): void {
    if (this.events().length > 0) return;
    const resize = (list: string[]) => Array.from({ length: n }, (_, i) => list[i] ?? '');
    this.typed.update(resize);
    this.roundTexts.update(resize);
  }

  protected rename(i: number, value: string): void {
    this.typed.update((list) => list.map((n, j) => (j === i ? value : n)));
  }

  private push(event: GameEvent): void {
    if (this.events().length < LIMITS.events) this.events.update((list) => [...list, event]);
  }

  protected add(player: number, value: number): void {
    if (value > 0 && this.frozen()) return;
    this.push({ kind: 'points', player, value });
  }

  protected setRound(i: number, value: string): void {
    this.roundTexts.update((list) => list.map((t, j) => (j === i ? value : t)));
  }

  protected addRound(event?: Event): void {
    event?.preventDefault();
    if (this.roundInvalid() || this.roundEmpty() || this.frozen()) return;
    this.push({ kind: 'round', values: this.roundValues().map((v) => v ?? 0) });
    this.roundTexts.update((list) => list.map(() => ''));
  }

  protected closeSet(): void {
    const winner = this.closable();
    if (winner !== null) this.push({ kind: 'set', winner });
  }

  protected undo(): void {
    this.events.update((list) => list.slice(0, -1));
  }

  protected reset(): void {
    if (this.events().length > 0 && !window.confirm(this.i18n.t('scb.reset.confirm'))) return;
    this.events.set([]);
    this.roundTexts.update((list) => list.map(() => ''));
  }

  protected async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await this.board()?.nativeElement.requestFullscreen();
    } catch {
      /* negato dal browser: si resta nella pagina */
    }
  }

  protected onFullscreen(): void {
    this.full.set(document.fullscreenElement === this.board()?.nativeElement);
  }

  protected onUnload(e: Event): void {
    if (this.events().length > 0) e.preventDefault();
  }
}

const signed = (v: number) => (v > 0 ? `+${v}` : String(v));
