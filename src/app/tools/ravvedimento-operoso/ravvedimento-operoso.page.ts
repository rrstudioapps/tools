// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatMoney, formatPercent, parseMoney, parsePercent } from '../calcolo-iva/iva';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  RAV_TIERS,
  RavPeriod,
  RavResult,
  RavTierChoice,
  computeRavvedimento,
  formatDay,
  parseIsoDay,
} from './ravvedimento-operoso';
import { RAV_DICTIONARIES } from './ravvedimento-operoso.i18n';
import { SHARE_SCHEMA } from './ravvedimento-operoso.share';

/** Riga della tabella dei periodi: `from` è vuoto per il primo (parte dal giorno dopo la scadenza). */
interface PeriodRow {
  id: number;
  from: string;
  rate: string;
}

interface Row {
  label: string;
  value: string;
  strong?: boolean;
}

const MAX_PERIODS = 20;

@Component({
  selector: 'app-ravvedimento-operoso',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ravvedimento-operoso.page.html',
  styleUrl: './ravvedimento-operoso.page.scss',
})
export class RavvedimentoOperosoPage {
  protected readonly i18n = inject(I18nService);

  protected readonly amountText = signal('');
  protected readonly dueText = signal('');
  protected readonly payText = signal('');
  protected readonly choice = signal<RavTierChoice>('auto');
  protected readonly customText = signal('');
  protected readonly periods = signal<PeriodRow[]>([{ id: 1, from: '', rate: '' }]);
  private nextId = 2;

  protected readonly maxPeriods = MAX_PERIODS;

  protected readonly amount = computed(() => parseMoney(this.amountText(), this.i18n.lang()));
  protected readonly amountError = computed(() => this.amountText().trim() !== '' && (this.amount() === null || this.amount() === 0));
  private readonly dueDay = computed(() => parseIsoDay(this.dueText()));
  private readonly payDay = computed(() => parseIsoDay(this.payText()));
  protected readonly dueError = computed(() => this.dueText() !== '' && this.dueDay() === null);
  protected readonly payError = computed(() => this.payText() !== '' && this.payDay() === null);
  private readonly customBp = computed(() => parsePercent(this.customText()));
  protected readonly customError = computed(() => this.choice() === 'custom' && this.customBp() === null);

  protected rateError(r: PeriodRow): boolean {
    return r.rate.trim() !== '' && parsePercent(r.rate) === null;
  }

  protected fromError(r: PeriodRow, i: number): boolean {
    if (i === 0) return false;
    const day = parseIsoDay(r.from);
    const pay = this.payDay();
    const prev = i === 1 ? (this.dueDay() ?? -Infinity) + 1 : (parseIsoDay(this.periods()[i - 1].from) ?? Infinity);
    return day === null || (pay !== null && day > pay) || day <= prev;
  }

  /** Periodi pronti per il calcolo (null se manca qualche tasso o data). */
  private readonly parsedPeriods = computed<RavPeriod[] | null>(() => {
    const due = this.dueDay();
    if (due === null) return null;
    const out: RavPeriod[] = [];
    for (const [i, r] of this.periods().entries()) {
      const bp = parsePercent(r.rate);
      const start = i === 0 ? due + 1 : parseIsoDay(r.from);
      if (bp === null || start === null) return null;
      out.push({ startDay: start, rateBp: bp });
    }
    return out;
  });

  private readonly calc = computed<RavResult | 'amount' | 'notLate' | null>(() => {
    const a = this.amount();
    const due = this.dueDay();
    const pay = this.payDay();
    if (a === null || due === null || pay === null) return null;
    const custom = this.choice() === 'custom';
    if (custom && this.customBp() === null) return null;
    return computeRavvedimento({
      amount: a,
      dueDay: due,
      payDay: pay,
      choice: this.choice(),
      customBp: this.customBp() ?? 0,
      periods: this.parsedPeriods() ?? [],
    });
  });

  protected readonly result = computed(() => {
    const c = this.calc();
    return typeof c === 'object' && c !== null ? c : null;
  });
  protected readonly notLate = computed(() => this.calc() === 'notLate');
  protected readonly amountOutOfRange = computed(() => this.calc() === 'amount');

