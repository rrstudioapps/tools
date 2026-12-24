// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_LENGTH_M, doorsWidth, paint, parseCents, perimeter, skirting, tiles, wallpaper, type Opening, type Room,
} from './paint-tile-calculator';
import { PAINT_DICTIONARIES } from './paint-tile-calculator.i18n';
import { MAX_OPENINGS, SHARE_SCHEMA, TEXT_FIELDS, type TextField } from './paint-tile-calculator.share';

type Mode = 'paint' | 'tiles' | 'wallpaper' | 'skirting';

interface OpeningRow {
  id: number;
  width: string;
  height: string;
  count: string;
  door: boolean;
}

interface Field {
  key: TextField;
  min: number;
  max: number;
  int?: boolean;
}

const ROOM: readonly Field[] = [
  { key: 'length', min: 0.1, max: MAX_LENGTH_M },
  { key: 'width', min: 0.1, max: MAX_LENGTH_M },
  { key: 'height', min: 0.1, max: 100 },
];

const OPENING = {
  width: { min: 0.01, max: MAX_LENGTH_M },
  height: { min: 0.01, max: 100 },
  count: { min: 0, max: 100, int: true },
};

const FIELDS: Record<Mode, readonly Field[]> = {
  paint: [...ROOM, { key: 'coats', min: 1, max: 10, int: true }, { key: 'yield', min: 0.5, max: 50 }, { key: 'can', min: 0.1, max: 1000 }],
  tiles: [
    { key: 'area', min: 0.01, max: 100_000 },
    { key: 'tileW', min: 1, max: 400 },
    { key: 'tileH', min: 1, max: 400 },
    { key: 'joint', min: 0, max: 30 },
    { key: 'thickness', min: 1, max: 50 },
    { key: 'waste', min: 0, max: 100 },
    { key: 'perBox', min: 1, max: 10_000, int: true },
  ],
  wallpaper: [
    ...ROOM,
    { key: 'rollW', min: 10, max: 300 },
    { key: 'rollL', min: 1, max: 100 },
    { key: 'repeat', min: 0, max: 300 },
    { key: 'trim', min: 0, max: 100 },
  ],
  skirting: [...ROOM.slice(0, 2), { key: 'barWaste', min: 0, max: 100 }, { key: 'bar', min: 0.1, max: 20 }],
};

const DEFAULTS: Record<TextField, string> = {
  length: '4', width: '3', height: '2.7', coats: '2', yield: '10', can: '2.5',
  area: '12', tileW: '30', tileH: '30', joint: '2', thickness: '8', waste: '10', perBox: '11', price: '',
  rollW: '53', rollL: '10.05', repeat: '0', trim: '10',
  barWaste: '10', bar: '2.4',
};

