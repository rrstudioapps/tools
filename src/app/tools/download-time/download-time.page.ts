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
  CONNECTIONS, SIZE_BYTES, SIZE_UNITS, SPEED_UNITS, type SizeUnit, type SpeedUnit, bitsPerSecond, durationParts, parseOverhead,
  sizeInBytes, transferSeconds,
} from './download-time';
import { DLT_DICTIONARIES } from './download-time.i18n';
import { SHARE_SCHEMA } from './download-time.share';

@Component({
  selector: 'app-download-time',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './download-time.page.html',
  styleUrl: './download-time.page.scss',
})
export class DownloadTimePage {
  protected readonly i18n = inject(I18nService);
  protected readonly sizeUnits = SIZE_UNITS;
  protected readonly speedUnits = SPEED_UNITS;

  protected readonly size = signal('4');
  protected readonly sizeUnit = signal<SizeUnit>('GB');
  protected readonly speed = signal('100');
  protected readonly speedUnit = signal<SpeedUnit>('Mbit/s');
  protected readonly overhead = signal('5');

  private readonly parse = (s: string): number | null => parseDecimal(s, this.i18n.lang());
  private readonly bytes = computed(() => sizeInBytes(this.size(), this.sizeUnit(), this.parse));
  private readonly bps = computed(() => bitsPerSecond(this.speed(), this.speedUnit(), this.parse));
  private readonly loss = computed(() => parseOverhead(this.overhead(), this.parse));

  protected readonly sizeError = computed(() => this.size().trim() !== '' && this.bytes() === null);
  protected readonly speedError = computed(() => this.speed().trim() !== '' && this.bps() === null);
  protected readonly overheadError = computed(() => this.loss() === null);

  protected readonly result = computed(() => {
    const bytes = this.bytes();
    const bps = this.bps();
    const loss = this.loss();
    if (bytes === null || bps === null || loss === null) return null;
    const useful = bps * (1 - loss / 100);
    return {
      time: this.duration(transferSeconds(bytes, bps, loss)),
      effective: this.i18n.t('dlt.effective', { mbit: this.quantity(useful / 1e6), mb: this.quantity(useful / 8e6), mib: this.quantity(useful / 8 / SIZE_BYTES.MiB) }),
    };
  });

  /** La stessa dimensione in byte, unità decimali, binarie e megabit. */
  protected readonly equivalents = computed(() => {
    const bytes = this.bytes();
    if (bytes === null) return [];
    return [
      { label: this.i18n.t('dlt.bytes'), value: this.num(bytes, 0) },
      { label: 'MB', value: this.quantity(bytes / SIZE_BYTES.MB) },
      { label: 'MiB', value: this.quantity(bytes / SIZE_BYTES.MiB) },
      { label: 'GB', value: this.quantity(bytes / SIZE_BYTES.GB) },
      { label: 'GiB', value: this.quantity(bytes / SIZE_BYTES.GiB) },
      { label: this.i18n.t('dlt.mbit'), value: this.quantity((bytes * 8) / 1e6) },
    ];
  });

  protected readonly table = computed(() => {
    const bytes = this.bytes();
    const loss = this.loss();
    if (bytes === null || loss === null) return [];
    return CONNECTIONS.map((c) => ({
      id: c.id,
      name: this.i18n.t('dlt.conn.' + c.id),
      speed: this.num(c.bps / 1e6),
      time: this.duration(transferSeconds(bytes, c.bps, loss)),
    }));
  });

  protected readonly copyText = computed(() => {
    const r = this.result();
    if (!r) return '';
    return [
      `${this.size().trim()} ${this.sizeUnit()} @ ${this.speed().trim()} ${this.speedUnit()}: ${r.time}`,
      r.effective,
      '',
      ...this.table().map((c) => `${c.name} (${c.speed} Mbit/s): ${c.time}`),
    ].join('\n');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    size: this.size().slice(0, 30),
    sizeUnit: this.sizeUnit(),
    speed: this.speed().slice(0, 30),
    speedUnit: this.speedUnit(),
    overhead: this.overhead().slice(0, 10),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['size'] === 'string') this.size.set(s['size']);
    if (typeof s['speed'] === 'string') this.speed.set(s['speed']);
    if (typeof s['overhead'] === 'string') this.overhead.set(s['overhead']);
    if (typeof s['sizeUnit'] === 'string') this.setSizeUnit(s['sizeUnit']);
    if (typeof s['speedUnit'] === 'string') this.setSpeedUnit(s['speedUnit']);
  }

  constructor() {
    this.i18n.register(DLT_DICTIONARIES);
  }

  protected setSizeUnit(value: string): void {
    if ((SIZE_UNITS as readonly string[]).includes(value)) this.sizeUnit.set(value as SizeUnit);
  }

  protected setSpeedUnit(value: string): void {
    if ((SPEED_UNITS as readonly string[]).includes(value)) this.speedUnit.set(value as SpeedUnit);
  }

  protected clear(): void {
    this.size.set('');
    this.speed.set('');
    this.overhead.set('5');
  }

  private num(value: number, decimals = 2): string {
    return formatNumber(value, this.i18n.lang(), decimals);
  }

  /** Grandezze convertite: più decimali sotto l'unità, perché i valori piccoli non diventino «0». */
  private quantity(value: number): string {
    return this.num(value, value < 1 ? 9 : 4);
  }

  private duration(seconds: number): string {
    if (seconds < 0.001) return this.i18n.t('dlt.instant');
    // sotto il secondo tre decimali, altrimenti uno
    return durationParts(seconds)
      .map((p) => this.i18n.t('dlt.' + p.unit, { v: this.num(p.value, seconds < 1 ? 3 : 1) }))
      .join(' ');
  }
}