  private money(cents: number): string {
    return formatMoney(cents, this.i18n.locale()) + ' €';
  }

  protected formatDay(day: number): string {
    return formatDay(day);
  }

  protected percent(bp: number): string {
    // le sanzioni ridotte sono frazioni (1/9, 1/7…): fino a tre decimali, senza zeri inutili
    if (Number.isInteger(bp)) return formatPercent(bp, this.i18n.locale());
    return new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: 3 }).format(bp / 100) + '%';
  }

  protected euro(cents: number): string {
    return this.money(cents);
  }

  private tierLabel(r: RavResult): string {
    return r.tier === null ? this.i18n.t('rav.row.custom') : this.i18n.t('rav.tier.' + r.tier.id);
  }

  protected readonly rows = computed<Row[]>(() => {
    const r = this.result();
    const a = this.amount();
    if (!r || a === null) return [];
    const t = this.i18n;
    const rows: Row[] = [
      { label: t.t('rav.row.amount'), value: this.money(a) },
      { label: t.t('rav.row.days'), value: String(r.daysLate) },
      { label: t.t('rav.row.regime'), value: t.t('rav.regime.' + r.regime) },
      { label: t.t('rav.row.tier'), value: this.tierLabel(r) },
      { label: t.t('rav.row.sanction', { rate: this.percent(r.sanctionBp) }), value: this.money(r.sanction) },
      { label: t.t('rav.row.interest'), value: r.interest === null ? '-' : this.money(r.interest) },
    ];
    if (r.total !== null && r.interest !== null) {
      rows.push({ label: t.t('rav.row.extra'), value: this.money(r.sanction + r.interest) });
      rows.push({ label: t.t('rav.row.total'), value: this.money(r.total), strong: true });
    }
    return rows;
  });

  protected readonly mismatchNote = computed(() => {
    const r = this.result();
    return r?.mismatch ? this.i18n.t('rav.mismatch', { days: String(r.daysLate) }) : null;
  });

  protected readonly summaryText = computed(() => {
    const lines = this.rows().map((r) => `${r.label}\t${r.value}`);
    const r = this.result();
    if (r?.interestRows) {
      lines.push('');
      for (const p of r.interestRows) {
        lines.push(`${formatDay(p.startDay)} - ${formatDay(p.endDay)}\t${p.days}\t${this.percent(p.rateBp)}\t${this.money(p.cents)}`);
      }
    }
    return lines.join('\n');
  });

  // Link di condivisione: lo stato sta nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    amountText: this.amountText,
    dueText: this.dueText,
    payText: this.payText,
    choice: this.choice,
    customText: this.customText,
  };
  protected readonly shareState = (): ShareData => ({
    ...snapshotShare(this.shared),
    periods: this.periods().map((p, i) => `${i === 0 ? '' : p.from}|${p.rate}`),
  });

  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    const list = data['periods'];
    if (Array.isArray(list) && list.length > 0) {
      this.periods.set(
        list.slice(0, MAX_PERIODS).map((s, i) => {
          const [from = '', rate = ''] = s.split('|');
          return { id: this.nextId++, from: i === 0 ? '' : from, rate };
        }),
      );
    }
  }

  constructor() {
    this.i18n.register(RAV_DICTIONARIES);
  }

  protected setPeriod(id: number, key: 'from' | 'rate', value: string): void {
    this.periods.update((l) => l.map((p) => (p.id === id ? { ...p, [key]: value } : p)));
  }

  protected addPeriod(): void {
    if (this.periods().length >= MAX_PERIODS) return;
    this.periods.update((l) => [...l, { id: this.nextId++, from: '', rate: '' }]);
  }

  protected removePeriod(id: number): void {
    this.periods.update((l) => (l.length > 1 ? l.filter((p) => p.id !== id) : l));
  }

  protected readonly tierOptions = computed(() =>
    ['auto', ...RAV_TIERS.map((t) => t.id as string), 'custom'].map((v) => ({ value: v, label: this.i18n.t('rav.tier.' + v) })),
  );

  protected firstStart(): string {
    const due = this.dueDay();
    return due === null ? this.i18n.t('rav.period.first') : formatDay(due + 1);
  }
}
