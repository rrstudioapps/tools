// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  type Family, type Offer, type OfferField, type OfferKind, type Unit, MAX_ROWS, OFFERS, UNITS, decodeOffer, emptyOffer, encodeOffer,
  evaluate, formatCents, formatUnitPrice, rank,
} from './unit-price-comparison';
import { UPC_DICTIONARIES } from './unit-price-comparison.i18n';
import { SHARE_SCHEMA } from './unit-price-comparison.share';

interface Row extends Offer {
  id: number;
}

interface Line {
  id: number;
  name: string;
  unit: string;
  /** Prezzo ogni 100 g o 100 ml (vuoto per i pezzi). */
  small: string;
  detail: string;
  best: boolean;
  verdict: string;
}

interface Group {
  family: Family;
  title: string;
  summary: string;
  lines: Line[];
}

const UNIT_LABEL: Record<Family, string> = { mass: 'kg', volume: 'l', count: '' };

@Component({
  selector: 'app-unit-price-comparison',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './unit-price-comparison.page.html',
  styleUrl: './unit-price-comparison.page.scss',
})
export class UnitPriceComparisonPage {
  protected readonly i18n = inject(I18nService);
  protected readonly units = UNITS;
  protected readonly offerKinds = OFFERS;
  protected readonly maxRows = MAX_ROWS;

  private nextId = 2;
  protected readonly rows = signal<Row[]>([{ ...emptyOffer(), id: 0 }, { ...emptyOffer(), id: 1 }]);

  private readonly results = computed(() => {
    const lang = this.i18n.lang();
    return this.rows().map((r) => evaluate(r, (s) => parseDecimal(s, lang)));
  });

  /** Errore di ogni riga (null se è vuota o valida). */
  protected readonly errors = computed(() =>
    this.results().map((r) => (r.kind === 'error' ? { field: r.field, text: this.i18n.t('upc.err.' + r.field) } : null)),
  );

  protected readonly groups = computed<Group[]>(() => {
    const lang = this.i18n.lang();
    const rows = this.rows();
    return rank(this.results()).map((f) => {
      const per = UNIT_LABEL[f.family] || this.i18n.t('upc.piece');
      const lines = f.offers.map((o): Line => {
        const row = rows[o.index];
        const detail = this.i18n.t(o.deal.items > 1 ? 'upc.res.bundle' : 'upc.res.single', {
          n: o.deal.items,
          price: formatCents(o.deal.cents, lang),
        });
        let verdict = '';
        if (f.offers.length > 1) {
          verdict = o.best
            ? this.i18n.t('upc.res.best')
            : this.i18n.t('upc.res.extra', { pct: formatNumber(o.extraPercent, lang, 1), money: formatCents(o.extraCents, lang) });
        }
        return {
          id: row.id,
          name: this.nameOf(row, o.index),
          unit: `${formatUnitPrice(o.unit, lang)} €/${per}`,
          small: f.family === 'count' ? '' : `${formatUnitPrice(o.unit / 10, lang)} €/100 ${f.family === 'mass' ? 'g' : 'ml'}`,
          detail,
          best: o.best && f.offers.length > 1,
          verdict,
        };
      });
      let summary = this.i18n.t('upc.res.alone');
      if (f.offers.length > 1) {
        const winners = lines.filter((l) => l.best).map((l) => l.name);
        summary =
          winners.length === lines.length
            ? this.i18n.t('upc.res.same')
            : this.i18n.t('upc.res.winner', { name: winners.join(', '), pct: formatNumber(f.maxSaving, lang, 1) });
      }
      return { family: f.family, title: this.i18n.t('upc.family.' + f.family), summary, lines };
    });
  });

  protected readonly copyText = computed(() =>
    this.groups()
      .map((g) => [g.title, g.summary, ...g.lines.map((l) => `${l.name}: ${l.unit} (${l.detail})`)].join('\n'))
      .join('\n\n'),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ offers: this.rows().map(encodeOffer) });
  protected restoreShared(data: ShareData): void {
    const list = data['offers'];
    if (!Array.isArray(list)) return;
    const rows = list.flatMap((text) => {
      const o = decodeOffer(text);
      return o ? [{ ...o, id: this.nextId++ }] : [];
    });
    if (rows.length) this.rows.set(rows);
  }

  constructor() {
    this.i18n.register(UPC_DICTIONARIES);
  }

  protected nameOf(row: Row, index: number): string {
    return row.name.trim() || this.i18n.t('upc.offer.n', { n: index + 1 });
  }

  protected update(id: number, field: 'name' | OfferField, value: string): void {
    this.patch(id, { [field]: value });
  }

  protected setUnit(id: number, unit: string): void {
    this.patch(id, { unit: unit as Unit });
  }

  /** Cambiando offerta si propongono i valori più comuni (3x2, 30%, seconda al 50%). */
  protected setOffer(id: number, value: string): void {
    const offer = value as OfferKind;
    const defaults: Record<OfferKind, [string, string]> = { none: ['', ''], nxm: ['3', '2'], percent: ['30', ''], second: ['50', ''] };
    const [a, b] = defaults[offer];
    this.patch(id, { offer, a, b });
  }

  protected add(): void {
    this.rows.update((rows) =>
      rows.length >= MAX_ROWS ? rows : [...rows, { ...emptyOffer(rows[rows.length - 1]?.unit), id: this.nextId++ }],
    );
  }

  protected remove(id: number): void {
    this.rows.update((rows) => rows.filter((r) => r.id !== id));
  }

  protected clear(): void {
    this.rows.set([{ ...emptyOffer(), id: this.nextId++ }, { ...emptyOffer(), id: this.nextId++ }]);
  }

  private patch(id: number, change: Partial<Offer>): void {
    this.rows.update((rows) => rows.map((r) => (r.id === id ? { ...r, ...change } : r)));
  }
}
