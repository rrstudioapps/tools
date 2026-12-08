// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { useNow } from '../../shared/clock';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { cityOf, formatOffset, listZones, offsetMinutes, regionOf, searchZones } from '../timezone-converter/timezones';
import {
  DEFAULT_ZONES, MAX_LAPS, MAX_ZONES, WATCH_ZERO, addZone, buildLaps, dayOffset, diffMinutes, elapsedMs, formatClock, formatDiff, formatStopwatch, formatZoneDate,
  isDaytime, lapsToCsv, pauseWatch, removeZone, startWatch, type Watch,
} from './stopwatch-world-clock';
import { SWC_DICTIONARIES } from './stopwatch-world-clock.i18n';
import { SHARE_SCHEMA } from './stopwatch-world-clock.share';

type Tab = 'watch' | 'world';

interface ZoneRow {
  tz: string;
  city: string;
  region: string;
  time: string;
  date: string;
  offset: string;
  diff: string;
  day: boolean;
  dayTag: string;
  local: boolean;
}

/** Aggiornamento del display del cronometro (ms): il valore mostrato è sempre una differenza, non un contatore. */
const TICK_MS = 30;

@Component({
  selector: 'app-stopwatch-world-clock',
  imports: [ShareLink, PrivacyNote, Segmented, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stopwatch-world-clock.page.html',
  styleUrl: './stopwatch-world-clock.page.scss',
})
export class StopwatchWorldClockPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly tab = signal<Tab>('watch');
  protected readonly tabs = computed<SegmentOption<Tab>[]>(() => [
    { value: 'watch', label: this.i18n.t('swc.tab.watch') },
    { value: 'world', label: this.i18n.t('swc.tab.world') },
  ]);

  /** Messaggio per la regione live (avvio, pausa, giri); il display che scorre non è annunciato. */
  protected readonly announce = signal('');

  // --- cronometro ---
  private readonly watch = signal<Watch>(WATCH_ZERO);
  private readonly tick = signal(0);
  private readonly totals = signal<number[]>([]);
  private interval: ReturnType<typeof setInterval> | null = null;
  protected readonly running = computed(() => this.watch().startedAt !== null);
  protected readonly time = computed(() => formatStopwatch(elapsedMs(this.watch(), this.tick())));
  protected readonly started = computed(() => this.watch().accumulated > 0 || this.running());
  /** Dal più recente al più vecchio. */
  protected readonly laps = computed(() => buildLaps(this.totals()).reverse());
  protected readonly maxLaps = MAX_LAPS;
  protected readonly formatLap = formatStopwatch;
  protected readonly lapsFull = computed(() => this.totals().length >= MAX_LAPS);

  // --- orologio mondiale ---
  private readonly allZones = listZones();
  protected readonly localTz = this.browser ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC';
  protected readonly zones = signal<string[]>([...DEFAULT_ZONES]);
  protected readonly query = signal('');
  protected readonly maxZones = MAX_ZONES;
  private readonly now = useNow(1000);
  private readonly locale = computed(() => (this.i18n.lang() === 'it' ? 'it-IT' : 'en-GB'));
  protected readonly results = computed(() => {
    const chosen = this.zones();
    return searchZones(this.query(), this.allZones, this.locale(), 12)
      .filter((z) => !chosen.includes(z))
      .slice(0, 8)
      .map((tz) => ({ tz, name: this.zoneName(tz) }));
  });
  protected readonly rows = computed<ZoneRow[]>(() => {
    const ms = this.now();
    const local = this.localTz;
    const loc = this.locale();
    const rowFor = (tz: string, isLocal: boolean): ZoneRow => {
      const diff = diffMinutes(tz, local, ms);
      const days = dayOffset(ms, tz, local);
      return {
        tz,
        city: cityOf(tz),
        region: regionOf(tz),
        time: formatClock(ms, tz),
        date: formatZoneDate(ms, tz, loc),
        offset: formatOffset(offsetMinutes(tz, ms)),
        diff: isLocal ? '' : diff === 0 ? this.i18n.t('swc.world.same') : this.i18n.t('swc.world.diff', { d: formatDiff(diff) }),
        day: isDaytime(ms, tz),
        dayTag: days > 0 ? this.i18n.t('swc.world.tomorrow') : days < 0 ? this.i18n.t('swc.world.yesterday') : '',
        local: isLocal,
      };
    };
    return [rowFor(local, true), ...this.zones().map((tz) => rowFor(tz, false))];
  });

  // Link di condivisione: scheda ed elenco dei fusi (nessun altro stato)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { tab: this.tab, zones: this.zones };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(SWC_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.stopTicking());
  }

  protected setTab(t: Tab): void {
    this.tab.set(t);
    this.announce.set('');
  }

  // --- azioni del cronometro ---

  private clock(): number {
    return performance.now();
  }

  private startTicking(): void {
    if (!this.browser || this.interval !== null) return;
    this.interval = setInterval(() => this.tick.set(this.clock()), TICK_MS);
  }

  private stopTicking(): void {
    if (this.interval !== null) clearInterval(this.interval);
    this.interval = null;
  }

  protected toggle(): void {
    const now = this.clock();
    if (this.running()) {
      this.watch.update((w) => pauseWatch(w, now));
      this.stopTicking();
      this.tick.set(now);
      this.announce.set(this.i18n.t('swc.watch.stopped', { time: this.time() }));
    } else {
      this.watch.update((w) => startWatch(w, now));
      this.tick.set(now);
      this.startTicking();
      this.announce.set(this.i18n.t('swc.watch.started'));
    }
  }

  protected lap(): void {
    if (!this.running()) return;
    if (this.lapsFull()) {
      this.announce.set(this.i18n.t('swc.watch.max', { n: MAX_LAPS }));
      return;
    }
    const total = elapsedMs(this.watch(), this.clock());
    this.totals.update((t) => [...t, total]);
    const last = this.laps()[0];
    this.announce.set(this.i18n.t('swc.watch.lapped', { n: last.n, lap: formatStopwatch(last.lapMs), total: formatStopwatch(last.totalMs) }));
  }

  protected reset(): void {
    this.stopTicking();
    this.watch.set(WATCH_ZERO);
    this.tick.set(0);
    this.totals.set([]);
    this.announce.set(this.i18n.t('swc.watch.cleared'));
  }

  protected downloadCsv(): void {
    const csv = lapsToCsv(buildLaps(this.totals()), [
      this.i18n.t('swc.lap.n'), this.i18n.t('swc.lap.interval'), this.i18n.t('swc.lap.total'),
      this.i18n.t('swc.csv.interval.ms'), this.i18n.t('swc.csv.total.ms'),
    ]);
    saveBytes(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }), 'stopwatch-laps.csv', 'text/csv');
  }

  // --- azioni dell'orologio mondiale ---

  protected zoneName(tz: string): string {
    const region = regionOf(tz);
    return region ? `${cityOf(tz)} (${region})` : cityOf(tz);
  }

  protected add(tz: string): void {
    this.zones.update((z) => addZone(z, tz));
    this.query.set('');
  }

  protected remove(tz: string): void {
    this.zones.update((z) => removeZone(z, tz));
  }
}
