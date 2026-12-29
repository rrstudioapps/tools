// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  KNOWN_PAIRS, VAT_RATES_BP, breakEven, computePricing, formatBp, formatMoney, grossFromNet, maxDiscount, netFromGross,
  parseBp, parseMoney, scenarios, type Known,
} from './margin-markup-calculator';
import { MMK_DICTIONARIES } from './margin-markup-calculator.i18n';
import { SHARE_SCHEMA } from './margin-markup-calculator.share';

@Component({
  selector: 'app-margin-markup-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './margin-markup-calculator.page.html',
  styleUrl: './margin-markup-calculator.page.scss',
})
export class MarginMarkupCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly pairs = KNOWN_PAIRS;
  protected readonly vatRates = VAT_RATES_BP;
  protected readonly known = signal<Known>('cost-price');
  protected readonly cost = signal('60');
  protected readonly price = signal('100');
  protected readonly margin = signal('40');
  protected readonly markup = signal('50');
  protected readonly vatOn = signal(false);
  protected readonly vatBp = signal<number>(2200);
  protected readonly priceGross = signal(false);
  protected readonly target = signal('20');
  protected readonly fixed = signal('');

  protected readonly usesCost = computed(() => this.known().startsWith('cost'));
  protected readonly usesPrice = computed(() => this.known() === 'cost-price' || this.known().startsWith('price'));
  protected readonly usesMargin = computed(() => this.known().endsWith('margin'));
  protected readonly usesMarkup = computed(() => this.known().endsWith('markup'));
  /** Il prezzo inserito può essere ivato solo quando è un dato di partenza. */
  protected readonly canGross = computed(() => this.vatOn() && this.usesPrice());

  private readonly costC = computed(() => parseMoney(this.cost(), this.i18n.lang()));
  private readonly priceC = computed(() => parseMoney(this.price(), this.i18n.lang()));
  private readonly marginB = computed(() => parseBp(this.margin(), 10000));
  private readonly markupB = computed(() => parseBp(this.markup()));
  private readonly targetB = computed(() => parseBp(this.target(), 9999));
  private readonly fixedC = computed(() => parseMoney(this.fixed(), this.i18n.lang()));

  // Un campo è in errore solo se contiene qualcosa che non si legge: il campo vuoto non è un errore, manca il risultato.
  protected readonly costBad = computed(() => this.usesCost() && this.cost().trim() !== '' && this.costC() === null);
  protected readonly priceBad = computed(() => this.usesPrice() && this.price().trim() !== '' && this.priceC() === null);
  protected readonly marginBad = computed(() => this.usesMargin() && this.margin().trim() !== '' && this.marginB() === null);
  protected readonly markupBad = computed(() => this.usesMarkup() && this.markup().trim() !== '' && this.markupB() === null);
  protected readonly targetBad = computed(() => this.target().trim() !== '' && this.targetB() === null);
  protected readonly fixedBad = computed(() => this.fixed().trim() !== '' && this.fixedC() === null);

  private readonly pricing = computed(() => {
    const k = this.known();
    const priceIn = this.priceC();
    const price = priceIn !== null && this.canGross() && this.priceGross() ? netFromGross(priceIn, this.vatBp()) : priceIn;
    const first = k.startsWith('cost') ? this.costC() : price;
    const second = k === 'cost-price' ? price : this.usesMargin() ? this.marginB() : this.markupB();
    if (first === null || second === null) return null;
    return computePricing(k, first, second);
  });

  protected readonly error = computed(() => {
    const r = this.pricing();
    return r && !r.ok ? 'mmk.err.' + r.error : null;
  });

  /** Risultato formattato (null se mancano dati o c'è un errore). */
  protected readonly view = computed(() => {
    const r = this.pricing();
    if (!r || !r.ok) return null;
    const v = r.value;
    const loc = this.i18n.locale();
    const m = (c: number) => formatMoney(c, loc);
    const dash = '–';
    const gross = this.vatOn() ? grossFromNet(v.price, this.vatBp()) : null;
    return {
      cost: m(v.cost),
      price: m(v.price),
      profit: m(v.profit),
      loss: v.profit < 0,
      margin: v.marginBp === null ? dash : formatBp(v.marginBp, loc),
      markup: v.markupBp === null ? dash : formatBp(v.markupBp, loc),
      gross: gross === null ? null : m(gross),
      vat: gross === null ? null : m(gross - v.price),
      raw: v,
    };
  });

  protected readonly scenarioRows = computed(() => {
    const v = this.view();
    if (!v || v.raw.cost <= 0) return [];
    const loc = this.i18n.locale();
    return scenarios(v.raw.cost).map((s) => ({
      margin: formatBp(s.marginBp, loc),
      markup: s.markupBp === null ? '–' : formatBp(s.markupBp, loc),
      price: formatMoney(s.price, loc),
      gross: this.vatOn() ? formatMoney(grossFromNet(s.price, this.vatBp()), loc) : null,
      profit: formatMoney(s.profit, loc),
      key: s.marginBp,
    }));
  });

  protected readonly discountView = computed(() => {
    const v = this.view();
    const t = this.targetB();
    if (!v || t === null) return null;
    const d = maxDiscount(v.raw.cost, v.raw.price, t);
    if (!d) return null;
    const loc = this.i18n.locale();
    return {
      none: d.none,
      target: formatBp(t, loc),
      minPrice: formatMoney(d.minPrice, loc),
      discount: formatMoney(d.discount, loc),
      percent: formatBp(d.discountBp, loc),
    };
  });

  protected readonly breakEvenView = computed(() => {
    const v = this.view();
    const f = this.fixedC();
    if (!v || f === null || this.fixed().trim() === '') return null;
    const loc = this.i18n.locale();
    const b = breakEven(f, v.raw.cost, v.raw.price);
    if (!b) return { impossible: true as const };
    return {
      impossible: false as const,
      units: this.i18n.t('mmk.units', { n: b.units }),
      revenue: formatMoney(b.revenue, loc),
      perUnit: formatMoney(b.perUnit, loc),
    };
  });

  protected readonly copyText = computed(() => {
    const v = this.view();
    if (!v) return '';
    const t = (k: string) => this.i18n.t(k);
    const lines = [
      `${t('mmk.cost')}: ${v.cost}`,
      `${t('mmk.price.net')}: ${v.price}`,
      `${t('mmk.profit')}: ${v.profit}`,
      `${t('mmk.margin')}: ${v.margin}`,
      `${t('mmk.markup')}: ${v.markup}`,
    ];
    if (v.gross) lines.push(`${t('mmk.price.gross')}: ${v.gross}`);
    return lines.join('\n');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    known: this.known, cost: this.cost, price: this.price, margin: this.margin, markup: this.markup,
    vatOn: this.vatOn, vatBp: this.vatBp, priceGross: this.priceGross, target: this.target, fixed: this.fixed,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(MMK_DICTIONARIES);
  }

  protected setKnown(value: string): void {
    if ((KNOWN_PAIRS as readonly string[]).includes(value)) this.known.set(value as Known);
  }

  protected setVatBp(value: string): void {
    const n = Number(value);
    if ((VAT_RATES_BP as readonly number[]).includes(n)) this.vatBp.set(n);
  }

  protected vatLabel(bp: number): string {
    return formatBp(bp, this.i18n.locale());
  }

  protected clear(): void {
    this.cost.set('');
    this.price.set('');
    this.margin.set('');
    this.markup.set('');
    this.fixed.set('');
  }
}
