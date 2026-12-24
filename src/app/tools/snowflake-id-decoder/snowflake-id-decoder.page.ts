// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  type Decoded, type Kind, type Part, type Platform, type SnowflakeOptions, KINDS, MAX_IDS, PLATFORMS,
  decode, firstId, parseDate, splitIds,
} from './snowflake-id-decoder';
import { SNW_DICTIONARIES } from './snowflake-id-decoder.i18n';
import { SHARE_SCHEMA } from './snowflake-id-decoder.share';

interface Row {
  label: string;
  value: string;
}
interface View {
  input: string;
  error: string;
  title: string;
  rows: Row[];
}

@Component({
  selector: 'app-snowflake-id-decoder',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './snowflake-id-decoder.page.html',
  styleUrl: './snowflake-id-decoder.page.scss',
})
export class SnowflakeIdDecoderPage {
  protected readonly i18n = inject(I18nService);

  protected readonly kinds = KINDS;
  protected readonly platforms = PLATFORMS;
  protected readonly maxIds = MAX_IDS;

  protected readonly ids = signal('');
  protected readonly kind = signal<Kind>('auto');
  protected readonly platform = signal<Platform>('discord');
  protected readonly epoch = signal('2020-01-01T00:00:00Z');
  protected readonly shift = signal('22');
  protected readonly when = signal('');

  private readonly options = computed<SnowflakeOptions | null>(() => {
    const platform = this.platform();
    if (platform !== 'custom') return { platform, epoch: 0, shift: 22 };
    const epoch = parseDate(this.epoch());
    const shift = Number(this.shift());
    return epoch === null || !Number.isInteger(shift) || shift < 1 || shift > 40 ? null : { platform, epoch, shift };
  });
  protected readonly optionsError = computed(() => (this.options() ? '' : this.i18n.t('snw.err.custom')));

  private readonly list = computed(() => splitIds(this.ids()));
  protected readonly tooMany = computed(() => this.list().length > MAX_IDS);

  protected readonly views = computed<View[]>(() => {
    const options = this.options();
    if (!options) return [];
    return this.list()
      .slice(0, MAX_IDS)
      .map((id) => {
        const r = decode(id, this.kind(), options);
        if (!r.ok) return { input: r.input, error: this.i18n.t('snw.err.' + r.error), title: '', rows: [] };
        return { input: r.data.input, error: '', title: this.title(r.data), rows: this.rows(r.data) };
      });
  });

  protected readonly copyText = computed(() =>
    this.views()
      .map((v) => [v.input, v.error || v.title, ...v.rows.map((r) => `${r.label}: ${r.value}`)].join('\n'))
      .join('\n\n'),
  );

  protected readonly first = computed(() => {
    const options = this.options();
    if (!this.when().trim() || !options) return { id: '', error: '' };
    const ms = parseDate(this.when());
    if (ms === null) return { id: '', error: this.i18n.t('snw.err.when') };
    const id = firstId(ms, options);
    return id === null ? { id: '', error: this.i18n.t('snw.err.whenRange') } : { id, error: '' };
  });

  // Link di condivisione: identificatori e impostazioni, nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { ids: this.ids, kind: this.kind, platform: this.platform, epoch: this.epoch, shift: this.shift, when: this.when };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(SNW_DICTIONARIES);
  }

  private title(d: Decoded): string {
    const name = this.i18n.t('snw.kind.' + d.kind);
    if (d.version !== undefined) return `${name} v${d.version}`;
    return d.kind === 'snowflake' ? `${name} (${this.i18n.t('snw.platform.' + this.platform())})` : name;
  }

  private rows(d: Decoded): Row[] {
    const t = (key: string) => this.i18n.t(key);
    const rows: Row[] = [];
    if (d.ms === null || d.iso === null) {
      rows.push({ label: t('snw.date'), value: t('snw.noDate') });
    } else {
      // fuso del browser: si arriva qui solo dopo che l'utente ha scritto qualcosa, mai nel prerender
      const local = new Intl.DateTimeFormat(this.i18n.lang() === 'it' ? 'it-IT' : 'en-GB', {
        dateStyle: 'full', timeStyle: 'long',
      }).format(d.ms);
      rows.push(
        { label: t('snw.utc'), value: d.iso },
        { label: t('snw.local'), value: local },
        { label: t('snw.unix'), value: String(Math.floor(d.ms / 1000)) },
        { label: t('snw.unixMs'), value: String(d.ms) },
      );
    }
    return rows.concat(d.parts.map((p) => ({ label: t('snw.part.' + p.name), value: this.partValue(p) })));
  }

  private partValue(p: Part): string {
    return p.name === 'nodeType' ? this.i18n.t('snw.node.' + p.value) : p.value;
  }

  protected example(): void {
    this.kind.set('auto');
    this.platform.set('discord');
    this.ids.set('175928847299117063\n017f22e2-79b0-7cc3-98c4-dc0c0c07398f\n01ARYZ6S41TSV4RRFFQ69G5FAV\n507f1f77bcf86cd799439011');
  }

  protected clear(): void {
    this.ids.set('');
    this.when.set('');
  }
}
