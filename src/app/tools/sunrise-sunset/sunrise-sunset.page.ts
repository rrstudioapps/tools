// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, afterNextRender, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { isValidZone, listZones, partsInZone } from '../timezone-converter/timezones';
import { CITIES, type City } from './sunrise-sunset.cities';
import { SNR_DICTIONARIES } from './sunrise-sunset.i18n';
import { CUSTOM, SHARE_SCHEMA } from './sunrise-sunset.share';
import { KINDS, formatClock, formatDate, formatDuration, parseDate, sunDay, sunMonth, toCsv, type Crossing, type SunDay, type TwilightKind } from './sunrise-sunset';

type GeoStatus = 'idle' | 'asking' | 'ok' | 'denied' | 'unavailable';

const ROME = CITIES.find((c) => c.id === 'roma')!;

@Component({
  selector: 'app-sunrise-sunset',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sunrise-sunset.page.html',
  styleUrl: './sunrise-sunset.page.scss',
})
export class SunriseSunsetPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly custom = CUSTOM;
  protected readonly cityId = signal(ROME.id);
  protected readonly latText = signal(formatNumber(ROME.lat, this.i18n.lang(), 4));
  protected readonly lonText = signal(formatNumber(ROME.lon, this.i18n.lang(), 4));
  protected readonly zone = signal(ROME.zone);
  /** Vuota nel prerender: la data di oggi si mette solo nel browser. */
  protected readonly dateText = signal('');
  protected readonly geo = signal<GeoStatus>('idle');
  /** Le coordinate attuali vengono dal dispositivo: non entrano nel link. */
  private readonly fromDevice = signal(false);
  protected readonly zones = signal<string[]>([ROME.zone]);

  protected readonly italian = computed(() => this.cityOptions('it'));
  protected readonly worldwide = computed(() => this.cityOptions('world'));

  protected readonly lat = computed(() => this.coordinate(this.latText(), 90));
  protected readonly lon = computed(() => this.coordinate(this.lonText(), 180));
  private readonly date = computed(() => parseDate(this.dateText()));
  protected readonly dateError = computed(() => this.dateText() !== '' && this.date() === null);

  protected readonly day = computed<SunDay | null>(() => {
    const date = this.date();
    const lat = this.lat();
    const lon = this.lon();
    return date && lat !== null && lon !== null ? sunDay(date, lat, lon, this.zone()) : null;
  });

  /** Il mese dipende da anno e mese, non dal giorno scelto. */
  private readonly monthKey = computed(() => this.dateText().slice(0, 7));
  private readonly monthDays = computed<SunDay[]>(() => {
    const first = parseDate(this.monthKey() + '-01');
    const lat = this.lat();
    const lon = this.lon();
    return first && lat !== null && lon !== null ? sunMonth(first.y, first.m, lat, lon, this.zone()) : [];
  });
  protected readonly monthRows = computed(() =>
    this.monthDays().map((r) => ({
      date: formatDate(r.date),
      day: r.date.d,
      rise: this.moment(r, 'rise'),
      noon: formatClock(r.noon, this.zone(), r.date),
      set: this.moment(r, 'set'),
      length: formatDuration(r.dayMinutes),
    })),
  );
  protected readonly monthLabel = computed(() => {
    const first = parseDate(this.monthKey() + '-01');
    if (!first) return '';
    return new Intl.DateTimeFormat(this.i18n.locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(first.y, first.m - 1, 1));
  });
  private readonly table = computed(() => [
    ['date', 'sunrise', 'noon', 'sunset', 'length'].map((k) => this.i18n.t('snr.col.' + k)),
    ...this.monthRows().map((r) => [r.date, r.rise, r.noon, r.set, r.length]),
  ]);
  protected readonly tableText = computed(() => this.table().map((r) => r.join('\t')).join('\n'));

  protected readonly summary = computed(() => {
    const r = this.day();
    if (!r) return null;
    const sun = r.events.sun;
    return {
      rise: this.moment(r, 'rise'),
      noon: formatClock(r.noon, this.zone(), r.date),
      set: this.moment(r, 'set'),
      length: formatDuration(r.dayMinutes),
      polar: sun.state === 'up' ? 'snr.polar.up' : sun.state === 'down' ? 'snr.polar.down' : '',
    };
  });
  protected readonly twilights = computed(() => {
    const r = this.day();
    if (!r) return [];
    return KINDS.filter((k) => k !== 'sun').map((kind) => ({
      kind,
      dawn: this.twilightText(r, kind, 'rise'),
      dusk: this.twilightText(r, kind, 'set'),
    }));
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const date: ShareData = this.date() ? { date: this.dateText() } : {};
    if (this.fromDevice()) return date;
    if (this.cityId() !== CUSTOM) return { ...date, city: this.cityId() };
    return { ...date, city: CUSTOM, lat: this.latText(), lon: this.lonText(), zone: this.zone() };
  };

  /** Cambia a ogni scelta del luogo: una risposta di geolocalizzazione arrivata dopo si ignora. */
  private geoRequest = 0;

  constructor() {
    this.i18n.register(SNR_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.geoRequest++);
    afterNextRender(() => {
      const zones = listZones();
      this.zones.set(zones.includes(this.zone()) ? zones : [this.zone(), ...zones]);
      this.today();
    });
  }

  protected restoreShared(data: ShareData): void {
    const { city, lat, lon, zone, date } = data;
    if (typeof city === 'string') {
      if (city !== CUSTOM) this.selectCity(city);
      else {
        this.cityId.set(CUSTOM);
        if (typeof lat === 'string') this.latText.set(lat);
        if (typeof lon === 'string') this.lonText.set(lon);
        if (typeof zone === 'string') this.setZone(zone);
      }
    }
    if (typeof date === 'string') this.dateText.set(date);
  }

  protected today(): void {
    if (!this.browser) return;
    const p = partsInZone(Date.now(), this.zone());
    this.dateText.set(formatDate(p));
  }

  protected selectCity(id: string): void {
    this.forgetDevice();
    this.cityId.set(id);
    const city = CITIES.find((c) => c.id === id);
    if (!city) return;
    this.latText.set(this.coordinateText(city.lat));
    this.lonText.set(this.coordinateText(city.lon));
    this.setZone(city.zone);
  }

  protected editCoordinate(which: 'lat' | 'lon', value: string): void {
    this.forgetDevice();
    this.cityId.set(CUSTOM);
    (which === 'lat' ? this.latText : this.lonText).set(value);
  }

  protected setZone(zone: string): void {
    if (!isValidZone(zone)) return;
    this.zones.update((z) => (z.includes(zone) ? z : [zone, ...z]));
    this.zone.set(zone);
  }

  protected chooseZone(zone: string): void {
    this.cityId.set(CUSTOM);
    this.setZone(zone);
  }

  /** Posizione del dispositivo: solo alla pressione del pulsante. */
  protected locate(): void {
    if (!this.browser) return;
    if (!navigator.geolocation) {
      this.geo.set('unavailable');
      return;
    }
    const request = ++this.geoRequest;
    this.geo.set('asking');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (request !== this.geoRequest) return;
        this.geo.set('ok');
        this.fromDevice.set(true);
        this.cityId.set(CUSTOM);
        this.latText.set(this.coordinateText(Math.round(pos.coords.latitude * 1e4) / 1e4));
        this.lonText.set(this.coordinateText(Math.round(pos.coords.longitude * 1e4) / 1e4));
        this.setZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
      },
      (error) => {
        if (request !== this.geoRequest) return;
        this.geo.set(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable');
      },
      { timeout: 15000, maximumAge: 600000 },
    );
  }

  protected download(): void {
    if (!this.monthRows().length) return;
    const it = this.i18n.lang() === 'it';
    // BOM: Excel altrimenti legge male le lettere accentate
    const text = '\uFEFF' + toCsv(this.table(), it ? ';' : ',');
    saveBytes(new TextEncoder().encode(text), `${it ? 'alba-tramonto' : 'sunrise-sunset'}-${this.monthKey()}.csv`, 'text/csv;charset=utf-8');
  }

  private forgetDevice(): void {
    this.geoRequest++;
    this.fromDevice.set(false);
    this.geo.set('idle');
  }

  private cityOptions(group: City['group']): { id: string; name: string }[] {
    const lang = this.i18n.lang();
    return CITIES.filter((c) => c.group === group)
      .map((c) => ({ id: c.id, name: c[lang] }))
      .sort((a, b) => a.name.localeCompare(b.name, lang));
  }

  private coordinate(text: string, limit: number): number | null {
    // le coordinate non hanno migliaia: punto e virgola valgono entrambi come decimale
    const n = parseDecimal(text.replace(',', '.'), 'en');
    return n !== null && Math.abs(n) <= limit ? n : null;
  }

  private coordinateText(n: number): string {
    return formatNumber(n, this.i18n.lang(), 4);
  }

  private moment(r: SunDay, side: 'rise' | 'set'): string {
    return formatClock(r.events.sun[side], this.zone(), r.date);
  }

  private twilightText(r: SunDay, kind: TwilightKind, side: 'rise' | 'set'): string {
    const c: Crossing = r.events[kind];
    if (c.state !== 'normal') return this.i18n.t(c.state === 'up' ? 'snr.always.above' : 'snr.always.below');
    return formatClock(c[side], this.zone(), r.date);
  }
}
