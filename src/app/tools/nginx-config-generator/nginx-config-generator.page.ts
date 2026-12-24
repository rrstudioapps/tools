// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { DEFAULT_CONFIG, HTTP2_MODES, PRESETS, WWW_MODES, buildConfig, type Issue, type NginxConfig } from './nginx-config-generator';
import { NGX_DICTIONARIES } from './nginx-config-generator.i18n';
import { SHARE_SCHEMA } from './nginx-config-generator.share';

interface Field {
  key: keyof NginxConfig;
  type: 'text' | 'area' | 'select' | 'check';
  options?: readonly string[];
  hint?: string;
  wide?: boolean;
}

const text = (key: keyof NginxConfig, hint?: string, wide = false): Field => ({ key, type: 'text', hint, wide });
const check = (key: keyof NginxConfig, hint?: string): Field => ({ key, type: 'check', hint, wide: true });
const select = (key: keyof NginxConfig, options: readonly string[], hint?: string): Field => ({ key, type: 'select', options, hint });

/** Campi mostrati per il tipo di sito scelto. */
function fieldsFor(c: NginxConfig): Field[] {
  const redirect = c.preset === 'redirect';
  const usesRoot = c.preset === 'static' || c.preset === 'spa' || c.preset === 'php';
  return [
    text('domains', 'domains', true),
    ...(usesRoot ? [text('root', undefined, true)] : []),
    ...(c.preset === 'proxy' ? [text('upstream', 'upstream', true), check('websocket')] : []),
    ...(c.preset === 'php' ? [text('phpSocket', 'phpSocket', true)] : []),
    ...(redirect ? [text('target', 'target', true), check('keepPath')] : []),
    select('www', WWW_MODES),
    check('https'),
    ...(c.https ? [text('cert', 'cert', true), text('certKey', undefined, true), check('redirectHttp'), select('http2', HTTP2_MODES, 'http2')] : []),
    check('ipv6'),
    ...(redirect ? [] : [check('gzip')]),
    ...(usesRoot ? [check('staticCache'), ...(c.staticCache ? [text('cacheDays'), check('immutable', 'immutable')] : [])] : []),
    check('securityHeaders'),
    ...(c.https && c.securityHeaders ? [check('hsts'), ...(c.hsts ? [check('subdomains')] : [])] : []),
    ...(redirect ? [] : [text('maxBody', 'maxBody')]),
  ];
}

@Component({
  selector: 'app-nginx-config-generator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nginx-config-generator.page.html',
  styleUrl: './nginx-config-generator.page.scss',
})
export class NginxConfigGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly cfg = signal<NginxConfig>({ ...DEFAULT_CONFIG });
  protected readonly presets = PRESETS;
  protected readonly fields = computed(() => fieldsFor(this.cfg()));
  protected readonly result = computed(() =>
    buildConfig(this.cfg(), { inherit: this.i18n.t('ngx.comment.inherit'), repeated: this.i18n.t('ngx.comment.repeated') }),
  );
  protected readonly errors = computed(() => this.messages('error'));
  protected readonly warnings = computed(() => this.messages('warn'));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const c = this.cfg();
    const out: ShareData = {};
    for (const k of Object.keys(SHARE_SCHEMA)) out[k] = c[k as keyof NginxConfig];
    return out;
  };

  constructor() {
    this.i18n.register(NGX_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    // valori già validati dallo schema
    this.cfg.update((c) => ({ ...c, ...(data as Partial<NginxConfig>) }));
  }

  protected set(key: keyof NginxConfig, value: string | boolean): void {
    this.cfg.update((c) => ({ ...c, [key]: value }));
  }

  protected value(key: keyof NginxConfig): string {
    return String(this.cfg()[key]);
  }

  protected invalid(key: keyof NginxConfig): true | null {
    return this.result().issues.some((i) => i.level === 'error' && i.field === key) || null;
  }

  protected describedBy(f: Field): string | null {
    const ids = [f.hint ? `ngx-${f.key}-hint` : '', this.invalid(f.key) ? 'ngx-errors' : ''].filter(Boolean);
    return ids.join(' ') || null;
  }

  protected clear(): void {
    this.cfg.update((c) => ({ ...DEFAULT_CONFIG, preset: c.preset }));
  }

  protected download(): void {
    const r = this.result();
    if (r.config) saveBytes(new TextEncoder().encode(r.config), r.fileName, 'text/plain;charset=utf-8');
  }

  private messages(level: Issue['level']): string[] {
    return this.result()
      .issues.filter((i) => i.level === level)
      .map((i) => {
        const msg = this.i18n.t(`ngx.issue.${i.code}`, i.params);
        return i.field ? `${this.i18n.t(`ngx.f.${i.field}`)}: ${msg}` : msg;
      });
  }
}
