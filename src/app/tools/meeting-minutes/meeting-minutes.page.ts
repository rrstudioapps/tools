// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { safeFileName, saveBytes } from '../../shared/download';
import { PrintButton } from '../../shared/print-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { unsupportedChars } from '../cv-builder/pdf-flow';
import {
  MAX_ACTIONS, MAX_LONG, MAX_SHORT, buildDoc, duration, emptyAction, emptyMinutes, formatDuration, isEmptyDoc, toMarkdown, toPlainText,
  type Action, type Minutes, type MinutesLabels,
} from './meeting-minutes';
import { MMT_DICTIONARIES } from './meeting-minutes.i18n';
import { SHARE_SCHEMA } from './meeting-minutes.share';

type TextKey = Exclude<keyof Minutes, 'actions'>;

@Component({
  selector: 'app-meeting-minutes',
  imports: [ShareLink, PrivacyNote, CopyButton, PrintButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './meeting-minutes.page.html',
  styleUrl: './meeting-minutes.page.scss',
})
export class MeetingMinutesPage {
  protected readonly i18n = inject(I18nService);

  protected readonly data = signal<Minutes>(emptyMinutes());
  protected readonly signatures = signal(true);
  protected readonly busy = signal(false);
  protected readonly pdfError = signal(false);
  protected readonly done = signal(false);

  protected readonly maxShort = MAX_SHORT;
  protected readonly maxLong = MAX_LONG;
  protected readonly maxActions = MAX_ACTIONS;
  protected readonly headFields = [
    { key: 'date', type: 'date' },
    { key: 'start', type: 'time' },
    { key: 'end', type: 'time' },
    { key: 'place', type: 'text' },
    { key: 'chair', type: 'text' },
    { key: 'secretary', type: 'text' },
  ] as const;
  protected readonly areas = [
    { key: 'present', rows: 4, hint: 'mmt.people.hint' },
    { key: 'absent', rows: 2, hint: 'mmt.people.hint' },
    { key: 'agenda', rows: 4, hint: 'mmt.agenda.hint' },
    { key: 'notes', rows: 6, hint: '' },
    { key: 'decisions', rows: 3, hint: 'mmt.decisions.hint' },
  ] as const;

  private readonly labels = computed<MinutesLabels>(() => {
    const t = (key: string) => this.i18n.t(key);
    return {
      heading: t('mmt.doc.heading'), date: t('mmt.date'), time: t('mmt.doc.time'), duration: t('mmt.duration'), place: t('mmt.place'),
      chair: t('mmt.chair'), secretary: t('mmt.secretary'), present: t('mmt.present'), absent: t('mmt.absent'), agenda: t('mmt.agenda'),
      notes: t('mmt.notes'), decisions: t('mmt.decisions'), actions: t('mmt.actions'), what: t('mmt.what'), who: t('mmt.who'),
      due: t('mmt.due'), next: t('mmt.next'),
    };
  });
  protected readonly doc = computed(() => buildDoc(this.data(), this.labels()));
  protected readonly empty = computed(() => isEmptyDoc(this.doc()));
  protected readonly markdown = computed(() => (this.empty() ? '' : toMarkdown(this.doc(), this.labels())));
  protected readonly plain = computed(() => (this.empty() ? '' : toPlainText(this.doc(), this.labels())));
  private readonly span = computed(() => duration(this.data().start, this.data().end));
  protected readonly timeError = computed(() => this.span().kind === 'invalid');
  protected readonly durationText = computed(() => {
    const d = this.span();
    return d.kind === 'ok' ? this.i18n.t('mmt.duration.value', { value: formatDuration(d.minutes) }) : '';
  });
  protected readonly lost = computed(() => {
    const d = this.data();
    const texts = [d.title, d.place, d.chair, d.secretary, d.present, d.absent, d.agenda, d.notes, d.decisions, d.next];
    return unsupportedChars([...texts, ...d.actions.flatMap((a) => [a.what, a.who])]).join(' ');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ signatures: this.signatures() });
  protected restoreShared(data: ShareData): void {
    if (typeof data['signatures'] === 'boolean') this.signatures.set(data['signatures']);
  }

  constructor() {
    this.i18n.register(MMT_DICTIONARIES);
  }

  private update(change: (d: Minutes) => Minutes): void {
    this.data.update(change);
    this.done.set(false);
    this.pdfError.set(false);
  }

  protected set(key: TextKey, value: string): void {
    this.update((d) => ({ ...d, [key]: value }));
  }

  protected setAction(index: number, key: keyof Action, value: string): void {
    this.update((d) => ({ ...d, actions: d.actions.map((a, i) => (i === index ? { ...a, [key]: value } : a)) }));
  }

  protected addAction(): void {
    if (this.data().actions.length < MAX_ACTIONS) this.update((d) => ({ ...d, actions: [...d.actions, emptyAction()] }));
  }

  protected removeAction(index: number): void {
    this.update((d) => ({ ...d, actions: d.actions.filter((_, i) => i !== index) }));
  }

  protected clear(): void {
    this.update(() => emptyMinutes());
  }

  protected async download(): Promise<void> {
    if (this.empty() || this.busy()) return;
    this.busy.set(true);
    this.pdfError.set(false);
    this.done.set(false);
    try {
      const doc = this.doc();
      const labels = this.labels();
      const base = this.i18n.t('mmt.file');
      const name = safeFileName([base, this.data().date, this.data().title.trim()].filter(Boolean).join('-'), base);
      const { buildMinutesPdf } = await import('./meeting-minutes-pdf');
      saveBytes(await buildMinutesPdf(doc, labels, this.signatures()), `${name}.pdf`, 'application/pdf');
      this.done.set(true);
    } catch {
      this.pdfError.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
