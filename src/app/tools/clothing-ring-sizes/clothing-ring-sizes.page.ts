// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  CLOTHING, RING_SYSTEMS, SHOE_SYSTEMS, footLength, parseUkRing, ringCircumference, ringSizes, shoeSizes, suggestSize,
  type Gender, type RingSystem, type ShoeSystem,
} from './clothing-ring-sizes';
import { CRS_DICTIONARIES } from './clothing-ring-sizes.i18n';
import { SHARE_SCHEMA } from './clothing-ring-sizes.share';

type Mode = 'ring' | 'shoes' | 'clothing';

interface Item {
  id: string;
  label: string;
  value: string;
}

interface Outcome {
  error: string;
  items: Item[];
}

const EMPTY: Outcome = { error: '', items: [] };

@Component({
  selector: 'app-clothing-ring-sizes',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './clothing-ring-sizes.page.html',
  styleUrl: './clothing-ring-sizes.page.scss',
})
export class ClothingRingSizesPage {
  protected readonly i18n = inject(I18nService);

  protected readonly ringSystems = RING_SYSTEMS;
  protected readonly shoeSystems = SHOE_SYSTEMS;
  protected readonly measures = ['chest', 'waist', 'hips'] as const;

  protected readonly mode = signal<Mode>('ring');
  protected readonly ringSystem = signal<RingSystem>('diameter');
  protected readonly ringValue = signal('17');
  protected readonly shoeSystem = signal<ShoeSystem>('cm');
  protected readonly shoeValue = signal('26');
  protected readonly gender = signal<Gender>('women');
  protected readonly chest = signal('');
  protected readonly waist = signal('');
  protected readonly hips = signal('');

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'ring', label: this.i18n.t('crs.mode.ring') },
    { value: 'shoes', label: this.i18n.t('crs.mode.shoes') },
    { value: 'clothing', label: this.i18n.t('crs.mode.clothing') },
  ]);
  protected readonly genders = computed<SegmentOption<Gender>[]>(() => [
    { value: 'women', label: this.i18n.t('crs.gender.women') },
    { value: 'men', label: this.i18n.t('crs.gender.men') },
  ]);

  private readonly ring = computed<Outcome>(() => {
    const text = this.ringValue().trim();
    if (!text) return EMPTY;
    const system = this.ringSystem();
    const value = system === 'uk' ? parseUkRing(text) : parseDecimal(text, this.i18n.lang());
    if (value === null) return this.fail(system === 'uk' ? 'crs.err.uk' : 'crs.err.number');
    const circumference = ringCircumference(system, value);
    if (circumference === null) return this.fail('crs.err.ring');
    const s = ringSizes(circumference);
    return this.outcome([
      ['diameter', this.num(s.diameter, 1) + ' mm'],
      ['circumference', this.num(s.circumference, 1) + ' mm'],
      ['iso', String(s.iso)],
      ['it', this.optional(s.it)],
      ['us', this.optional(s.us)],
      ['uk', s.uk ?? '—'],
    ], 'crs.ring.');
  });

  private readonly shoes = computed<Outcome>(() => {
    const text = this.shoeValue().trim();
    if (!text) return EMPTY;
    const value = parseDecimal(text, this.i18n.lang());
    if (value === null) return this.fail('crs.err.number');
    const cm = footLength(this.shoeSystem(), value);
    if (cm === null) return this.fail('crs.err.shoe');
    const s = shoeSizes(cm);
    return this.outcome([
      ['cm', this.num(s.cm, 1) + ' cm'],
      ['eu', this.num(s.eu, 1)],
      ['uk', this.num(s.uk, 1)],
      ['usm', this.num(s.usm, 1)],
      ['usw', this.num(s.usw, 1)],
    ], 'crs.shoe.');
  });

  /** Riga suggerita nella tabella (-1 se nessuna). */
  protected readonly suggested = computed(() => this.clothing().index);

  private readonly clothing = computed<Outcome & { index: number; mixed: boolean }>(() => {
    const none = { ...EMPTY, index: -1, mixed: false };
    const read = (text: string): number | null => (text.trim() ? (parseDecimal(text, this.i18n.lang()) ?? NaN) : null);
    const measures = { chest: read(this.chest()), waist: read(this.waist()), hips: read(this.hips()) };
    if (Object.values(measures).some((v) => v !== null && !(v >= 30 && v <= 250))) {
      return { ...none, ...this.fail('crs.err.measure') };
    }
    const found = suggestSize(this.gender(), measures);
    if (!found) return none;
    if (found.index < 0) return { ...none, ...this.fail('crs.err.over') };
    const r = CLOTHING[this.gender()][found.index];
    return {
      ...this.outcome([
        ['letter', r.letter],
        ['it', String(r.it)],
        ['fr', String(r.fr)],
        ['de', String(r.de)],
        ['uk', String(r.uk)],
        ['us', String(r.us)],
      ], 'crs.col.'),
      index: found.index,
      mixed: found.mixed,
    };
  });

  protected readonly result = computed<Outcome>(() => {
    const m = this.mode();
    return m === 'ring' ? this.ring() : m === 'shoes' ? this.shoes() : this.clothing();
  });
  protected readonly mixed = computed(() => this.mode() === 'clothing' && this.clothing().mixed);
  protected readonly copyText = computed(() => this.result().items.map((i) => i.label + ': ' + i.value).join('\n'));

  protected readonly table = computed(() => CLOTHING[this.gender()]);
  /** Tabella di riferimento degli anelli: misure italiane pari da 4 a 30. */
  protected readonly ringTable = computed(() =>
    Array.from({ length: 14 }, (_, i) => {
      const s = ringSizes(44 + i * 2);
      return { it: s.it, iso: s.iso, diameter: this.num(s.diameter, 1), us: this.optional(s.us), uk: s.uk ?? '—' };
    }),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    mode: this.mode, ringSystem: this.ringSystem, ringValue: this.ringValue, shoeSystem: this.shoeSystem,
    shoeValue: this.shoeValue, gender: this.gender, chest: this.chest, waist: this.waist, hips: this.hips,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(CRS_DICTIONARIES);
  }

  protected measure(key: 'chest' | 'waist' | 'hips') {
    return { chest: this.chest, waist: this.waist, hips: this.hips }[key];
  }

  protected clear(): void {
    const m = this.mode();
    const fields = m === 'ring' ? [this.ringValue] : m === 'shoes' ? [this.shoeValue] : [this.chest, this.waist, this.hips];
    for (const field of fields) field.set('');
  }

  private num(n: number, decimals: number): string {
    return formatNumber(n, this.i18n.lang(), decimals);
  }

  private optional(n: number | null): string {
    return n === null ? '—' : this.num(n, 2);
  }

  private fail(key: string): Outcome {
    return { error: this.i18n.t(key), items: [] };
  }

  private outcome(pairs: [string, string][], prefix: string): Outcome {
    return { error: '', items: pairs.map(([id, value]) => ({ id, value, label: this.i18n.t(prefix + id) })) };
  }
}
