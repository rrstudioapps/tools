// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { safeFileName, saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './ics-vcard-generator.share';
import { ICV_DICTIONARIES } from './ics-vcard-generator.i18n';
import {
  FREQS, MAX_ENTRIES, REMINDERS, ZONES, buildContact, buildEvent, formattedName,
  type AddressType, type ContactInput, type EmailType, type EventInput, type Freq, type PhoneType, type RepeatEnd, type VcardVersion,
} from './ics-vcard-generator';

type Mode = 'event' | 'contact';

const EMPTY_EVENT: EventInput = {
  title: '', location: '', description: '', allDay: false, startDate: '', startTime: '', endDate: '', endTime: '', zone: 'floating',
  reminder: 'none', freq: 'none', interval: '1', repeatEnd: 'never', count: '10', until: '',
};
const EMPTY_CONTACT: ContactInput = {
  version: '3.0', given: '', family: '', org: '', title: '', phones: [{ type: 'cell', value: '' }], emails: [{ type: 'work', value: '' }],
  addressType: 'work', street: '', city: '', region: '', postcode: '', country: '', url: '', note: '',
};

@Component({
  selector: 'app-ics-vcard-generator',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ics-vcard-generator.page.html',
  styleUrl: './ics-vcard-generator.page.scss',
})
export class IcsVcardGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('event');
  protected readonly event = signal<EventInput>({ ...EMPTY_EVENT });
  protected readonly contact = signal<ContactInput>({ ...EMPTY_CONTACT, phones: [...EMPTY_CONTACT.phones], emails: [...EMPTY_CONTACT.emails] });

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'event', label: this.i18n.t('ics.mode.event') },
    { value: 'contact', label: this.i18n.t('ics.mode.contact') },
  ]);
  protected readonly versions: SegmentOption<VcardVersion>[] = [
    { value: '3.0', label: '3.0' },
    { value: '4.0', label: '4.0' },
  ];
  protected readonly zones = ZONES;
  protected readonly reminders = REMINDERS;
  protected readonly freqs = FREQS.filter((f) => f !== 'none');
  protected readonly maxEntries = MAX_ENTRIES;
  protected readonly phoneTypes: readonly PhoneType[] = ['cell', 'work', 'home', 'fax'];
  protected readonly emailTypes: readonly EmailType[] = ['work', 'home', 'other'];
  protected readonly addressTypes: readonly AddressType[] = ['work', 'home'];
  protected readonly addressFields = [
    { key: 'street', label: 'ics.ct.street' },
    { key: 'city', label: 'ics.ct.city' },
    { key: 'region', label: 'ics.ct.region' },
    { key: 'postcode', label: 'ics.ct.postcode' },
    { key: 'country', label: 'ics.ct.country' },
  ] as const;

  /** Il testo si ricalcola a ogni modifica: DTSTAMP prende l'istante di quel momento. */
  private readonly built = computed(() => (this.mode() === 'event' ? buildEvent(this.event(), Date.now()) : buildContact(this.contact())));
  /** File con a capo CRLF, come richiede il formato (è quello che si scarica). */
  protected readonly fileText = computed(() => {
    const b = this.built();
    return b.ok ? b.text : '';
  });
  /** Lo stesso testo con a capo semplici, per l'anteprima e per la copia. */
  protected readonly shownText = computed(() => this.fileText().replace(/\r\n/g, '\n'));
  protected readonly errorTexts = computed(() => {
    const b = this.built();
    return b.ok ? [] : b.errors.map((e) => this.i18n.t('ics.err.' + e));
  });
  private readonly errorCodes = computed(() => {
    const b = this.built();
    return b.ok ? [] : b.errors;
  });
  protected readonly showZoneHint = computed(() => {
    const e = this.event();
    return this.mode() === 'event' && !e.allDay && e.zone !== 'floating' && e.freq !== 'none';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    version: this.contact().version,
    allDay: this.event().allDay,
    zone: this.event().zone,
    reminder: this.event().reminder,
    freq: this.event().freq,
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (s['mode'] === 'event' || s['mode'] === 'contact') this.mode.set(s['mode']);
    if (s['version'] === '3.0' || s['version'] === '4.0') this.setContact('version', s['version']);
    if (typeof s['allDay'] === 'boolean') this.setEvent('allDay', s['allDay']);
    if (typeof s['zone'] === 'string' && (ZONES as readonly string[]).includes(s['zone'])) this.setEvent('zone', s['zone']);
    if (typeof s['reminder'] === 'string' && (REMINDERS as readonly string[]).includes(s['reminder'])) this.setEvent('reminder', s['reminder']);
    if (typeof s['freq'] === 'string' && (FREQS as readonly string[]).includes(s['freq'])) this.setEvent('freq', s['freq'] as Freq);
  }

  constructor() {
    this.i18n.register(ICV_DICTIONARIES);
  }

  protected setEvent<K extends keyof EventInput>(key: K, value: EventInput[K]): void {
    this.event.update((e) => ({ ...e, [key]: value }));
  }

  protected setContact<K extends keyof ContactInput>(key: K, value: ContactInput[K]): void {
    this.contact.update((c) => ({ ...c, [key]: value }));
  }

  protected setRepeatEnd(value: string): void {
    this.setEvent('repeatEnd', value as RepeatEnd);
  }

  protected setPhone(index: number, key: 'type' | 'value', value: string): void {
    this.contact.update((c) => ({ ...c, phones: c.phones.map((p, i) => (i === index ? { ...p, [key]: value } : p)) as ContactInput['phones'] }));
  }

  protected setEmail(index: number, key: 'type' | 'value', value: string): void {
    this.contact.update((c) => ({ ...c, emails: c.emails.map((p, i) => (i === index ? { ...p, [key]: value } : p)) as ContactInput['emails'] }));
  }

  protected addPhone(): void {
    if (this.contact().phones.length < MAX_ENTRIES) this.contact.update((c) => ({ ...c, phones: [...c.phones, { type: 'cell', value: '' }] }));
  }

  protected addEmail(): void {
    if (this.contact().emails.length < MAX_ENTRIES) this.contact.update((c) => ({ ...c, emails: [...c.emails, { type: 'work', value: '' }] }));
  }

  protected removePhone(index: number): void {
    this.contact.update((c) => ({ ...c, phones: c.phones.filter((_, i) => i !== index) }));
  }

  protected removeEmail(index: number): void {
    this.contact.update((c) => ({ ...c, emails: c.emails.filter((_, i) => i !== index) }));
  }

  protected hasError(code: string): boolean {
    return this.errorCodes().includes(code);
  }

  protected download(): void {
    const text = this.fileText();
    if (!text) return;
    if (this.mode() === 'event') {
      saveBytes(new TextEncoder().encode(text), `${safeFileName(this.event().title, 'event')}.ics`, 'text/calendar;charset=utf-8');
    } else {
      saveBytes(new TextEncoder().encode(text), `${safeFileName(formattedName(this.contact()), 'contact')}.vcf`, 'text/vcard;charset=utf-8');
    }
  }
}
