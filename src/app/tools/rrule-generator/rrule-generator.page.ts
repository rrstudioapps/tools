// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { ZONES, isValidZone } from '../ics-vcard-generator/ics-vcard-generator';
import {
  DAYS, FREQS, MAX_EXDATES, MAX_INPUT, RruleError, buildIcs, clockText, expand, explain, formFromRule, formatRule, isoDate,
  newRule, parseBlock, parseClock, parseDay, parseExdates, parseRule, ruleFromForm, sortByDay,
  type ByDay, type Form, type Rule, type Start,
} from './rrule-generator';
import { RRL_DICTIONARIES } from './rrule-generator.i18n';
import { SHARE_SCHEMA } from './rrule-generator.share';

interface Problem {
  field: 'rule' | 'start' | 'time' | 'exdates';
  text: string;
}
type Result = { ok: true; rule: Rule; start: Start; exdates: number[] } | { ok: false; problem: Problem };

const INITIAL: Form = {
  ...formFromRule(newRule('WEEKLY'), false, 'Europe/Rome'),
  days: [0],
};

@Component({
  selector: 'app-rrule-generator',
  imports: [CopyButton, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rrule-generator.page.html',
  styleUrl: './rrule-generator.page.scss',
})
export class RruleGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly freqs = FREQS;
  protected readonly weekdays = [0, 1, 2, 3, 4, 5, 6];
  protected readonly months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  protected readonly positions = [1, 2, 3, 4, 5, -1, -2, -3];
  protected readonly limits = [10, 25, 100, 500];
  protected readonly maxInput = MAX_INPUT;

  protected readonly form = signal<Form>(INITIAL);
  protected readonly startDate = signal('2027-01-04');
  protected readonly startTime = signal('09:00');
  protected readonly allDay = signal(false);
  protected readonly zone = signal('Europe/Rome');
  protected readonly title = signal('');
  protected readonly duration = signal('60');
  protected readonly exdates = signal('');
  protected readonly limit = signal(10);
  protected readonly from = signal('');

  protected readonly pickPosition = signal(1);
  protected readonly pickDay = signal(0);

  protected readonly importText = signal('');
  protected readonly importError = signal('');
  protected readonly imported = signal(false);

  protected readonly zones = computed<string[]>(() => {
    const list: string[] = [...ZONES];
    return list.includes(this.zone()) ? list : [...list, this.zone()];
  });

  protected readonly result = computed<Result>(() => {
    const fail = (field: Problem['field'], text: string): Result => ({ ok: false, problem: { field, text } });
    const day = parseDay(this.startDate());
    if (day === null) return fail('start', this.i18n.t('rrl.err.start'));
    const time = this.allDay() ? 0 : parseClock(this.startTime());
    if (time === null) return fail('time', this.i18n.t('rrl.err.time'));
    const ex = parseExdates(this.exdates());
    if (ex.bad.length) return fail('exdates', this.i18n.t('rrl.err.exdates', { detail: ex.bad.slice(0, 5).join(', ') }));
    try {
      const rule = ruleFromForm(this.form(), this.allDay(), this.zone());
      return { ok: true, rule, start: { day, time, allDay: this.allDay(), zone: this.zone() }, exdates: ex.days };
    } catch (e) {
      return fail('rule', this.errorText(e));
    }
  });

  protected readonly problem = computed(() => {
    const r = this.result();
    return r.ok ? null : r.problem;
  });
  protected readonly ruleText = computed(() => {
    const r = this.result();
    return r.ok ? formatRule(r.rule) : '';
  });

  private readonly monthNames = computed(() => {
    const f = new Intl.DateTimeFormat(this.i18n.locale(), { month: 'long', timeZone: 'UTC' });
    return this.months.map((m) => f.format(Date.UTC(2027, m - 1, 1)));
  });
  private readonly dayNames = computed(() => {
    const f = new Intl.DateTimeFormat(this.i18n.locale(), { weekday: 'long', timeZone: 'UTC' });
    // il 4 gennaio 2027 è un lunedì
    return this.weekdays.map((d) => f.format(Date.UTC(2027, 0, 4 + d)));
  });
  private readonly dateFormat = computed(
    () => new Intl.DateTimeFormat(this.i18n.locale(), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
  );
  private formatDay(day: number): string {
    return this.dateFormat().format(day * 86_400_000);
  }

  protected readonly meaning = computed(() => {
    const r = this.result();
    if (!r.ok) return '';
    return explain(r.rule, r.start, {
      t: (k, p) => this.i18n.t(k, p),
      month: (m) => this.monthNames()[m - 1],
      weekday: (d) => this.dayNames()[d],
      date: (d) => this.formatDay(d),
    });
  });

  protected readonly occurrences = computed(() => {
    const r = this.result();
    if (!r.ok) return null;
    const from = parseDay(this.from());
    const out = expand(r.rule, r.start, { limit: this.limit(), exdates: new Set(r.exdates), from: from ?? undefined });
    return {
      rows: out.days.map((d) => ({ iso: isoDate(d), text: this.formatDay(d) })),
      more: out.more,
      mismatch: out.first !== null && out.first !== r.start.day ? { iso: isoDate(out.first), text: this.formatDay(out.first) } : null,
    };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    rule: this.ruleText(),
    date: this.startDate(),
    time: this.startTime(),
    allDay: this.allDay(),
    zone: this.zone(),
    ex: parseExdates(this.exdates()).days.map(isoDate).join(' ').slice(0, 2200),
  });

  constructor() {
    this.i18n.register(RRL_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['date'] === 'string') this.startDate.set(s['date']);
    if (typeof s['time'] === 'string') this.startTime.set(s['time']);
    if (typeof s['allDay'] === 'boolean') this.allDay.set(s['allDay']);
    if (typeof s['zone'] === 'string' && this.knownZone(s['zone'])) this.zone.set(s['zone']);
    if (typeof s['ex'] === 'string') this.exdates.set(s['ex'].split(' ').join('\n'));
    if (typeof s['rule'] === 'string' && s['rule']) {
      try {
        this.form.set(formFromRule(parseRule(s['rule']), this.allDay(), this.zone()));
      } catch {
        // link modificato a mano: resta la regola iniziale
      }
    }
  }

  private knownZone(zone: string): boolean {
    return zone === 'floating' || zone === 'UTC' || isValidZone(zone);
  }

  private errorText(e: unknown): string {
    if (!(e instanceof RruleError)) throw e;
    return this.i18n.t('rrl.err.' + e.code, { detail: e.detail });
  }

  protected set<K extends keyof Form>(key: K, value: Form[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
    this.imported.set(false);
  }

  protected toggle(key: 'days' | 'months', value: number): void {
    const list = this.form()[key];
    this.set(key, list.includes(value) ? list.filter((v) => v !== value) : [...list, value].sort((a, b) => a - b));
  }

  protected addOrdinal(): void {
    this.set('ordinals', sortByDay([...this.form().ordinals, { day: this.pickDay(), n: this.pickPosition() }]).slice(0, 20));
  }

  protected removeOrdinal(item: ByDay): void {
    this.set('ordinals', this.form().ordinals.filter((o) => o !== item));
  }

  protected weekdayName(d: number): string {
    return this.dayNames()[d];
  }

  protected monthName(m: number): string {
    return this.monthNames()[m - 1];
  }

  protected positionName(n: number): string {
    if (n === -1) return this.i18n.t('rrl.ordinal.last');
    return this.i18n.t(n > 0 ? 'rrl.ordinal.fromStart' : 'rrl.ordinal.fromEnd', { n: Math.abs(n) });
  }

  protected ordinalName(o: ByDay): string {
    return `${this.positionName(o.n)} ${this.weekdayName(o.day)} (${o.n}${DAYS[o.day]})`;
  }

  protected useFirst(iso: string): void {
    this.startDate.set(iso);
  }

  protected readRule(): void {
    this.imported.set(false);
    try {
      const block = parseBlock(this.importText());
      if (block.start) {
        this.startDate.set(isoDate(block.start.day));
        this.startTime.set(clockText(block.start.time));
        this.allDay.set(block.start.allDay);
        this.zone.set(block.start.zone);
      }
      this.form.set(formFromRule(block.rule, this.allDay(), this.zone()));
      if (block.exdates.length) this.exdates.set(block.exdates.slice(0, MAX_EXDATES).map(isoDate).join('\n'));
      this.importError.set('');
      this.imported.set(true);
    } catch (e) {
      this.importError.set(this.errorText(e));
    }
  }

  protected download(): void {
    const r = this.result();
    if (!r.ok) return;
    const ics = buildIcs(
      {
        title: this.title().trim() || this.i18n.t('rrl.title.default'),
        duration: Math.min(100_000, Math.max(0, Number(this.duration()) || 0)),
        start: r.start,
        rule: r.rule,
        exdates: r.exdates,
      },
      Date.now(),
    );
    const name = this.i18n.lang() === 'it' ? 'ricorrenza.ics' : 'recurrence.ics';
    saveBytes(new TextEncoder().encode(ics), name, 'text/calendar;charset=utf-8');
  }
}