@Component({
  selector: 'app-paint-tile-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './paint-tile-calculator.page.html',
  styleUrl: './paint-tile-calculator.page.scss',
})
export class PaintTileCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly maxOpenings = MAX_OPENINGS;
  protected readonly mode = signal<Mode>('paint');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    (['paint', 'tiles', 'wallpaper', 'skirting'] as const).map((value) => ({ value, label: this.i18n.t('ptc.mode.' + value) })),
  );
  protected readonly fields = computed(() => FIELDS[this.mode()]);
  protected readonly ceiling = signal(false);
  /** Solo i campi modificati: gli altri restano sul valore predefinito, scritto nella lingua della pagina. */
  private readonly edited = signal<Partial<Record<TextField, string>>>({});
  protected readonly text = computed(() => {
    const it = this.i18n.lang() === 'it';
    const out = {} as Record<TextField, string>;
    for (const f of TEXT_FIELDS) out[f] = this.edited()[f] ?? (it ? DEFAULTS[f].replace('.', ',') : DEFAULTS[f]);
    return out;
  });
  protected readonly values = computed(() => {
    const out: Partial<Record<TextField, number | null>> = {};
    for (const f of this.fields()) out[f.key] = this.num(this.text()[f.key], f);
    return out;
  });
  private readonly valid = computed(() => this.fields().every((f) => this.values()[f.key] !== null));

  protected readonly openings = signal<OpeningRow[]>(
    [
      { id: 1, width: '0.9', height: '2.1', count: '1', door: true },
      { id: 2, width: '1.2', height: '1.4', count: '1', door: false },
    ].map((o) => (this.i18n.lang() === 'it' ? { ...o, width: o.width.replace('.', ','), height: o.height.replace('.', ',') } : o)),
  );
  private nextId = 3;
  /** null se almeno una riga non è valida. */
  protected readonly openingList = computed<Opening[] | null>(() => {
    const out: Opening[] = [];
    for (const o of this.openings()) {
      const width = this.num(o.width, OPENING.width);
      const height = this.num(o.height, OPENING.height);
      const count = this.num(o.count, OPENING.count);
      if (width === null || height === null || count === null) return null;
      out.push({ width, height, count, door: o.door });
    }
    return out;
  });
  protected readonly usesOpenings = computed(() => this.mode() === 'paint' || this.mode() === 'skirting');

  protected readonly priceCents = computed(() => (this.text().price.trim() ? parseCents(this.text().price) : null));
  protected readonly priceError = computed(() => this.text().price.trim() !== '' && this.priceCents() === null);

  /** Righe del risultato, oppure la chiave dell'errore. */
  protected readonly result = computed<{ rows: { key: string; value: string }[] } | { error: string }>(() => {
    const openings = this.openingList();
    if (!this.valid() || (this.usesOpenings() && !openings)) return { error: 'ptc.err.fields' };
    const v = this.values() as Record<TextField, number>;
    const fmt = (n: number, dec = 2) => formatNumber(n, this.i18n.lang(), dec);
    const row = (key: string, value: string) => ({ key: 'ptc.out.' + key, value });
    const room = (): Room => ({ length: v.length, width: v.width, height: v.height });
    switch (this.mode()) {
      case 'paint': {
        const r = paint(room(), openings!, this.ceiling(), v.coats, v.yield, v.can);
        if (!r) return { error: 'ptc.err.openings' };
        return { rows: [row('area', `${fmt(r.area)} m²`), row('liters', `${fmt(r.liters)} l`), row('cans', String(r.cans))] };
      }
      case 'tiles': {
        const r = tiles({
          areaM2: v.area, widthCm: v.tileW, heightCm: v.tileH, jointMm: v.joint, thicknessMm: v.thickness, wastePct: v.waste, perBox: v.perBox,
        });
        const rows = [row('tiles', String(r.tiles)), row('boxes', String(r.boxes)), row('spare', String(r.spare))];
        if (r.groutKg > 0) rows.push(row('grout', `${fmt(r.groutKg)} kg`));
        const cents = this.priceCents();
        if (cents !== null) rows.push(row('cost', this.money(cents * r.boxes)));
        return { rows };
      }
      case 'wallpaper': {
        const r = wallpaper({
          perimeterM: perimeter(room()), heightM: v.height, rollWidthCm: v.rollW, rollLengthM: v.rollL, repeatCm: v.repeat, trimCm: v.trim,
        });
        if (!r) return { error: 'ptc.err.strip' };
        return {
          rows: [row('rolls', String(r.rolls)), row('strips', String(r.strips)), row('perRoll', String(r.stripsPerRoll)), row('strip', `${fmt(r.stripCm, 1)} cm`)],
        };
      }
      case 'skirting': {
        const r = skirting(perimeter({ ...room(), height: 0 }), doorsWidth(openings!), v.barWaste, v.bar);
        if (!r) return { error: 'ptc.err.doors' };
        return { rows: [row('bars', String(r.bars)), row('meters', `${fmt(r.meters)} m`), row('total', `${fmt(r.total)} m`)] };
      }
    }
  });
  protected readonly rows = computed(() => {
    const r = this.result();
    return 'rows' in r ? r.rows : [];
  });
  protected readonly error = computed(() => {
    const r = this.result();
    return 'error' in r ? r.error : '';
  });
  protected readonly copyText = computed(() => this.rows().map((r) => `${this.i18n.t(r.key)}: ${r.value}`).join('\n'));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const data: ShareData = {
      mode: this.mode(),
      ceiling: this.ceiling(),
      openings: this.openings().map((o) => [o.width, o.height, o.count, o.door ? '1' : '0'].map((s) => s.slice(0, 8).replaceAll(';', '')).join(';')),
    };
    for (const f of TEXT_FIELDS) data[f] = this.text()[f].slice(0, 10);
    return data;
  };

  constructor() {
    this.i18n.register(PAINT_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (data['mode'] !== undefined) this.mode.set(data['mode'] as Mode);
    if (typeof data['ceiling'] === 'boolean') this.ceiling.set(data['ceiling']);
    const edited: Partial<Record<TextField, string>> = {};
    for (const f of TEXT_FIELDS) if (typeof data[f] === 'string') edited[f] = data[f];
    this.edited.set(edited);
    if (Array.isArray(data['openings'])) {
      this.openings.set(
        data['openings'].map((s) => {
          const [width = '', height = '', count = '', door = ''] = s.split(';');
          return { id: this.nextId++, width, height, count, door: door === '1' };
        }),
      );
    }
  }

  protected openingBad(o: OpeningRow, key: keyof typeof OPENING): boolean {
    return this.num(o[key], OPENING[key]) === null;
  }

  protected setText(key: TextField, value: string): void {
    this.edited.update((e) => ({ ...e, [key]: value }));
  }

  protected setOpening(id: number, patch: Partial<OpeningRow>): void {
    this.openings.update((list) => list.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  }

  protected addOpening(): void {
    if (this.openings().length >= MAX_OPENINGS) return;
    this.openings.update((list) => [...list, { id: this.nextId++, width: '1', height: '1', count: '1', door: false }]);
  }

  protected removeOpening(id: number): void {
    this.openings.update((list) => list.filter((o) => o.id !== id));
  }

  private num(text: string, f: { min: number; max: number; int?: boolean }): number | null {
    const n = parseDecimal(text, this.i18n.lang());
    return n !== null && n >= f.min && n <= f.max && (!f.int || Number.isInteger(n)) ? n : null;
  }

  private money(cents: number): string {
    return new Intl.NumberFormat(this.i18n.locale(), { style: 'currency', currency: 'EUR' }).format(cents / 100);
  }
}
