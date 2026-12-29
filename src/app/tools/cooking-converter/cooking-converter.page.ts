// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal, type WritableSignal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { readQty,
  GAS_MARKS, INGREDIENTS, INGREDIENT_IDS, MAX_AMOUNT, MAX_RECIPE_CHARS, UNITS, convertAll, formatQty, oven, panArea, scaleRecipe,
  type CupStandard, type Ingredient, type OvenUnit, type PanShape, type Unit,
} from './cooking-converter';
import { COOKING_DICTIONARIES } from './cooking-converter.i18n';
import { SHARE_SCHEMA } from './cooking-converter.share';

type Mode = 'convert' | 'oven' | 'recipe' | 'pan';

@Component({
  selector: 'app-cooking-converter',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cooking-converter.page.html',
  styleUrl: './cooking-converter.page.scss',
})
export class CookingConverterPage {
  protected readonly i18n = inject(I18nService);

  protected readonly units = UNITS;
  protected readonly ingredients = INGREDIENT_IDS;
  protected readonly gasMarks = GAS_MARKS;
  protected readonly maxRecipe = MAX_RECIPE_CHARS;
  protected readonly ovenUnits: readonly OvenUnit[] = ['c', 'fan', 'f', 'gas'];
  protected readonly shapes: readonly PanShape[] = ['round', 'square', 'rect'];

  protected readonly mode = signal<Mode>('convert');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    (['convert', 'oven', 'recipe', 'pan'] as const).map((value) => ({ value, label: this.i18n.t('cko.mode.' + value) })),
  );

  // --- dosi ---
  protected readonly amount = signal('1');
  protected readonly unit = signal<Unit>('cup');
  protected readonly ingredient = signal<Ingredient>('flour');
  protected readonly customDensity = signal('1');
  protected readonly std = signal<CupStandard>('us');
  protected readonly stds = computed<SegmentOption<CupStandard>[]>(() => [
    { value: 'us', label: this.i18n.t('cko.std.us') },
    { value: 'metric', label: this.i18n.t('cko.std.metric') },
  ]);
  protected readonly amountValue = computed(() => this.num(this.amount(), 0, MAX_AMOUNT));
  protected readonly density = computed(() => {
    const id = this.ingredient();
    if (id !== 'custom') return INGREDIENTS[id];
    return this.num(this.customDensity(), 0.01, 25);
  });
  protected readonly densityText = computed(() => {
    const d = this.density();
    return d === null ? '' : formatQty(d, this.i18n.lang());
  });
  protected readonly rows = computed(() => {
    const amount = this.amountValue();
    const density = this.density();
    if (amount === null || density === null) return [];
    const all = convertAll(amount, this.unit(), density, this.std());
    return UNITS.filter((u) => u !== this.unit()).map((u) => ({ unit: u, value: formatQty(all[u], this.i18n.lang()) }));
  });
  protected readonly rowsText = computed(() => this.rows().map((r) => `${r.value} ${this.i18n.t('cko.unit.' + r.unit)}`).join('\n'));

  // --- forno ---
  protected readonly temp = signal('180');
  protected readonly tempUnit = signal<OvenUnit>('c');
  protected readonly gas = signal(5);
  protected readonly ovenResult = computed(() => {
    if (this.tempUnit() === 'gas') return oven(this.gas(), 'gas');
    const t = parseDecimal(this.temp(), this.i18n.lang());
    return t === null ? null : oven(t, this.tempUnit());
  });

  // --- ricetta ---
  protected readonly recipe = signal('');
  protected readonly from = signal('4');
  protected readonly to = signal('6');
  protected readonly fromValue = computed(() => this.num(this.from(), 0.1, 1000));
  protected readonly toValue = computed(() => this.num(this.to(), 0.1, 1000));
  protected readonly scaled = computed(() => {
    const from = this.fromValue();
    const to = this.toValue();
    if (from === null || to === null || !this.recipe().trim()) return null;
    return scaleRecipe(this.recipe(), to / from, this.i18n.lang());
  });

  // --- teglie ---
  protected readonly panFrom = signal<PanShape>('round');
  protected readonly panTo = signal<PanShape>('round');
  protected readonly a1 = signal('24');
  protected readonly b1 = signal('20');
  protected readonly a2 = signal('28');
  protected readonly b2 = signal('20');
  protected readonly pans = computed(() => [
    { n: 1, shape: this.panFrom, a: this.a1, b: this.b1, area: this.area(this.panFrom(), this.a1(), this.b1()) },
    { n: 2, shape: this.panTo, a: this.a2, b: this.b2, area: this.area(this.panTo(), this.a2(), this.b2()) },
  ]);
  protected readonly panResult = computed(() => {
    const [one, two] = this.pans();
    if (one.area === null || two.area === null) return null;
    const lang = this.i18n.lang();
    return { factor: formatQty(two.area / one.area, lang), from: formatQty(one.area, lang), to: formatQty(two.area, lang) };
  });

  // --- link ---
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    amount: this.amount().slice(0, 20),
    unit: this.unit(),
    ingredient: this.ingredient(),
    density: this.customDensity().slice(0, 10),
    std: this.std(),
    temp: this.temp().slice(0, 10),
    tempUnit: this.tempUnit(),
    gas: this.gas(),
    recipe: this.recipe().slice(0, MAX_RECIPE_CHARS),
    from: this.from().slice(0, 6),
    to: this.to().slice(0, 6),
    panFrom: this.panFrom(),
    panTo: this.panTo(),
    a1: this.a1().slice(0, 8),
    b1: this.b1().slice(0, 8),
    a2: this.a2().slice(0, 8),
    b2: this.b2().slice(0, 8),
  });

  constructor() {
    this.i18n.register(COOKING_DICTIONARIES);
  }

  /** I valori arrivano già controllati dallo schema. */
  protected restoreShared(data: ShareData): void {
    const set = <T>(key: string, target: WritableSignal<T>) => {
      if (data[key] !== undefined) target.set(data[key] as T);
    };
    set('mode', this.mode);
    set('amount', this.amount);
    set('unit', this.unit);
    set('ingredient', this.ingredient);
    set('density', this.customDensity);
    set('std', this.std);
    set('temp', this.temp);
    set('tempUnit', this.tempUnit);
    set('gas', this.gas);
    set('recipe', this.recipe);
    set('from', this.from);
    set('to', this.to);
    set('panFrom', this.panFrom);
    set('panTo', this.panTo);
    set('a1', this.a1);
    set('b1', this.b1);
    set('a2', this.a2);
    set('b2', this.b2);
  }

  private num(text: string, min: number, max: number): number | null {
    const n = readQty(text, this.i18n.lang()); // anche «1/2» e «1 1/2»
    return n !== null && n >= min && n <= max ? n : null;
  }

  private area(shape: PanShape, a: string, b: string): number | null {
    const lang = this.i18n.lang();
    return panArea({ shape, a: parseDecimal(a, lang) ?? 0, b: parseDecimal(b, lang) ?? 0 });
  }
}
