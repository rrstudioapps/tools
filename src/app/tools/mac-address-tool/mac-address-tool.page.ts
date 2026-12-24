// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAC_FORMATS, MAX_GENERATED, analyzeMac, formatEui64, formatMac, generateMacs, linkLocal, modifiedEui64, parseMac, parsePrefix,
  type GenKind, type MacFormat,
} from './mac-address-tool';
import { MAC_DICTIONARIES } from './mac-address-tool.i18n';
import { SHARE_SCHEMA } from './mac-address-tool.share';

@Component({
  selector: 'app-mac-address-tool',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mac-address-tool.page.html',
  styleUrl: './mac-address-tool.page.scss',
})
export class MacAddressToolPage {
  protected readonly i18n = inject(I18nService);
  protected readonly formats = MAC_FORMATS;
  protected readonly max = MAX_GENERATED;

  protected readonly input = signal('');
  protected readonly upper = signal(true);
  protected readonly kind = signal<GenKind>('aai');
  protected readonly format = signal<MacFormat>('colon');
  protected readonly prefix = signal('');
  protected readonly count = signal('5');

  private readonly bytes = computed(() => parseMac(this.input()));
  protected readonly invalid = computed(() => this.input().trim() !== '' && this.bytes() === null);

  protected readonly result = computed(() => {
    const b = this.bytes();
    if (!b) return null;
    const upper = this.upper();
    const info = analyzeMac(b);
    // EUI-64 e link-local hanno senso solo per l'indirizzo di un'interfaccia (unicast, non tutto zero)
    const host = !info.multicast && info.special !== 'zero';
    return {
      info,
      rows: MAC_FORMATS.map((f) => ({ id: f, value: formatMac(b, f, upper) })),
      eui64: host ? formatEui64(modifiedEui64(b), upper) : '',
      linkLocal: host ? linkLocal(b) : '',
    };
  });

  /** Indirizzi generati come byte: formato e maiuscole si possono cambiare senza rigenerarli. */
  private readonly generated = signal<number[][]>([]);
  protected readonly genError = signal<'' | 'count' | 'format' | 'multicast' | 'universal' | 'quadrant'>('');
  protected readonly list = computed(() => this.generated().map((b) => formatMac(b, this.format(), this.upper())));
  protected readonly listText = computed(() => this.list().join('\n'));

  // Link di condivisione: stato nell'hash dell'URL
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    input: this.input, upper: this.upper, kind: this.kind, format: this.format, prefix: this.prefix, count: this.count,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    this.generated.set([]);
    this.genError.set('');
  }

  constructor() {
    this.i18n.register(MAC_DICTIONARIES);
  }

  protected generate(): void {
    this.generated.set([]);
    const n = Number(this.count().trim());
    if (!Number.isInteger(n) || n < 1 || n > MAX_GENERATED) return this.genError.set('count');
    const p = parsePrefix(this.prefix(), this.kind());
    if (!p.ok) return this.genError.set(p.error);
    this.genError.set('');
    this.generated.set(generateMacs(n, p.bytes, this.kind()));
  }

  protected clear(): void {
    this.input.set('');
    this.prefix.set('');
    this.generated.set([]);
    this.genError.set('');
  }
}
