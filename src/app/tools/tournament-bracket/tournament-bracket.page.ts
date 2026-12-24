// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrintButton } from '../../shared/print-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  knockout, parseNames, roundRobin, shuffle, standings, toCsv,
  type Format, type NameError, type Scores, type Tie,
} from './tournament-bracket';
import { TBR_DICTIONARIES } from './tournament-bracket.i18n';
import { SHARE_SCHEMA } from './tournament-bracket.share';

/** Torneo creato con il pulsante: i campi si possono cambiare senza toccare i risultati già inseriti. */
interface Tournament {
  names: string[];
  format: Format;
  legs: 1 | 2;
}

@Component({
  selector: 'app-tournament-bracket',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, PrintButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tournament-bracket.page.html',
  styleUrl: './tournament-bracket.page.scss',
})
export class TournamentBracketPage {
  protected readonly i18n = inject(I18nService);

  protected readonly text = signal('');
  protected readonly format = signal<Format>('robin');
  protected readonly legs = signal<1 | 2>(1);
  protected readonly win = signal(3);
  protected readonly formats = computed<SegmentOption<Format>[]>(() => [
    { value: 'robin', label: this.i18n.t('tbr.format.robin') },
    { value: 'knockout', label: this.i18n.t('tbr.format.knockout') },
  ]);

  protected readonly tournament = signal<Tournament | null>(null);
  protected readonly error = signal<NameError | null>(null);
  protected readonly scores = signal<Scores>({});
  private readonly picks = signal<Readonly<Record<string, number | undefined>>>({});

  protected readonly count = computed(() => parseNames(this.text(), this.format()).names.length);

  protected readonly rounds = computed(() => {
    const t = this.tournament();
    return t?.format === 'robin' ? roundRobin(t.names.length, t.legs) : [];
  });
  protected readonly table = computed(() => standings(this.tournament()?.names.length ?? 0, this.rounds(), this.scores(), this.win()));
  protected readonly bracket = computed<Tie[][]>(() => {
    const t = this.tournament();
    return t?.format === 'knockout' ? knockout(t.names.length, this.picks()) : [];
  });
  protected readonly champion = computed(() => this.bracket().at(-1)?.[0].winner ?? null);

  /** Testo copiabile: classifica del girone o tabellone. */
  protected readonly summary = computed(() => {
    const t = this.tournament();
    if (!t) return '';
    if (t.format === 'robin') {
      return this.table()
        .map((r) => `${r.rank}. ${t.names[r.player]} – ${this.i18n.t('tbr.copy.points', { n: r.points, g: r.played })}`)
        .join('\n');
    }
    return this.bracket()
      .map((ties, r) => {
        const lines = ties.filter((tie) => !tie.bye).map((tie) => `${this.name(tie.a)} – ${this.name(tie.b)}${tie.winner === null ? '' : ` → ${this.name(tie.winner)}`}`);
        return [this.roundName(r), ...lines].join('\n');
      })
      .join('\n\n');
  });

  protected readonly printParams = computed(() => {
    const t = this.tournament();
    if (!t) return [];
    return [
      { label: this.i18n.t('tbr.format'), value: this.i18n.t('tbr.format.' + t.format) },
      { label: this.i18n.t('tbr.names'), value: String(t.names.length) },
    ];
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ names: this.text(), format: this.format(), legs: this.legs(), win: this.win() });

  constructor() {
    this.i18n.register(TBR_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const s = data as { names?: string; format?: Format; legs?: number; win?: number };
    if (s.format) this.format.set(s.format);
    if (s.legs === 1 || s.legs === 2) this.legs.set(s.legs);
    if (s.win !== undefined) this.win.set(s.win);
    if (s.names !== undefined) {
      this.text.set(s.names);
      if (s.names.trim()) this.create();
    }
  }

  protected create(): void {
    const { names, error } = parseNames(this.text(), this.format());
    this.error.set(error);
    this.scores.set({});
    this.picks.set({});
    this.tournament.set(error ? null : { names, format: this.format(), legs: this.legs() });
  }

  protected draw(): void {
    const { names } = parseNames(this.text(), this.format());
    this.text.set(shuffle(names).join('\n'));
    if (this.tournament()) this.create();
  }

  protected clear(): void {
    this.text.set('');
    this.error.set(null);
    this.tournament.set(null);
    this.scores.set({});
    this.picks.set({});
  }

  protected setScore(id: string, side: 0 | 1, value: string): void {
    this.scores.update((all) => {
      const pair: [string, string] = [all[id]?.[0] ?? '', all[id]?.[1] ?? ''];
      pair[side] = value;
      return { ...all, [id]: pair };
    });
  }

  protected pick(id: string, player: number | null): void {
    if (player === null) return;
    this.picks.update((p) => ({ ...p, [id]: p[id] === player ? undefined : player }));
  }

  protected name(player: number | null): string {
    return player === null ? this.i18n.t('tbr.tbd') : (this.tournament()?.names[player] ?? '');
  }

  protected roundName(index: number): string {
    const left = this.bracket().length - index;
    if (left === 1) return this.i18n.t('tbr.round.final');
    if (left === 2) return this.i18n.t('tbr.round.semi');
    if (left === 3) return this.i18n.t('tbr.round.quarter');
    return this.i18n.t('tbr.round.of', { n: 2 ** left });
  }

  protected downloadCsv(): void {
    const t = this.tournament();
    if (!t) return;
    const head = (key: string) => this.i18n.t('tbr.csv.' + key);
    const score = (id: string, side: 0 | 1) => this.scores()[id]?.[side] ?? '';
    const rows: (string | number)[][] =
      t.format === 'robin'
        ? [
            [head('round'), head('home'), head('away'), head('homeScore'), head('awayScore')],
            ...this.rounds().flatMap((r, i) => r.matches.map((m) => [i + 1, t.names[m.home], t.names[m.away], score(m.id, 0), score(m.id, 1)])),
          ]
        : [
            [head('round'), head('first'), head('second'), head('winner')],
            ...this.bracket().flatMap((ties, i) =>
              ties.filter((tie) => !tie.bye).map((tie) => [this.roundName(i), this.name(tie.a), this.name(tie.b), tie.winner === null ? '' : this.name(tie.winner)]),
            ),
          ];
    // in italiano i fogli di calcolo si aspettano il punto e virgola; il BOM fa leggere gli accenti
    const csv = toCsv(rows, this.i18n.lang() === 'it' ? ';' : ',');
    saveBytes(new TextEncoder().encode('\uFEFF' + csv), `${this.i18n.t('tbr.file')}.csv`, 'text/csv;charset=utf-8');
  }
}
