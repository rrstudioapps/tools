// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  GROUPS, type Group, SIZES, findSize, mmToIn, mmToPx, scaleBoxes, sheetGrams, validDpi, validExtra, validGsm, validSheets, validSide,
} from './paper-sizes';
import { PSZ_DICTIONARIES } from './paper-sizes.i18n';
import { SHARE_SCHEMA } from './paper-sizes.share';

/** Riquadro del disegno, in unità dell'SVG. */
const CHART_W = 320;
const CHART_H = 260;

@Component({
  selector: 'app-paper-sizes',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './paper-sizes.page.html',
  styleUrl: './paper-sizes.page.scss',
})
export class PaperSizesPage {
  protected readonly i18n = inject(I18nService);

  protected readonly groups = GROUPS.map((id) => ({ id, sizes: SIZES.filter((s) => s.group === id) }));
  protected readonly viewBox = `-1 -1 ${CHART_W + 2} ${CHART_H + 2}`;
  protected readonly chartH = CHART_H;

  protected readonly size = signal('a4');
  protected readonly compare = signal('a5');
  protected readonly customW = signal('200');
  protected readonly customH = signal('200');
  protected readonly dpi = signal('300');
  protected readonly gsm = signal('80');
  protected readonly sheets = signal('1');
  protected readonly extra = signal('0');
  protected readonly group = signal<Group>('a');

  private num(text: string): number | null {
    return parseDecimal(text, this.i18n.lang());
  }

  private fmt(n: number, decimals = 1): string {
    return formatNumber(n, this.i18n.lang(), decimals);
  }

  private nameOf(id: string): string {
    const s = findSize(id);
    if (!s) return this.i18n.t('psz.custom');
    return s.group === 'envelope' ? `${this.i18n.t('psz.group.envelope')} ${s.name}` : s.name;
  }

  /** Formato scelto, in millimetri; null se le misure personalizzate non sono valide. */
  protected readonly current = computed(() => {
    const s = findSize(this.size());
    if (s) return { name: this.nameOf(s.id), w: s.w, h: s.h };
    const w = this.num(this.customW());
    const h = this.num(this.customH());
    return validSide(w) && validSide(h) ? { name: this.i18n.t('psz.custom'), w, h } : null;
  });

  protected readonly dpiValue = computed(() => {
    const d = this.num(this.dpi());
    return validDpi(d) ? d : null;
  });

  private readonly weight = computed(() => {
    const c = this.current();
    const gsm = this.num(this.gsm());
    const sheets = this.num(this.sheets());
    const extra = this.num(this.extra());
    if (!c || !validGsm(gsm) || !validSheets(sheets) || !validExtra(extra)) return null;
    const one = sheetGrams(c.w, c.h, gsm);
    return { one, sheets, pack: one * sheets, total: one * sheets + extra };
  });

  protected readonly weightError = computed(() => this.current() !== null && this.weight() === null);

  private weightText(g: number): string {
    return g >= 1000 ? this.i18n.t('psz.kg', { n: this.fmt(g / 1000, 3) }) : this.i18n.t('psz.g', { n: this.fmt(g, 2) });
  }

  protected readonly result = computed(() => {
    const c = this.current();
    if (!c) return null;
    const dpi = this.dpiValue();
    const w = this.weight();
    return {
      name: c.name,
      mm: this.i18n.t('psz.mm', { w: this.fmt(c.w), h: this.fmt(c.h) }),
      cm: this.i18n.t('psz.cm', { w: this.fmt(c.w / 10, 2), h: this.fmt(c.h / 10, 2) }),
      inches: this.i18n.t('psz.in', { w: this.fmt(mmToIn(c.w), 2), h: this.fmt(mmToIn(c.h), 2) }),
      px: dpi === null ? '' : this.i18n.t('psz.px', { w: this.fmt(mmToPx(c.w, dpi), 0), h: this.fmt(mmToPx(c.h, dpi), 0), dpi: this.fmt(dpi) }),
      weight: w && {
        one: this.weightText(w.one),
        packLabel: this.i18n.t('psz.pack', { n: this.fmt(w.sheets, 0) }),
        pack: this.weightText(w.pack),
        total: this.weightText(w.total),
      },
    };
  });

  protected readonly copyText = computed(() => {
    const r = this.result();
    if (!r) return '';
    const lines = [`${r.name}: ${r.mm}`, r.cm, r.inches, r.px];
    if (r.weight) {
      lines.push(
        `${this.i18n.t('psz.sheet')}: ${r.weight.one}`,
        `${r.weight.packLabel}: ${r.weight.pack}`,
        `${this.i18n.t('psz.total')}: ${r.weight.total}`,
      );
    }
    return lines.filter(Boolean).join('\n');
  });

  /** Disegno in scala: i due fogli hanno in comune l'angolo in basso a sinistra. */
  protected readonly chart = computed(() => {
    const c = this.current();
    if (!c) return null;
    const other = findSize(this.compare());
    const list = [c, ...(other ? [{ name: this.nameOf(other.id), w: other.w, h: other.h }] : [])];
    const boxes = scaleBoxes(list, CHART_W, CHART_H);
    return {
      label: other ? this.i18n.t('psz.chart.label', { a: list[0].name, b: list[1].name }) : this.i18n.t('psz.chart.one', { a: c.name }),
      items: list.map((s, i) => ({
        ...boxes[i],
        legend: this.i18n.t(i === 0 ? 'psz.legend.main' : 'psz.legend.other', { name: s.name, w: this.fmt(s.w), h: this.fmt(s.h) }),
      })),
    };
  });

  protected readonly rows = computed(() => {
    const dpi = this.dpiValue();
    return SIZES.filter((s) => s.group === this.group()).map((s) => ({
      id: s.id,
      name: s.name,
      mm: `${this.fmt(s.w)} × ${this.fmt(s.h)}`,
      inches: `${this.fmt(mmToIn(s.w), 2)} × ${this.fmt(mmToIn(s.h), 2)}`,
      px: dpi === null ? '—' : `${this.fmt(mmToPx(s.w, dpi), 0)} × ${this.fmt(mmToPx(s.h, dpi), 0)}`,
    }));
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    size: this.size, compare: this.compare, customW: this.customW, customH: this.customH,
    dpi: this.dpi, gsm: this.gsm, sheets: this.sheets, extra: this.extra, group: this.group,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(PSZ_DICTIONARIES);
  }

  /** Scegliere un formato mostra anche la sua famiglia nella tabella. */
  protected setSize(id: string): void {
    this.size.set(id);
    const s = findSize(id);
    if (s) this.group.set(s.group);
  }
}
