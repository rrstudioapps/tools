// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { convert, shareableJwks, type Conversion, type KeyOutcome, type KeyResult } from './jwk-pem-converter';
import { JWP_DICTIONARIES } from './jwk-pem-converter.i18n';
import { SHARE_SCHEMA } from './jwk-pem-converter.share';

interface Output {
  id: 'public' | 'private';
  label: string;
  text: string;
  fileName: string;
}

interface Row {
  key: KeyResult | null;
  error: string;
  outputs: Output[];
}

@Component({
  selector: 'app-jwk-pem-converter',
  imports: [PrivacyNote, CopyButton, Icon, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './jwk-pem-converter.page.html',
  styleUrl: './jwk-pem-converter.page.scss',
})
export class JwkPemConverterPage {
  protected readonly i18n = inject(I18nService);

  protected readonly input = signal('');
  protected readonly addKid = signal(false);
  protected readonly result = signal<Conversion | null>(null);
  private token = 0;

  protected readonly errorText = computed(() => {
    const r = this.result();
    return r && !r.ok ? this.i18n.t('jwp.err.' + r.error) : '';
  });

  protected readonly rows = computed<Row[]>(() => {
    const r = this.result();
    return r?.ok ? r.keys.map((k, i) => this.row(k, i, r.keys.length, r.direction === 'to-pem')) : [];
  });

  /** JWKS con tutte le chiavi pubbliche, quando ce n'è più di una. */
  protected readonly jwks = computed(() => {
    const keys = this.rows().flatMap((r) => (r.key ? [r.key.publicJwk] : []));
    const r = this.result();
    return r?.ok && r.direction === 'to-jwk' && keys.length > 1 ? JSON.stringify({ keys }, null, 2) : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const keys = shareableJwks(this.result());
    return keys && keys.length <= 6000 ? { keys, kid: this.addKid() } : { kid: this.addKid() };
  };

  constructor() {
    this.i18n.register(JWP_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (typeof data['kid'] === 'boolean') this.addKid.set(data['kid']);
    if (typeof data['keys'] === 'string') this.input.set(data['keys']);
    void this.run();
  }

  protected onInput(value: string): void {
    this.input.set(value);
    void this.run();
  }

  protected onKid(value: boolean): void {
    this.addKid.set(value);
    void this.run();
  }

  protected clear(): void {
    this.onInput('');
  }

  protected download(o: Output): void {
    saveBytes(new TextEncoder().encode(o.text), o.fileName, o.fileName.endsWith('.json') ? 'application/json' : 'application/x-pem-file');
  }

  /** Scarta le conversioni superate da un input più recente. */
  private async run(): Promise<void> {
    const token = ++this.token;
    if (this.input().trim() === '') {
      this.result.set(null);
      return;
    }
    const r = await convert(this.input(), { addKid: this.addKid() });
    if (token === this.token) this.result.set(r);
  }

  private row(k: KeyOutcome, index: number, total: number, toPem: boolean): Row {
    if (!k.ok) return { key: null, error: this.i18n.t('jwp.key.' + k.error, { detail: k.detail }), outputs: [] };
    const it = this.i18n.locale().startsWith('it');
    const suffix = total > 1 ? `-${index + 1}` : '';
    const output = (id: Output['id'], text: string): Output => {
      const base = id === 'public' ? (it ? 'chiave-pubblica' : 'public-key') : it ? 'chiave-privata' : 'private-key';
      const label = this.i18n.t(`jwp.out.${id}.${toPem ? 'pem' : 'jwk'}`);
      return { id, label, text, fileName: `${base}${suffix}.${toPem ? 'pem' : 'jwk.json'}` };
    };
    const outputs: Output[] = [];
    const priv = toPem ? k.privatePem : k.privateJwk && JSON.stringify(k.privateJwk, null, 2);
    if (priv) outputs.push(output('private', priv));
    outputs.push(output('public', toPem ? k.publicPem : JSON.stringify(k.publicJwk, null, 2)));
    return { key: k, error: '', outputs };
  }
}
