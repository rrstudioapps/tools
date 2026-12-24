// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  LIMITS, type Matrix, addCriterion, addOption, analyze, emptyMatrix, fromShare, parseFile, removeCriterion, removeOption, toCsv, toShare,
} from './decision-matrix';
import { DCM_DICTIONARIES } from './decision-matrix.i18n';
import { SHARE_SCHEMA } from './decision-matrix.share';

const value = (e: Event): string => (e.target as HTMLInputElement).value;

@Component({
  selector: 'app-decision-matrix',
  imports: [CopyButton, PrivacyNote, RouterLink, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './decision-matrix.page.html',
  styleUrl: './decision-matrix.page.scss',
})
export class DecisionMatrixPage {
  protected readonly i18n = inject(I18nService);
  protected readonly limits = LIMITS;
  protected readonly matrix = signal<Matrix>(emptyMatrix());
  protected readonly fileError = signal(false);

  protected readonly optionNames = computed(() => this.matrix().options.map((n, i) => n.trim() || this.i18n.t('dcm.option.n', { n: i + 1 })));
  protected readonly criterionNames = computed(() => this.matrix().criteria.map((c, j) => c.name.trim() || this.i18n.t('dcm.criterion.n', { n: j + 1 })));
  private readonly analysis = computed(() => {
    const lang = this.i18n.lang();
    return analyze(this.matrix(), (s) => parseDecimal(s, lang));
  });

  /** Voti o pesi fuori scala (i voti mancanti sono solo un promemoria). */
  protected readonly problem = computed(() => {
    const r = this.analysis();
    if (r.ok || r.error === 'missing') return null;
    const criterion = 'criterion' in r ? r.criterion : -1;
    const option = r.error === 'score' ? r.option : -1;
    const text = this.i18n.t('dcm.err.' + r.error, {
      criterion: this.criterionNames()[criterion] ?? '',
      option: this.optionNames()[option] ?? '',
      max: r.error === 'weight' ? LIMITS.weight : LIMITS.score,
    });
    return { kind: r.error, criterion, option, text };
  });
  protected readonly pending = computed(() => {
    const r = this.analysis();
    return !r.ok && r.error === 'missing' ? this.i18n.t('dcm.missing', { n: r.missing }) : '';
  });

  protected readonly result = computed(() => {
    const r = this.analysis();
    if (!r.ok) return null;
    const names = this.optionNames();
    const criteria = this.criterionNames();
    const lang = this.i18n.lang();
    const num = (n: number) => formatNumber(n, lang, 2);
    const rows = r.ranking.map((x) => ({
      option: x.option,
      rank: x.rank,
      name: names[x.option],
      total: num(x.total),
      parts: x.parts.map(num),
      widths: x.parts.map((p) => (p / LIMITS.score) * 100),
    }));
    const winners = rows.filter((x) => x.rank === 1);
    const headline =
      winners.length > 1
        ? this.i18n.t('dcm.tie', { names: winners.map((w) => w.name).join(', '), total: winners[0].total })
        : this.i18n.t('dcm.winner', { name: rows[0].name, total: rows[0].total });
    const size = (c: { from: number; to: number } | null) => (c ? Math.abs(c.to - c.from) : Number.MAX_VALUE);
    // prima i criteri in cui basta il cambiamento più piccolo
    const sensitivity = [...(r.sensitivity ?? [])]
      .sort((a, b) => size(a.change) - size(b.change))
      .map(({ criterion, change }) =>
        change
          ? this.i18n.t(change.to > change.from ? 'dcm.sens.up' : 'dcm.sens.down', {
              criterion: criteria[criterion],
              from: num(change.from),
              to: num(change.to),
              option: names[change.option],
            })
          : this.i18n.t('dcm.sens.none', { criterion: criteria[criterion] }),
      );
    const text = [headline, ...rows.map((x) => `${x.rank}. ${x.name}: ${x.total}`)].join('\n');
    return { rows, headline, sensitivity, text, tie: r.sensitivity === null };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => toShare(this.matrix());
  protected restoreShared(data: ShareData): void {
    const m = fromShare(data);
    if (m) this.matrix.set(m);
  }

  constructor() {
    this.i18n.register(DCM_DICTIONARIES);
  }

  protected setOption(i: number, e: Event): void {
    this.matrix.update((m) => ({ ...m, options: m.options.map((x, k) => (k === i ? value(e) : x)) }));
  }

  protected setCriterion(j: number, field: 'name' | 'weight', e: Event): void {
    this.matrix.update((m) => ({ ...m, criteria: m.criteria.map((c, k) => (k === j ? { ...c, [field]: value(e) } : c)) }));
  }

  protected setLower(j: number, e: Event): void {
    const lower = (e.target as HTMLInputElement).checked;
    this.matrix.update((m) => ({ ...m, criteria: m.criteria.map((c, k) => (k === j ? { ...c, lower } : c)) }));
  }

  protected setScore(j: number, i: number, e: Event): void {
    this.matrix.update((m) => ({ ...m, scores: m.scores.map((row, k) => (k === j ? row.map((x, n) => (n === i ? value(e) : x)) : row)) }));
  }

  protected addOption(): void {
    this.matrix.update(addOption);
  }

  protected removeOption(i: number): void {
    this.matrix.update((m) => removeOption(m, i));
  }

  protected addCriterion(): void {
    this.matrix.update(addCriterion);
  }

  protected removeCriterion(j: number): void {
    this.matrix.update((m) => removeCriterion(m, j));
  }

  protected clear(): void {
    this.matrix.set(emptyMatrix());
    this.fileError.set(false);
  }

  protected async openFile(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const m = file.size <= LIMITS.file ? parseFile(await file.text()) : null;
    this.fileError.set(!m);
    if (m) this.matrix.set(m);
  }

  protected downloadJson(): void {
    const name = this.i18n.lang() === 'en' ? 'decision-matrix.json' : 'matrice-decisionale.json';
    saveBytes(new TextEncoder().encode(JSON.stringify(toShare(this.matrix()), null, 2)), name, 'application/json');
  }

  protected downloadCsv(): void {
    const r = this.result();
    if (!r) return;
    const m = this.matrix();
    const it = this.i18n.lang() === 'it';
    const byOption = [...r.rows].sort((a, b) => a.option - b.option);
    const rows = [
      [this.i18n.t('dcm.criterion'), this.i18n.t('dcm.weight'), this.i18n.t('dcm.direction'), ...this.optionNames()],
      ...m.criteria.map((c, j) => [this.criterionNames()[j], c.weight, this.i18n.t(c.lower ? 'dcm.dir.lower' : 'dcm.dir.higher'), ...m.scores[j]]),
      [this.i18n.t('dcm.total'), '', '', ...byOption.map((x) => x.total)],
      [this.i18n.t('dcm.rank'), '', '', ...byOption.map((x) => String(x.rank))],
    ];
    const name = it ? 'matrice-decisionale.csv' : 'decision-matrix.csv';
    saveBytes(new TextEncoder().encode('\ufeff' + toCsv(rows, it ? ';' : ',')), name, 'text/csv;charset=utf-8');
  }
}
