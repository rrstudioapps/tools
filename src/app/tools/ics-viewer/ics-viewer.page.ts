// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes, safeFileName } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { ICW_DICTIONARIES } from './ics-viewer.i18n';
import { NEXT_COUNTS, SHARE_SCHEMA, ZONE_MODES } from './ics-viewer.share';
import {
  MAX_EVENTS, MAX_FILE_BYTES, decodeIcs, describeRule, isoWall, matches, occurrences, parseCalendar, parseDateValue, shownSpan, toCsv,
  type CalEvent, type Calendar, type ParseResult, type Shown, type ZoneMode,
} from './ics-viewer';

const ROW_LIMIT = 500;

type ReadError = Extract<ParseResult, { ok: false }>['error'] | 'read';

interface Row {
  event: CalEvent;
  id: number;
  title: string;
  start: string;
  end: string;
  repeat: string;
  note: string;
}

@Component({
  selector: 'app-ics-viewer',
  imports: [FileDrop, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ics-viewer.page.html',
  styleUrl: './ics-viewer.page.scss',
})
export class IcsViewerPage {
  protected readonly i18n = inject(I18nService);

  protected readonly zoneModes = ZONE_MODES;
  protected readonly counts = NEXT_COUNTS;
  protected readonly maxEvents = MAX_EVENTS;
  protected readonly rowLimit = ROW_LIMIT;

  protected readonly text = signal('');
  protected readonly calendar = signal<Calendar | null>(null);
  protected readonly error = signal<ReadError | null>(null);
  protected readonly query = signal('');
  protected readonly zoneMode = signal<ZoneMode>('original');
  protected readonly nextCount = signal<(typeof NEXT_COUNTS)[number]>('10');
  /** Data «AAAA-MM-GG» da cui elencare le ricorrenze: impostata solo nel browser, al momento della lettura. */
  protected readonly from = signal('');
  protected readonly selected = signal<number | null>(null);
  private localZone = 'UTC';
  private reading = 0;

  /** Eventi che corrispondono alla ricerca, con la posizione nel calendario come identificativo. */
  private readonly filtered = computed(() => {
    const cal = this.calendar();
    if (!cal) return [];
    return cal.events.map((event, id) => ({ event, id })).filter((r) => matches(r.event, this.query()));
  });
  protected readonly total = computed(() => this.calendar()?.events.length ?? 0);
  protected readonly shown = computed(() => this.filtered().length);
  protected readonly rows = computed<Row[]>(() => this.filtered().slice(0, ROW_LIMIT).map((r) => this.row(r.event, r.id)));

  protected readonly detail = computed(() => {
    const cal = this.calendar();
    const id = this.selected();
    const event = cal && id !== null ? cal.events[id] : undefined;
    if (!cal || !event) return null;
    const from = parseDateValue(this.from().replace(/-/g, ''))?.wall ?? event.start.wall;
    const repeats = !!event.rule || event.rdates.length > 0;
    const next = repeats
      ? occurrences(event, cal, from, Number(this.nextCount())).map((wall) => {
          const span = shownSpan(wall, event, cal.zones, this.zoneMode(), this.localZone);
          return this.format(span.start, event.start.dateOnly);
        })
      : [];
    return { event, row: this.row(event, id!), repeats, next };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ zone: this.zoneMode(), next: this.nextCount() });

  constructor() {
    this.i18n.register(ICW_DICTIONARIES);
  }

  protected async openFile(file: File): Promise<void> {
    const turn = ++this.reading;
    if (file.size > MAX_FILE_BYTES) return this.fail('size');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (turn !== this.reading) return;
      this.text.set('');
      this.load(decodeIcs(bytes));
    } catch {
      if (turn === this.reading) this.fail('read');
    }
  }

  protected readText(): void {
    this.reading++;
    this.load(this.text());
  }

  protected clear(): void {
    this.reading++;
    this.text.set('');
    this.calendar.set(null);
    this.error.set(null);
    this.query.set('');
    this.selected.set(null);
  }

  protected toggle(id: number): void {
    this.selected.update((s) => (s === id ? null : id));
  }

  protected setZone(value: string): void {
    this.zoneMode.set(value as ZoneMode);
  }

  protected setCount(value: string): void {
    this.nextCount.set(value as (typeof NEXT_COUNTS)[number]);
  }

  protected restoreShared(data: ShareData): void {
    if (typeof data['zone'] === 'string') this.setZone(data['zone']);
    if (typeof data['next'] === 'string') this.setCount(data['next']);
  }

  protected download(): void {
    const t = (k: string) => this.i18n.t(k);
    const head = ['start', 'end', 'zone', 'allDay', 'title', 'location', 'repeat', 'description'].map((k) => t('icw.col.' + k));
    const cal = this.calendar();
    if (!cal) return;
    const body = this.filtered().map(({ event }) => {
      const span = shownSpan(event.start.wall, event, cal.zones, this.zoneMode(), this.localZone);
      return [
        isoWall(span.start.wall, event.start.dateOnly),
        isoWall(span.end.wall, event.start.dateOnly),
        span.start.zone,
        t(event.start.dateOnly ? 'icw.yes' : 'icw.no'),
        event.title,
        event.location,
        this.repeatText(event),
        event.description,
      ];
    });
    const csv = toCsv([head, ...body], this.i18n.lang() === 'it' ? ';' : ',');
    saveBytes(new TextEncoder().encode('\uFEFF' + csv), safeFileName(cal.name, t('icw.file')) + '.csv', 'text/csv;charset=utf-8');
  }

  private load(source: string): void {
    const result = parseCalendar(source);
    if (!result.ok) return this.fail(result.error);
    const now = new Date();
    this.localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    this.from.set(isoWall(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()), true));
    this.error.set(null);
    this.query.set('');
    this.selected.set(null);
    this.calendar.set(result.calendar);
  }

  private fail(error: ReadError): void {
    this.calendar.set(null);
    this.selected.set(null);
    this.error.set(error);
  }

  private format(value: Shown, dateOnly: boolean): string {
    const opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' };
    if (!dateOnly) Object.assign(opts, { hour: '2-digit', minute: '2-digit' });
    return new Intl.DateTimeFormat(this.i18n.locale(), opts).format(value.wall);
  }

  private repeatText(event: CalEvent): string {
    if (event.rule) return describeRule(event.rule, (k, p) => this.i18n.t(k, p), this.i18n.locale());
    if (event.ruleUnsupported) return this.i18n.t('icw.unsupported', { rule: event.rawRule });
    return event.rdates.length ? this.i18n.t('icw.alsoDates', { n: event.rdates.length }) : '';
  }

  private row(event: CalEvent, id: number): Row {
    const zones = this.calendar()!.zones;
    const span = shownSpan(event.start.wall, event, zones, this.zoneMode(), this.localZone);
    const allDay = event.start.dateOnly;
    const zone = allDay ? this.i18n.t('icw.allDay') : span.start.zone || this.i18n.t('icw.floating');
    const notes = [event.recurrenceId ? this.i18n.t('icw.modified') : '', event.status === 'CANCELLED' ? this.i18n.t('icw.cancelled') : ''];
    return {
      event,
      id,
      title: event.title || this.i18n.t('icw.untitled'),
      start: `${this.format(span.start, allDay)} (${zone})`,
      end: this.format(span.end, allDay),
      repeat: this.repeatText(event),
      note: notes.filter(Boolean).join(' · '),
    };
  }
}
