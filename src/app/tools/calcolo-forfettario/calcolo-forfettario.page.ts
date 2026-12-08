// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './calcolo-forfettario.share';
import { FORF_DICTIONARIES } from './calcolo-forfettario.i18n';
import {
  ATECO_GROUPS, computeForfettario, formatCents, parseBp, parseCents, type AtecoId, type ForfError, type InpsKind,
} from './calcolo-forfettario';

type Group = AtecoId | 'custom';

const INPS_DEFAULT: Record<InpsKind, string> = { separata: '26,07', artcomm: '24' };
const GROUP_IDS: readonly string[] = [...ATECO_GROUPS.map((g) => g.id), 'custom'];

@Component({
  selector: 'app-calcolo-forfettario',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './calcolo-forfettario.page.html',
  styleUrl: './calcolo-forfettario.page.scss',
})
export class CalcoloForfettarioPage {
  protected readonly i18n = inject(I18nService);

  protected readonly turnover = signal('');
  protected readonly group = signal<Group>('professional');
  protected readonly coeff = signal('78');
  protected readonly tax = signal('15');
  protected readonly kind = signal<InpsKind>('separata');
  protected readonly inps = signal(INPS_DEFAULT.separata);
  protected readonly reduction = signal(false);

  protected readonly groups = ATECO_GROUPS;
  protected readonly quickTax = [5, 15];
  protected readonly kinds = computed<SegmentOption<InpsKind>[]>(() => [
    { value: 'separata', label: this.i18n.t('forf.kind.separata') },
    { value: 'artcomm', label: this.i18n.t('forf.kind.artcomm') },
  ]);

  /** Coefficiente in punti base: quello del gruppo scelto o il valore libero. */
  private readonly coeffBp = computed(() => {
    const g = ATECO_GROUPS.find((x) => x.id === this.group());
    return g ? g.coeffBp : parseBp(this.coeff(), this.i18n.lang());
  });
  protected readonly coeffPercent = computed(() => {
    const bp = this.coeffBp();
    return bp === null ? '' : String(bp / 100).replace('.', this.i18n.lang() === 'it' ? ',' : '.');
  });

  private readonly parsed = computed(() => {
    const lang = this.i18n.lang();
    return {
      turnover: parseCents(this.turnover(), lang),
      coeff: this.coeffBp(),
      tax: parseBp(this.tax(), lang),
      inps: parseBp(this.inps(), lang),
    };
  });

  private readonly result = computed(() => {
    const p = this.parsed();
    if (!p.turnover || p.coeff === null || p.tax === null || p.inps === null) return null;
    return computeForfettario({
      turnoverCents: p.turnover, coeffBp: p.coeff, taxBp: p.tax, inpsKind: this.kind(), inpsBp: p.inps, reduction: this.reduction(),
    });
  });

  protected readonly errors = computed(() => {
    const p = this.parsed();
    const e = new Set<ForfError>();
    if (this.turnover().trim() !== '' && !p.turnover) e.add('turnover');
    if (p.coeff === null || p.coeff === 0) e.add('coeff');
    if (p.tax === null) e.add('tax');
    if (p.inps === null) e.add('inps');
    const r = this.result();
    if (r && !r.ok) e.add(r.error);
    return e;
  });

  protected readonly view = computed(() => {
    const r = this.result();
    if (!r || !r.ok) return null;
    const lang = this.i18n.lang();
    const f = (c: number) => formatCents(c, lang);
    const v = r.value;
    return {
      net: f(v.netCents),
      per100: f(v.per100Cents),
      income: f(v.incomeCents),
      inps: f(-v.inpsCents),
      taxable: f(v.taxableCents),
      tax: f(-v.taxCents),
      over: v.overThreshold,
      overHard: v.overHardThreshold,
    };
  });

  protected readonly copyText = computed(() => {
    const v = this.view();
    if (!v) return '';
    const t = (k: string) => this.i18n.t(k);
    return [
      `${t('forf.income')}: ${v.income} €`,
      `${t('forf.inpsOut')}: ${v.inps} €`,
      `${t('forf.taxable')}: ${v.taxable} €`,
      `${t('forf.taxOut')}: ${v.tax} €`,
      `${t('forf.net')}: ${v.net} €`,
      `${t('forf.per100')}: ${v.per100} €`,
    ].join('\n');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    turnover: this.turnover().slice(0, 20),
    group: this.group(),
    coeff: this.coeff().slice(0, 10),
    tax: this.tax().slice(0, 10),
    kind: this.kind(),
    inps: this.inps().slice(0, 10),
    reduction: this.reduction(),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['turnover'] === 'string') this.turnover.set(s['turnover']);
    if (typeof s['group'] === 'string' && GROUP_IDS.includes(s['group'])) this.group.set(s['group'] as Group);
    if (typeof s['coeff'] === 'string') this.coeff.set(s['coeff']);
    if (typeof s['tax'] === 'string') this.tax.set(s['tax']);
    if (s['kind'] === 'separata' || s['kind'] === 'artcomm') this.kind.set(s['kind']);
    if (typeof s['inps'] === 'string') this.inps.set(s['inps']);
    if (typeof s['reduction'] === 'boolean') this.reduction.set(s['reduction']);
  }

  constructor() {
    this.i18n.register(FORF_DICTIONARIES);
  }

  protected setKind(k: InpsKind): void {
    this.kind.set(k);
    this.inps.set(INPS_DEFAULT[k]);
  }

  protected setGroup(g: string): void {
    if (GROUP_IDS.includes(g)) this.group.set(g as Group);
  }

  protected setQuickTax(n: number): void {
    this.tax.set(String(n));
  }

  protected isQuickTax(n: number): boolean {
    return this.parsed().tax === n * 100;
  }

  protected clear(): void {
    this.turnover.set('');
    this.group.set('professional');
    this.coeff.set('78');
    this.tax.set('15');
    this.kind.set('separata');
    this.inps.set(INPS_DEFAULT.separata);
    this.reduction.set(false);
  }

  protected has(e: ForfError): boolean {
    return this.errors().has(e);
  }
}
