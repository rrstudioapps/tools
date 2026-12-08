// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatIso, parseIso, ymdToUtcMs, type Ymd } from '../date-calculator/dates';
import { ageReport, chineseYear, personGap, zodiacSign } from './age-calculator';
import { AGC_DICTIONARIES } from './age-calculator.i18n';
import { SHARE_SCHEMA } from './age-calculator.share';

interface Line {
  key: string;
  label: string;
  value: string;
}

@Component({
  selector: 'app-age-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './age-calculator.page.html',
  styleUrl: './age-calculator.page.scss',
})
export class AgeCalculatorPage {
  protected readonly i18n = inject(I18nService);

  // Nessuna data di default: la data di oggi finirebbe nel prerender della build.
  protected readonly birth = signal('');
  protected readonly ref = signal('');
  protected readonly compare = signal(false);
  protected readonly birth2 = signal('');

  private readonly birthYmd = computed(() => parseIso(this.birth()));
  private readonly refYmd = computed(() => parseIso(this.ref()));
  private readonly birth2Ymd = computed(() => parseIso(this.birth2()));

  protected readonly birthBad = computed(() => this.birth().trim() !== '' && !this.birthYmd());
  protected readonly refBad = computed(() => this.ref().trim() !== '' && !this.refYmd());
  protected readonly birth2Bad = computed(() => this.compare() && this.birth2().trim() !== '' && !this.birth2Ymd());

  private num(n: number): string {
    return formatNumber(n, this.i18n.lang(), 0);
  }

  private fmt(d: Ymd, opts: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), { timeZone: 'UTC', ...opts }).format(ymdToUtcMs(d));
  }

  private ymdText(y: number, m: number, d: number): string {
    const t = (k: string, p: Record<string, number>) => this.i18n.t(k, p);
    return [
      y ? t(y === 1 ? 'agc.unit.year.one' : 'agc.unit.year', { n: y }) : '',
      m ? t(m === 1 ? 'agc.unit.month.one' : 'agc.unit.month', { n: m }) : '',
      d || (!y && !m) ? t(d === 1 ? 'agc.unit.day.one' : 'agc.unit.day', { n: d }) : '',
    ]
      .filter(Boolean)
      .join(', ');
  }

  /** Il riferimento è prima della nascita. */
  protected readonly future = computed(() => {
    const b = this.birthYmd();
    const r = this.refYmd();
    return !!b && !!r && !ageReport(b, r);
  });

  private readonly report = computed(() => {
    const b = this.birthYmd();
    const r = this.refYmd();
    return b && r ? ageReport(b, r) : null;
  });

  /** Righe di risultato dell'età. */
  protected readonly lines = computed<Line[]>(() => {
    const rep = this.report();
    const b = this.birthYmd();
    if (!rep || !b) return [];
    const t = (k: string, p?: Record<string, string | number>) => this.i18n.t(k, p);
    const next = rep.isBirthdayToday
      ? t('agc.next.today', { n: rep.turning })
      : t(rep.daysToBirthday === 1 ? 'agc.next.value.one' : 'agc.next.value', {
          date: this.fmt(rep.nextBirthday, { dateStyle: 'full' }),
          n: this.num(rep.daysToBirthday),
          age: rep.turning,
        });
    return [
      { key: 'age', label: t('agc.age'), value: this.ymdText(rep.years, rep.months, rep.days) },
      { key: 'months', label: t('agc.months'), value: this.num(rep.totalMonths) },
      {
        key: 'weeks',
        label: t('agc.weeks'),
        value: t(rep.weekDays === 1 ? 'agc.weeks.value.one' : 'agc.weeks.value', { w: this.num(rep.weeks), d: rep.weekDays }),
      },
      { key: 'days', label: t('agc.days'), value: this.num(rep.totalDays) },
      { key: 'next', label: t('agc.next'), value: next },
      { key: 'weekday', label: t('agc.weekday'), value: this.fmt(b, { weekday: 'long' }) },
    ];
  });

  /** Segno zodiacale e anno cinese (curiosità), mostrati appena c'è una data di nascita valida. */
  protected readonly fun = computed(() => {
    const b = this.birthYmd();
    if (!b) return null;
    const t = (k: string) => this.i18n.t(k);
    const cy = chineseYear(b);
    return {
      zodiac: t('agc.zodiac.' + zodiacSign(b.m, b.d)),
      chinese: cy.animals.map((a) => t('agc.animal.' + a)).join(' / '),
      uncertain: cy.uncertain,
    };
  });

  /** Età della seconda persona e differenza tra le due. */
  protected readonly other = computed(() => {
    const b = this.birthYmd();
    const b2 = this.birth2Ymd();
    if (!this.compare() || !b || !b2) return null;
    const gap = personGap(b, b2);
    const r = this.refYmd();
    const rep2 = r ? ageReport(b2, r) : null;
    return {
      same: gap.older === 'same',
      older: gap.older,
      gap: this.ymdText(gap.years, gap.months, gap.days),
      days: this.num(gap.totalDays),
      age2: rep2 ? this.ymdText(rep2.years, rep2.months, rep2.days) : null,
      future2: !!r && !rep2,
    };
  });

  protected readonly copyText = computed(() => {
    const ls = this.lines();
    if (!ls.length) return '';
    return ls.map((l) => `${l.label}: ${l.value}`).join('\n');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { compare: this.compare, ref: this.ref };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(AGC_DICTIONARIES);
  }

  protected setToday(): void {
    const n = new Date();
    this.ref.set(formatIso({ y: n.getFullYear(), m: n.getMonth() + 1, d: n.getDate() }));
  }

  protected clear(): void {
    this.birth.set('');
    this.ref.set('');
    this.birth2.set('');
  }
}
