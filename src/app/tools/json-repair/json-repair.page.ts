// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MAX_INPUT, repairJson, type Indent, type RepairResult } from './json-repair';
import { JRP_DICTIONARIES } from './json-repair.i18n';
import { SHARE_SCHEMA } from './json-repair.share';

const SAMPLE = `Ecco i dati richiesti:
\`\`\`json
{
  name: 'Ada Lovelace',
  "born": 1815,
  "active": True,
  "tags": ["math" "code",],  // prima programmatrice
  "note": NaN,
  "address": {"city": "London"
`;

@Component({
  selector: 'app-json-repair',
  imports: [CopyButton, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './json-repair.page.html',
  styleUrl: './json-repair.page.scss',
})
export class JsonRepairPage {
  protected readonly i18n = inject(I18nService);

  protected readonly input = signal('');
  protected readonly indent = signal<Indent>('pretty');
  /** File scelto troppo grande: non viene nemmeno letto. */
  private readonly fileTooLarge = signal(false);

  protected readonly indents = computed<SegmentOption<Indent>[]>(() => [
    { value: 'pretty', label: this.i18n.t('jrp.indent.pretty') },
    { value: 'compact', label: this.i18n.t('jrp.indent.compact') },
  ]);

  private readonly result = computed<RepairResult | null>(() => {
    if (this.fileTooLarge()) return { ok: false, error: 'tooLarge', line: 1 };
    return this.input().trim() ? repairJson(this.input(), this.indent()) : null;
  });

  protected readonly output = computed(() => {
    const r = this.result();
    return r?.ok ? r.output : '';
  });

  protected readonly error = computed(() => {
    const r = this.result();
    if (!r || r.ok) return '';
    return this.i18n.t('jrp.err.' + r.error, { line: r.line, max: this.number(MAX_INPUT) });
  });

  protected readonly summary = computed(() => {
    const r = this.result();
    if (!r?.ok) return '';
    if (!r.total) return this.i18n.t('jrp.clean');
    const done = this.i18n.t(r.total === 1 ? 'jrp.fixed.one' : 'jrp.fixed', { n: this.number(r.total) });
    if (!r.doubts) return done;
    return `${done} ${this.i18n.t(r.doubts === 1 ? 'jrp.doubts.one' : 'jrp.doubts', { n: this.number(r.doubts) })}`;
  });

  protected readonly fixes = computed(() => {
    const r = this.result();
    return r?.ok
      ? r.fixes.map((f) => ({
          line: this.i18n.t('jrp.line', { line: f.line }),
          text: this.i18n.t('jrp.fix.' + f.code, { detail: f.detail }),
          doubt: f.doubt,
        }))
      : [];
  });

  protected readonly hidden = computed(() => {
    const r = this.result();
    return r?.ok ? r.total - r.fixes.length : 0;
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ indent: this.indent() });

  constructor() {
    this.i18n.register(JRP_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const { indent } = data;
    if (indent === 'pretty' || indent === 'compact') this.indent.set(indent);
  }

  protected setInput(value: string): void {
    this.fileTooLarge.set(false);
    this.input.set(value);
  }

  protected async onFile(event: Event): Promise<void> {
    const field = event.target as HTMLInputElement;
    const file = field.files?.[0];
    field.value = '';
    if (!file) return;
    // in UTF-8 un carattere occupa al massimo 4 byte
    if (file.size > MAX_INPUT * 4) {
      this.input.set('');
      this.fileTooLarge.set(true);
      return;
    }
    this.setInput(await file.text());
  }

  protected loadSample(): void {
    this.setInput(SAMPLE);
  }

  protected download(): void {
    const text = this.output();
    if (text) saveBytes(new TextEncoder().encode(text + '\n'), this.i18n.t('jrp.filename'), 'application/json');
  }

  private number(n: number): string {
    return new Intl.NumberFormat(this.i18n.locale()).format(n);
  }
}
