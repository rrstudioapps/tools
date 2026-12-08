// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_SPLITS, PRESET_MM, RIEGEL_TARGETS_MM, computeRun, distanceHundredths, formatPace, formatTime, parseDistance, parsePace,
  parseTime, riegelTime, splits, unitMm, type Mode, type PresetId, type Unit,
} from './pace-calculator';
import { PCC_DICTIONARIES } from './pace-calculator.i18n';
import { SHARE_SCHEMA } from './pace-calculator.share';

const MODES: Mode[] = ['distance-time', 'distance-pace', 'time-pace'];
const PRESETS: PresetId[] = ['5k', '10k', 'half', 'marathon', 'custom'];

@Component({
  selector: 'app-pace-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pace-calculator.page.html',
  styleUrl: './pace-calculator.page.scss',
})
export class PaceCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly unit = signal<Unit>('km');
  protected readonly units = computed<SegmentOption<Unit>[]>(() => [
    { value: 'km', label: this.i18n.t('pcc.unit.km') },
    { value: 'mi', label: this.i18n.t('pcc.unit.mi') },
  ]);
  protected readonly mode = signal<Mode>('distance-time');
  protected readonly modes = MODES;
  protected readonly preset = signal<PresetId>('10k');
  protected readonly presets = PRESETS;
  protected readonly distance = signal('10');
  protected readonly time = signal('50:00');
  protected readonly pace = signal('5:30');

  protected readonly usesDistance = computed(() => this.mode() !== 'time-pace');
  protected readonly usesTime = computed(() => this.mode() !== 'distance-pace');
  protected readonly usesPace = computed(() => this.mode() !== 'distance-time');

  private readonly distanceMm = computed(() => {
    const p = this.preset();
    return p === 'custom' ? parseDistance(this.distance(), this.unit()) : PRESET_MM[p];
  });
  private readonly timeSec = computed(() => parseTime(this.time()));
  private readonly paceSec = computed(() => parsePace(this.pace()));

  protected readonly distanceBad = computed(() => this.usesDistance() && this.preset() === 'custom' && this.distance().trim() !== '' && this.distanceMm() === null);
  protected readonly timeBad = computed(() => this.usesTime() && this.time().trim() !== '' && this.timeSec() === null);
  protected readonly paceBad = computed(() => this.usesPace() && this.pace().trim() !== '' && this.paceSec() === null);

  private readonly result = computed(() => {
    const m = this.mode();
    const d = this.distanceMm();
    const t = this.timeSec();
    const p = this.paceSec();
    const a = m === 'time-pace' ? t : d;
    const b = m === 'distance-time' ? t : p;
    if (a === null || b === null) return null;
    return computeRun(m, this.unit(), a, b);
  });

  protected readonly error = computed(() => {
    const r = this.result();
    return r && !r.ok ? 'pcc.err.' + r.error : null;
  });

  private fmtNum(n: number, frac: number): string {
    return formatNumber(n, this.i18n.lang(), frac);
  }

  /** Risultato formattato (null se mancano dati o c'è un errore). */
  protected readonly view = computed(() => {
    const r = this.result();
    if (!r || !r.ok) return null;
    const v = r.value;
    const u = this.unit();
    return {
      distance: this.fmtNum(distanceHundredths(v.distanceMm, u) / 100, 2),
      time: formatTime(v.timeSec),
      paceKm: formatPace(v.paceKm),
      paceMi: formatPace(v.paceMi),
      kmh: this.fmtNum(v.kmh100 / 100, 2),
      mph: this.fmtNum(v.mph100 / 100, 2),
      run: v,
    };
  });

  protected readonly splitRows = computed(() => {
    const v = this.view();
    if (!v) return { rows: [], truncated: false };
    const u = this.unit();
    const s = splits(v.run, u);
    return {
      truncated: s.truncated,
      rows: s.rows.map((r, i) => ({
        key: i,
        label: this.fmtNum(distanceHundredths(r.distanceMm, u) / 100, 2),
        cumulative: formatTime(r.cumulative),
        split: formatTime(r.split),
        partial: r.partial,
      })),
    };
  });

  protected readonly estimates = computed(() => {
    const v = this.view();
    if (!v) return [];
    const u = this.unit();
    const um = unitMm(u);
    return RIEGEL_TARGETS_MM.map((target) => {
      const sec = riegelTime(v.run.timeSec, v.run.distanceMm, target);
      const pace = Math.round((sec * um) / target);
      return {
        key: target,
        label: this.targetLabel(target),
        time: formatTime(sec),
        pace: formatPace(pace),
      };
    });
  });

  private targetLabel(mm: number): string {
    if (mm === PRESET_MM.half) return this.i18n.t('pcc.preset.half');
    if (mm === PRESET_MM.marathon) return this.i18n.t('pcc.preset.marathon');
    if (mm === 1_609_344) return this.i18n.t('pcc.mile');
    return `${mm / 1_000_000} km`;
  }

  protected readonly paceUnitLabel = computed(() => this.i18n.t(this.unit() === 'km' ? 'pcc.perKm' : 'pcc.perMi'));

  protected readonly copyText = computed(() => {
    const v = this.view();
    if (!v) return '';
    const t = (k: string) => this.i18n.t(k);
    const u = t(this.unit() === 'km' ? 'pcc.unit.km.short' : 'pcc.unit.mi.short');
    return [
      `${t('pcc.distance')}: ${v.distance} ${u}`,
      `${t('pcc.time')}: ${v.time}`,
      `${t('pcc.pace')}: ${v.paceKm} ${t('pcc.perKm')} · ${v.paceMi} ${t('pcc.perMi')}`,
      `${t('pcc.speed')}: ${v.kmh} km/h · ${v.mph} mph`,
    ].join('\n');
  });

  protected readonly maxSplits = MAX_SPLITS;
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { unit: this.unit, mode: this.mode, preset: this.preset, distance: this.distance, time: this.time, pace: this.pace };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(PCC_DICTIONARIES);
  }

  protected setMode(value: string): void {
    if ((MODES as string[]).includes(value)) this.mode.set(value as Mode);
  }

  protected setPreset(value: string): void {
    if ((PRESETS as string[]).includes(value)) this.preset.set(value as PresetId);
  }

  protected clear(): void {
    this.distance.set('');
    this.time.set('');
    this.pace.set('');
    this.preset.set('custom');
  }
}
