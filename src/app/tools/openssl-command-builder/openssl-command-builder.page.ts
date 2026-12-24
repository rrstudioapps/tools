// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  CONVERSIONS, CURVES, DEFAULT_CONFIG, DIGESTS, DIRECTIONS, FINGERPRINTS, FORMATS, KEY_TYPES, MATCH_KINDS, PFX_PARTS, READ_KINDS, RSA_BITS,
  STARTTLS, TASKS, buildCommands, type Issue, type OpensslConfig,
} from './openssl-command-builder';
import { OSC_DICTIONARIES } from './openssl-command-builder.i18n';
import { SHARE_SCHEMA } from './openssl-command-builder.share';

interface Field {
  key: keyof OpensslConfig;
  type: 'text' | 'area' | 'select' | 'check';
  options?: readonly string[];
  hint?: string;
  wide?: boolean;
}

const text = (key: keyof OpensslConfig, hint?: string): Field => ({ key, type: 'text', hint });
const check = (key: keyof OpensslConfig, hint?: string): Field => ({ key, type: 'check', hint, wide: true });
const select = (key: keyof OpensslConfig, options: readonly string[], hint?: string): Field => ({ key, type: 'select', options, hint });

function keyFields(c: OpensslConfig): Field[] {
  return [
    select('keyType', KEY_TYPES, 'keyType'),
    ...(c.keyType === 'rsa' ? [select('rsaBits', RSA_BITS)] : []),
    ...(c.keyType === 'ec' ? [select('curve', CURVES)] : []),
    check('keyEncrypt', 'keyEncrypt'),
  ];
}

function requestFields(c: OpensslConfig): Field[] {
  return [
    check('newKey'),
    ...(c.newKey ? keyFields(c) : [select('keyType', KEY_TYPES, 'existingType')]),
    text('keyFile'),
    text(c.task === 'selfsigned' ? 'certFile' : 'csrFile'),
    ...(c.task === 'selfsigned' ? [text('days')] : []),
    text('cn', 'cn'),
    { key: 'san', type: 'area', hint: 'san', wide: true },
    text('org'),
    text('unit'),
    text('locality'),
    text('state'),
    text('country', 'country'),
    text('email'),
    ...(c.keyType !== 'ed25519' ? [select('digest', DIGESTS)] : []),
    check('serverAuth', 'serverAuth'),
  ];
}

/** Campi mostrati per il compito scelto. */
function fieldsFor(c: OpensslConfig): Field[] {
  switch (c.task) {
    case 'key': return [...keyFields(c), text('keyFile')];
    case 'csr':
    case 'selfsigned': return requestFields(c);
    case 'read': return [select('readKind', READ_KINDS), text('readFile'), select('format', FORMATS)];
    case 'sclient': return [text('host'), text('port'), text('servername', 'servername'), select('starttls', STARTTLS), check('showcerts')];
    case 'convert': {
      const base = select('conversion', CONVERSIONS);
      if (c.conversion === 'pem2der') return [base, text('certFile'), text('derFile')];
      if (c.conversion === 'der2pem') return [base, text('derFile'), text('certFile')];
      if (c.conversion === 'pem2pfx') return [base, text('certFile'), text('keyFile'), text('chainFile', 'chain'), text('pfxFile'), check('oldCompat', 'oldCompat')];
      return [base, text('pfxFile'), text('pemFile'), select('pfxPart', PFX_PARTS), ...(c.pfxPart !== 'certs' ? [check('noKeyPassword')] : [])];
    }
    case 'match': return [select('matchKind', MATCH_KINDS), text(c.matchKind === 'csr' ? 'csrFile' : 'certFile'), text('keyFile')];
    case 'fingerprint': return [text('certFile'), select('format', FORMATS), select('fingerprint', FINGERPRINTS)];
    case 'encrypt': return [select('direction', DIRECTIONS), text('plainFile'), text('cipherFile'), text('iter', 'iter')];
  }
}

@Component({
  selector: 'app-openssl-command-builder',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './openssl-command-builder.page.html',
  styleUrl: './openssl-command-builder.page.scss',
})
export class OpensslCommandBuilderPage {
  protected readonly i18n = inject(I18nService);

  protected readonly cfg = signal<OpensslConfig>({ ...DEFAULT_CONFIG });
  protected readonly tasks = TASKS;
  protected readonly fields = computed(() => fieldsFor(this.cfg()));
  protected readonly result = computed(() => buildCommands(this.cfg()));
  protected readonly errors = computed(() => this.messages('error'));
  protected readonly warnings = computed(() => this.messages('warn'));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const c = this.cfg();
    const out: ShareData = {};
    for (const k of Object.keys(SHARE_SCHEMA)) out[k] = c[k as keyof OpensslConfig];
    return out;
  };

  constructor() {
    this.i18n.register(OSC_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    // valori già validati dallo schema
    this.cfg.update((c) => ({ ...c, ...(data as Partial<OpensslConfig>) }));
  }

  protected set(key: keyof OpensslConfig, value: string | boolean): void {
    this.cfg.update((c) => ({ ...c, [key]: value }));
  }

  protected value(key: keyof OpensslConfig): string {
    return String(this.cfg()[key]);
  }

  protected invalid(key: keyof OpensslConfig): true | null {
    return this.result().issues.some((i) => i.level === 'error' && i.field === key) || null;
  }

  protected describedBy(f: Field): string | null {
    const ids = [f.hint ? `osc-${f.key}-hint` : '', this.invalid(f.key) ? 'osc-errors' : ''].filter(Boolean);
    return ids.join(' ') || null;
  }

  protected clear(): void {
    this.cfg.update((c) => ({ ...DEFAULT_CONFIG, task: c.task }));
  }

  private messages(level: Issue['level']): string[] {
    return this.result()
      .issues.filter((i) => i.level === level)
      .map((i) => {
        const msg = this.i18n.t(`osc.issue.${i.code}`, i.params);
        return i.field ? `${this.i18n.t(`osc.f.${i.field}`)}: ${msg}` : msg;
      });
  }
}
