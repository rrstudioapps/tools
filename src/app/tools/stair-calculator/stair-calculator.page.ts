// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { alternatives, autoRisers, drawing, MAX_RISERS, stair, type Stair, type StairOptions } from './stair-calculator';
import { STAIR_DICTIONARIES } from './stair-calculator.i18n';
import { SHARE_SCHEMA, TEXT_FIELDS, type TextField } from './stair-calculator.share';

interface Field {
  key: TextField;
  min: number;
  max: number;
  int?: boolean;
  /** Può restare vuoto: il valore viene calcolato. */
  optional?: boolean;
}

const FIELDS: readonly Field[] = [
  { key: 'height', min: 20, max: 1500 },
  { key: 'target', min: 10, max: 25 },
  { key: 'risers', min: 2, max: MAX_RISERS, int: true, optional: true },
  { key: 'tread', min: 10, max: 60, optional: true },
  { key: 'maxRun', min: 20, max: 5000, optional: true },
];

const DEFAULTS: Record<TextField, string> = { height: '280', target: '17', risers: '', tread: '', maxRun: '' };

@Component({
  selector: 'app-stair-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stair-calculator.page.html',
  styleUrl: './stair-calculator.page.scss',
})
export class StairCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly fields = FIELDS;
  protected readonly text = signal<Record<TextField, string>>({ ...DEFAULTS });

  private readonly values = computed(() => {
    const out = {} as Record<TextField, number | null>;
    for (const f of FIELDS) {
      const n = parseDecimal(this.text()[f.key], this.i18n.lang());
      out[f.key] = n !== null && n >= f.min && n <= f.max && (!f.int || Number.isInteger(n)) ? n : null;
    }
    return out;
  });
  protected readonly invalid = computed(() => {
    const out = {} as Record<TextField, boolean>;
    for (const f of FIELDS) out[f.key] = this.values()[f.key] === null && !(f.optional && this.text()[f.key].trim() === '');
    return out;
  });
  private readonly options = computed<StairOptions>(() => ({ tread: this.values().tread, maxRun: this.values().maxRun }));
  private readonly risers = computed(() => {
    if (Object.values(this.invalid()).some(Boolean)) return null;
    const v = this.values();
    return v.risers ?? autoRisers(v.height!, v.target!);
  });

  protected readonly solution = computed<Stair | null>(() => {
    const n = this.risers();
    return n === null ? null : stair(this.values().height!, n, this.options());
  });
  protected readonly error = computed(() => {
    if (this.risers() === null) return 'stc.err.fields';
    return this.solution() ? '' : 'stc.err.tread';
  });

  protected readonly rows = computed(() => {
    const s = this.solution();
    if (!s) return [];
    const row = (key: string, value: string) => ({ key: 'stc.out.' + key, value });
    return [
      row('risers', String(s.risers)),
      row('rise', this.cm(s.rise)),
      row('treads', String(s.treads)),
      row('tread', this.cm(s.tread)),
      row('run', this.cm(s.run)),
      row('angle', `${this.fmt(s.angle)}°`),
      row('sum', this.cm(s.sum)),
      row('slope', this.cm(s.slope)),
    ];
  });
  protected readonly notes = computed(() => {
    const s = this.solution();
    if (!s) return [];
    const out = [s.comfortable ? 'stc.note.ok' : 'stc.note.out'];
    if (!s.fits) out.push('stc.note.space');
    return out;
  });
  protected readonly others = computed(() => {
    const s = this.solution();
    if (!s) return [];
    return alternatives(this.values().height!, s.risers, this.options()).map((a) => ({
      risers: a.risers,
      current: a.risers === s.risers,
      rise: this.cm(a.rise),
      tread: this.cm(a.tread),
      run: this.cm(a.run),
      sum: this.cm(a.sum),
      verdict: !a.fits ? 'stc.verdict.space' : a.comfortable ? 'stc.verdict.ok' : 'stc.verdict.out',
    }));
  });
  protected readonly svg = computed(() => {
    const s = this.solution();
    return s ? { ...drawing(s), run: this.cm(s.run), height: this.cm(this.values().height!) } : null;
  });
  protected readonly copyText = computed(() =>
    [...this.rows().map((r) => `${this.i18n.t(r.key)}: ${r.value}`), ...this.notes().map((n) => this.i18n.t(n))].join('\n'),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const data: ShareData = {};
    for (const f of TEXT_FIELDS) data[f] = this.text()[f].slice(0, 10);
    return data;
  };

  constructor() {
    this.i18n.register(STAIR_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const next = { ...DEFAULTS };
    for (const f of TEXT_FIELDS) if (typeof data[f] === 'string') next[f] = data[f];
    this.text.set(next);
  }

  protected setText(key: TextField, value: string): void {
    this.text.update((t) => ({ ...t, [key]: value }));
  }

  private fmt(n: number): string {
    return formatNumber(n, this.i18n.lang(), 1);
  }

  private cm(n: number): string {
    return `${this.fmt(n)} cm`;
  }
}
