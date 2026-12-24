// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { GEO_DICTIONARIES } from './geometry-calculator.i18n';
import { SHARE_SCHEMA } from './geometry-calculator.share';
import { SHAPES, compute, shapeById, solveMain, type DimKey, type Problem, type ShapeId } from './geometry-calculator';

type Unit = 'none' | 'mm' | 'cm' | 'm' | 'in';

@Component({
  selector: 'app-geometry-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './geometry-calculator.page.html',
  styleUrl: './geometry-calculator.page.scss',
})
export class GeometryCalculatorPage {
  protected readonly i18n = inject(I18nService);
  protected readonly flat = SHAPES.filter((s) => !s.solid);
  protected readonly solids = SHAPES.filter((s) => s.solid);
  protected readonly units: readonly Unit[] = ['mm', 'cm', 'm', 'in', 'none'];

  protected readonly shapeId = signal<ShapeId>('square');
  protected readonly unit = signal<Unit>('cm');
  protected readonly texts = signal<string[]>([...SHAPES[0].defaults]);
  protected readonly target = signal('');

  protected readonly shape = computed(() => shapeById(this.shapeId()));
  private readonly values = computed(() => {
    const lang = this.i18n.lang();
    return Object.fromEntries(this.shape().dims.map((d, i) => [d, parseDecimal(this.texts()[i] ?? '', lang)])) as Partial<Record<DimKey, number | null>>;
  });
  protected readonly result = computed(() => compute(this.shape(), this.values()));
  protected readonly errorText = computed(() => {
    const r = this.result();
    return r.ok ? '' : this.message(r);
  });
  protected readonly errorDim = computed(() => {
    const r = this.result();
    return r.ok ? null : (r.dim ?? null);
  });
  protected readonly rows = computed(() => {
    const r = this.result();
    if (!r.ok) return [];
    return r.rows.map((row) => ({
      label: this.i18n.t('geo.out.' + row.key),
      formula: row.formula,
      value: this.fmt(row.value) + this.suffix(row.power),
    }));
  });
  protected readonly allText = computed(() => this.rows().map((r) => `${r.label}: ${r.value}`).join('\n'));

  protected readonly targetPower = computed(() => (this.shape().solid ? 3 : 2));
  protected readonly inverse = computed(() => {
    if (this.target().trim() === '') return null;
    const target = parseDecimal(this.target(), this.i18n.lang());
    if (target === null) return { error: this.i18n.t('geo.err.number'), value: null, text: '' };
    const r = solveMain(this.shape(), target, this.values());
    if (!r.ok) return { error: this.message(r), value: null, text: '' };
    return { error: '', value: r.value, text: this.fmt(r.value) + this.suffix(1) };
  });

  protected setShape(id: ShapeId): void {
    this.shapeId.set(id);
    this.texts.set([...shapeById(id).defaults]);
    this.target.set('');
  }
  protected setDim(index: number, value: string): void {
    this.texts.update((t) => t.map((x, i) => (i === index ? value : x)));
  }
  /** Porta il valore ricavato nel campo della dimensione principale. */
  protected useInverse(): void {
    const value = this.inverse()?.value;
    if (value === null || value === undefined) return;
    const index = this.shape().dims.indexOf(this.shape().main);
    this.setDim(index, this.fmt(value, 10));
  }
  protected clear(): void {
    this.texts.set(this.shape().dims.map(() => ''));
    this.target.set('');
  }

  /** «cm», «cm²», «cm³»; niente se l'unità non è indicata. */
  protected suffix(power: number): string {
    const u = this.unit();
    return u === 'none' ? '' : ' ' + u + (power === 2 ? '²' : power === 3 ? '³' : '');
  }
  private fmt(n: number, decimals = 6): string {
    return formatNumber(n, this.i18n.lang(), decimals);
  }
  private message(p: Problem): string {
    const text = this.i18n.t('geo.err.' + p.error);
    return p.dim ? this.i18n.t('geo.err.field', { field: this.i18n.t('geo.dim.' + p.dim), msg: text }) : text;
  }

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    shape: this.shapeId(),
    unit: this.unit(),
    dims: this.texts().map((t) => t.slice(0, 30)),
    target: this.target().slice(0, 30),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<{ shape: ShapeId; unit: Unit; dims: string[]; target: string }>;
    if (s.shape) this.setShape(s.shape);
    if (s.unit) this.unit.set(s.unit);
    if (s.dims?.length === this.shape().dims.length) this.texts.set([...s.dims]);
    if (s.target !== undefined) this.target.set(s.target);
  }

  constructor() {
    this.i18n.register(GEO_DICTIONARIES);
  }
}
