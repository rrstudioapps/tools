// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { encodeQr } from '../qr-code/qr-encoder';
import { drawToCanvas, toSvg, type RenderOptions } from '../qr-code/qr-render';
import {
  EPC_VERSIONS,
  MAX_BYTES,
  MAX_NAME,
  MAX_TEXT,
  buildTransfer,
  type EpcVersion,
  type TransferInput,
} from './qr-bonifico';
import { QBO_DICTIONARIES } from './qr-bonifico.i18n';
import { SHARE_SCHEMA } from './qr-bonifico.share';

const EMPTY: Omit<TransferInput, 'version'> = {
  name: '',
  iban: '',
  bic: '',
  amount: '',
  purpose: '',
  text: '',
};
type TextKey = keyof typeof EMPTY;
const RENDER: RenderOptions = { margin: 4, fg: '#000000', bg: '#ffffff' };
const PNG_SIZE = 800;

@Component({
  selector: 'app-qr-bonifico',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './qr-bonifico.page.html',
  styleUrl: './qr-bonifico.page.scss',
})
export class QrBonificoPage {
  protected readonly i18n = inject(I18nService);

  protected readonly maxName = MAX_NAME;
  protected readonly maxText = MAX_TEXT;
  protected readonly maxBytes = MAX_BYTES;
  protected readonly versions: SegmentOption<EpcVersion>[] = EPC_VERSIONS.map((v) => ({
    value: v,
    label: v,
  }));
  protected readonly version = signal<EpcVersion>('002');
  protected readonly fields = signal({ ...EMPTY });
  protected readonly started = computed(() =>
    Object.values(this.fields()).some((v) => v.trim() !== ''),
  );

  private readonly result = computed(() =>
    buildTransfer({ version: this.version(), ...this.fields() }, this.i18n.lang()),
  );
  protected readonly ready = computed(() => {
    const r = this.result();
    return r.ok ? r : null;
  });
  protected readonly errors = computed(() => {
    const r = this.result();
    return r.ok || !this.started() ? [] : r.errors;
  });
  private readonly qr = computed(() => {
    const r = this.ready();
    return r ? encodeQr(r.payload, { ecl: 'M' }) : null;
  });
  private readonly svg = computed(() => {
    const qr = this.qr();
    return qr ? toSvg(qr, RENDER) : '';
  });
  /** Anteprima come data URL: nessun object URL da rilasciare. */
  protected readonly preview = computed(() =>
    this.svg() ? 'data:image/svg+xml,' + encodeURIComponent(this.svg()) : '',
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ version: this.version(), ...this.fields() });

  constructor() {
    this.i18n.register(QBO_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const version = data['version'];
    if (version === '001' || version === '002') this.version.set(version);
    for (const key of Object.keys(EMPTY) as TextKey[]) {
      const v = data[key];
      if (typeof v === 'string') this.set(key, v);
    }
  }

  protected set(key: TextKey, value: string): void {
    this.fields.update((f) => ({ ...f, [key]: value }));
  }

  protected has(...codes: string[]): boolean {
    return this.errors().some((e) => codes.includes(e));
  }

  protected clear(): void {
    this.fields.set({ ...EMPTY });
  }

  protected downloadSvg(): void {
    const svg = this.svg();
    if (svg)
      saveBytes(
        new Blob([svg], { type: 'image/svg+xml' }),
        this.i18n.t('qbo.file') + '.svg',
        'image/svg+xml',
      );
  }

  protected downloadPng(): void {
    const qr = this.qr();
    if (!qr) return;
    const canvas = document.createElement('canvas');
    canvas.width = PNG_SIZE;
    canvas.height = PNG_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawToCanvas(ctx, qr, RENDER, PNG_SIZE);
    const name = this.i18n.t('qbo.file') + '.png';
    canvas.toBlob((blob) => {
      if (blob) saveBytes(blob, name, 'image/png');
    }, 'image/png');
  }
}
