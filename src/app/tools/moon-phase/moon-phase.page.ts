// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, afterNextRender, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatNumber } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { isValidZone } from '../timezone-converter/timezones';
import { MOO_DICTIONARIES } from './moon-phase.i18n';
import { SHARE_SCHEMA } from './moon-phase.share';
import {
  addMonths, dayPhase, formatDate, illumination, instantOf, isWaxing, localFields, monthCalendar, moonAge, moonPath, nextPhases, parseDate,
} from './moon-phase';

@Component({
  selector: 'app-moon-phase',
  imports: [ShareLink, PrivacyNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './moon-phase.page.html',
  styleUrl: './moon-phase.page.scss',
})
export class MoonPhasePage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  /** Vuote nel prerender: data e ora correnti si mettono solo nel browser. */
  protected readonly dateText = signal('');
  protected readonly timeText = signal('');
  protected readonly south = signal(false);
  protected readonly zone = signal('UTC');

  private readonly date = computed(() => parseDate(this.dateText()));
  private readonly instant = computed(() => instantOf(this.dateText(), this.timeText(), this.zone()));
  protected readonly dateError = computed(() => this.dateText() !== '' && this.date() === null);

  protected readonly now = computed(() => {
    const date = this.date();
    const ms = this.instant();
    if (!date || ms === null) return null;
    const { name } = dayPhase(date, this.zone());
    const fraction = illumination(ms);
    return {
      name: this.i18n.t('moo.phase.' + name),
      path: this.path(fraction, isWaxing(name)),
      percent: this.percent(fraction, 1),
      age: this.i18n.t('moo.days', { d: formatNumber(moonAge(ms), this.i18n.lang(), 1) }),
    };
  });

  protected readonly upcoming = computed(() => {
    const ms = this.instant();
    if (ms === null) return [];
    return nextPhases(ms, 4).map((e) => ({
      type: e.type,
      name: this.i18n.t('moo.phase.' + e.type),
      path: this.path({ new: 0, first: 0.5, full: 1, last: 0.5 }[e.type], e.type === 'first'),
      when: this.formatter({ weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(e.ms),
    }));
  });

  private readonly monthKey = computed(() => this.dateText().slice(0, 7));
  private readonly month = computed(() => {
    const first = parseDate(this.monthKey() + '-01');
    return first ? monthCalendar(first.y, first.m, this.zone()) : [];
  });
  protected readonly weeks = computed(() =>
    this.month().map((week) =>
      week.map((c) => {
        if (!c) return null;
        const name = this.i18n.t('moo.phase.' + c.name);
        const percent = this.percent(c.fraction, 0);
        const date = formatDate(c.date);
        return {
          date,
          day: c.date.d,
          path: this.path(c.fraction, isWaxing(c.name)),
          percent,
          phase: name,
          main: c.event !== null,
          label: this.i18n.t('moo.cell', { day: c.date.d, phase: name, percent }),
        };
      }),
    ),
  );
  /** Le fasi principali del mese scritte per esteso: nel calendario si riconoscono solo dal disegno. */
  protected readonly monthEvents = computed(() => {
    const format = this.formatter({ day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    return this.month()
      .flat()
      .flatMap((c) => (c?.event ? [{ type: c.event.type, name: this.i18n.t('moo.phase.' + c.event.type), when: format.format(c.event.ms) }] : []));
  });
  protected readonly monthLabel = computed(() => {
    const first = parseDate(this.monthKey() + '-01');
    if (!first) return '';
    return new Intl.DateTimeFormat(this.i18n.locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(first.y, first.m - 1, 1));
  });
  protected readonly weekdays = computed(() => {
    const short = new Intl.DateTimeFormat(this.i18n.locale(), { weekday: 'short', timeZone: 'UTC' });
    const long = new Intl.DateTimeFormat(this.i18n.locale(), { weekday: 'long', timeZone: 'UTC' });
    // il 5 gennaio 2026 è un lunedì
    return Array.from({ length: 7 }, (_, i) => Date.UTC(2026, 0, 5 + i)).map((ms) => ({ short: short.format(ms), long: long.format(ms) }));
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    ...(this.date() ? { date: this.dateText(), time: this.timeText() } : {}),
    south: this.south(),
  });

  constructor() {
    this.i18n.register(MOO_DICTIONARIES);
    // il fuso e l'ora del visitatore esistono solo nel browser: il prerender resta uguale per tutti
    afterNextRender(() => {
      const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (own && isValidZone(own)) this.zone.set(own);
      this.setNow();
    });
  }

  protected restoreShared(data: ShareData): void {
    const { date, time, south } = data;
    if (typeof date === 'string') this.dateText.set(date);
    if (typeof time === 'string') this.timeText.set(time);
    if (typeof south === 'boolean') this.south.set(south);
  }

  protected setNow(): void {
    if (!this.browser) return;
    const { date, time } = localFields(Date.now(), this.zone());
    this.dateText.set(date);
    this.timeText.set(time);
  }

  protected shiftMonth(months: number): void {
    const date = this.date();
    if (!date) return;
    const next = formatDate(addMonths(date, months));
    if (parseDate(next)) this.dateText.set(next);
  }

  private path(fraction: number, waxing: boolean): string {
    // nell'emisfero sud la Luna si vede capovolta
    return moonPath(fraction, waxing !== this.south());
  }

  private percent(fraction: number, decimals: number): string {
    return formatNumber(fraction * 100, this.i18n.lang(), decimals) + '%';
  }

  private formatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
    return new Intl.DateTimeFormat(this.i18n.locale(), { ...options, timeZone: this.zone() });
  }
}
