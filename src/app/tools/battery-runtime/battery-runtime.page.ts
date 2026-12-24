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
  capacity, flightClass, flightLimitMah, recharges, runtime, splitHours,
  type CapacityUnit, type LoadUnit,
} from './battery-runtime';
import { BAT_DICTIONARIES } from './battery-runtime.i18n';
import { SHARE_SCHEMA } from './battery-runtime.share';

type Mode = 'runtime' | 'powerbank';

@Component({
  selector: 'app-battery-runtime',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './battery-runtime.page.html',
  styleUrl: './battery-runtime.page.scss',
})
export class BatteryRuntimePage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('runtime');
  protected readonly amount = signal('10000');
  protected readonly unit = signal<CapacityUnit>('mah');
  protected readonly voltage = signal(formatNumber(3.7, this.i18n.lang()));
  protected readonly load = signal('5');
  protected readonly loadUnit = signal<LoadUnit>('w');
  protected readonly efficiency = signal('85');
  protected readonly usable = signal('100');
  protected readonly deviceMah = signal('4000');
  protected readonly deviceVoltage = signal(formatNumber(3.85, this.i18n.lang()));
  protected readonly chargeEfficiency = signal('70');

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'runtime', label: this.i18n.t('bat.mode.runtime') },
    { value: 'powerbank', label: this.i18n.t('bat.mode.powerbank') },
  ]);

  private num(value: string): number {
    return parseDecimal(value, this.i18n.lang()) ?? NaN;
  }

  protected readonly battery = computed(() => capacity(this.num(this.amount()), this.unit(), this.num(this.voltage())));

  private readonly run = computed(() => {
    const b = this.battery();
    if (!b) return null;
    return runtime(b.wh, this.num(this.voltage()), this.num(this.load()), this.loadUnit(), this.num(this.efficiency()), this.num(this.usable()));
  });

  private readonly charge = computed(() => {
    const b = this.battery();
    if (!b) return null;
    return recharges(b.wh, this.num(this.deviceMah()), this.num(this.deviceVoltage()), this.num(this.chargeEfficiency()));
  });

  /** Chiave dell'errore da mostrare: prima la batteria, poi i dati della modalità scelta. */
  protected readonly errorKey = computed(() => {
    if (!this.battery()) return 'battery';
    if (this.mode() === 'runtime') return this.run() ? '' : 'load';
    return this.charge() ? '' : 'device';
  });

  private f(n: number, digits = 2): string {
    return formatNumber(n, this.i18n.lang(), digits);
  }

  protected readonly view = computed(() => {
    const b = this.battery();
    if (!b) return null;
    const v = this.num(this.voltage());
    const flight = flightClass(b.wh);
    return {
      wh: this.f(b.wh) + ' Wh',
      mah: this.f(b.mah, 0) + ' mAh',
      flight,
      limit: this.i18n.t('bat.flight.limit', { mah: this.f(flightLimitMah(v), 0), v: this.f(v) }),
    };
  });

  protected readonly runView = computed(() => {
    const r = this.run();
    if (!r || this.mode() !== 'runtime') return null;
    const d = splitHours(r.hours);
    const parts = [d.days ? this.i18n.t(d.days === 1 ? 'bat.day' : 'bat.days', { n: this.f(d.days, 0) }) : '', d.hours ? d.hours + ' h' : '', d.minutes + ' min'];
    return {
      main: r.hours * 60 < 0.5 ? this.i18n.t('bat.underMinute') : parts.filter(Boolean).join(' '),
      hours: this.f(r.hours) + ' h',
      watts: this.f(r.watts, 3) + ' W',
      used: this.f(r.usedWh) + ' Wh',
    };
  });

  protected readonly chargeView = computed(() => {
    const c = this.charge();
    if (!c || this.mode() !== 'powerbank') return null;
    return {
      main: this.f(c.charges, 1),
      used: this.f(c.usedWh) + ' Wh',
      mah: this.f(c.deviceMah, 0) + ' mAh',
    };
  });

  protected readonly copyText = computed(() => this.runView()?.main ?? this.chargeView()?.main ?? '');

  // Link di condivisione: le impostazioni stanno nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    mode: this.mode,
    amount: this.amount,
    unit: this.unit,
    voltage: this.voltage,
    load: this.load,
    loadUnit: this.loadUnit,
    efficiency: this.efficiency,
    usable: this.usable,
    deviceMah: this.deviceMah,
    deviceVoltage: this.deviceVoltage,
    chargeEfficiency: this.chargeEfficiency,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(BAT_DICTIONARIES);
  }

  protected reset(): void {
    this.amount.set('10000');
    this.unit.set('mah');
    this.voltage.set(formatNumber(3.7, this.i18n.lang()));
    this.load.set('5');
    this.loadUnit.set('w');
    this.efficiency.set('85');
    this.usable.set('100');
    this.deviceMah.set('4000');
    this.deviceVoltage.set(formatNumber(3.85, this.i18n.lang()));
    this.chargeEfficiency.set('70');
  }
}
