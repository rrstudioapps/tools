// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { IoPanel } from '../../shared/io-panel';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { SendTo } from '../../shared/send-to';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { ToolHandoff } from '../../shared/tool-handoff';
import { XML_DICTIONARIES } from '../xml-formatter/xml-formatter.i18n';
import { DEFAULT_OPTIONS, MAX_CONFIG_CHARS, convertConfig, type ConfigOptions, type ConfigWarning } from './config-to-appsettings';
import { CFA_DICTIONARIES } from './config-to-appsettings.i18n';
import { SHARE_SCHEMA } from './config-to-appsettings.share';

const SAMPLE = `<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <configSections>
    <section name="mail" type="Demo.MailSection, Demo" />
  </configSections>
  <appSettings>
    <add key="SiteName" value="Demo" />
    <add key="PageSize" value="25" />
    <add key="EnableCache" value="true" />
    <add key="Api:Url" value="https://api.example.com" />
    <add key="Api:Key" value="abc123" />
  </appSettings>
  <connectionStrings>
    <add name="Main" connectionString="Server=.;Database=Demo;User Id=app;Password=s3cret;" providerName="System.Data.SqlClient" />
  </connectionStrings>
  <mail enabled="true" from="info@example.com">
    <servers>
      <add name="primary" host="smtp.example.com" port="587" />
    </servers>
  </mail>
  <system.web>
    <compilation debug="true" targetFramework="4.8" />
  </system.web>
  <system.webServer>
    <cors enabled="true" failUnlistedOrigins="true">
      <add origin="http://localhost:4200" allowCredentials="true">
        <allowMethods><add method="GET" /><add method="POST" /></allowMethods>
      </add>
    </cors>
  </system.webServer>
  <system.net>
    <mailSettings>
      <smtp deliveryMethod="Network" from="noreply@example.com">
        <network host="smtp.example.com" port="587" userName="mailer" password="s3cret" enableSsl="true" defaultCredentials="false" />
      </smtp>
    </mailSettings>
  </system.net>
  <system.serviceModel />
</configuration>
`;

interface ErrorInfo {
  title: string;
  text: string;
  line?: number;
  column?: number;
}

@Component({
  selector: 'app-config-to-appsettings',
  imports: [ShareLink, Icon, IoPanel, PrivacyNote, Segmented, CopyButton, FileDrop, SendTo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './config-to-appsettings.page.html',
  styleUrl: './config-to-appsettings.page.scss',
})
export class ConfigToAppsettingsPage {
  protected readonly i18n = inject(I18nService);
  private readonly inputEl = viewChild<ElementRef<HTMLTextAreaElement>>('inputEl');

  protected readonly nest = signal<ConfigOptions['nest']>(DEFAULT_OPTIONS.nest);
  protected readonly wrap = signal<ConfigOptions['wrap']>(DEFAULT_OPTIONS.wrap);
  protected readonly infer = signal(DEFAULT_OPTIONS.infer);
  protected readonly custom = signal(DEFAULT_OPTIONS.custom);
  protected readonly maskSecrets = signal(DEFAULT_OPTIONS.maskSecrets);
  protected readonly indent = signal<'0' | '2' | '4'>('2');
  protected readonly input = signal('');
  protected readonly fileError = signal('');

  protected readonly nests = computed<SegmentOption<ConfigOptions['nest']>[]>(() => [
    { value: 'colon', label: this.i18n.t('cfa.nest.colon') },
    { value: 'dot', label: this.i18n.t('cfa.nest.dot') },
    { value: 'none', label: this.i18n.t('cfa.nest.none') },
  ]);
  protected readonly wraps = computed<SegmentOption<ConfigOptions['wrap']>[]>(() => [
    { value: 'root', label: this.i18n.t('cfa.wrap.root') },
    { value: 'section', label: this.i18n.t('cfa.wrap.section') },
  ]);
  protected readonly indents = computed<SegmentOption<'0' | '2' | '4'>[]>(() => [
    { value: '2', label: this.i18n.t('cfa.indent.2') },
    { value: '4', label: this.i18n.t('cfa.indent.4') },
    { value: '0', label: this.i18n.t('cfa.indent.0') },
  ]);

  private readonly options = computed<ConfigOptions>(() => ({
    nest: this.nest(),
    wrap: this.wrap(),
    infer: this.infer(),
    custom: this.custom(),
    maskSecrets: this.maskSecrets(),
    indent: Number(this.indent()),
  }));

  private readonly result = computed(() => {
    const text = this.input();
    if (text.trim() === '') return null;
    return convertConfig(text, this.options());
  });
  protected readonly output = computed(() => {
    const r = this.result();
    return r?.ok ? r.text : '';
  });
  protected readonly error = computed<ErrorInfo | null>(() => {
    const file = this.fileError();
    if (file) return { title: '', text: file };
    const r = this.result();
    if (!r || r.ok) return null;
    const e = r.error;
    if (e.code === 'notConfig') {
      return { title: this.i18n.t('cfa.err.notConfig'), text: this.i18n.t('cfa.err.notConfig.text', { name: e.name || '—' }) };
    }
    const key = 'xml.err.' + e.error.code;
    const msg = this.i18n.has(key) ? this.i18n.t(key, e.error.params) : e.error.code;
    return {
      title: this.i18n.t('cfa.err.xml'),
      line: e.error.line,
      column: e.error.column,
      text: this.i18n.t('cfa.err.at', { line: e.error.line, col: e.error.column, msg }),
    };
  });
  protected readonly stats = computed(() => {
    const r = this.result();
    if (!r?.ok) return null;
    const s = r.stats;
    return { ...s, total: s.appSettings + s.connectionStrings + s.settings + s.custom + s.cors + s.mail };
  });
  protected readonly warnings = computed(() => {
    const r = this.result();
    return r?.ok ? r.warnings.map((w) => this.warn(w)) : [];
  });
  protected readonly manual = computed(() => {
    const r = this.result();
    return r?.ok ? r.manual.map((m) => ({ name: m.name, hint: this.i18n.t('cfa.manual.' + m.hint) })) : [];
  });
  protected readonly inputMeta = computed(() => this.meta(this.input()));
  protected readonly outputMeta = computed(() => this.meta(this.output()));

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    nest: this.nest,
    wrap: this.wrap,
    infer: this.infer,
    custom: this.custom,
    maskSecrets: this.maskSecrets,
    indent: this.indent,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(XML_DICTIONARIES);
    this.i18n.register(CFA_DICTIONARIES);
    const rx = inject(ToolHandoff).take('config-to-appsettings');
    if (rx?.text !== undefined) this.input.set(rx.text);
  }

  private warn(w: ConfigWarning): string {
    switch (w.code) {
      case 'duplicate':
      case 'conflict':
        return this.i18n.t('cfa.warn.' + w.code, { key: w.key });
      case 'external':
        return this.i18n.t('cfa.warn.external', { attr: w.attr, section: w.section });
      case 'removeClear':
        return this.i18n.t('cfa.warn.removeClear', { section: w.section });
      case 'skipped':
        return this.i18n.t('cfa.warn.skipped', { n: w.n });
      case 'transform':
        return this.i18n.t('cfa.warn.transform');
      case 'secret':
        return this.i18n.t(this.maskSecrets() ? 'cfa.warn.secret.masked' : 'cfa.warn.secret', { n: w.n, names: w.names });
    }
  }

  private meta(text: string): string {
    return text === '' ? '' : this.i18n.t('cfa.meta', { lines: text.split('\n').length, chars: text.length });
  }

  protected onInput(e: Event): void {
    this.fileError.set('');
    this.input.set((e.target as HTMLTextAreaElement).value);
  }

  protected loadSample(): void {
    this.fileError.set('');
    this.input.set(SAMPLE);
  }

  protected clear(): void {
    this.fileError.set('');
    this.input.set('');
  }

  protected async onFile(file: File): Promise<void> {
    this.fileError.set('');
    if (file.size > MAX_CONFIG_CHARS) {
      this.fileError.set(this.i18n.t('cfa.err.tooBig'));
      return;
    }
    try {
      this.input.set(await file.text());
    } catch {
      this.fileError.set(this.i18n.t('cfa.err.read'));
    }
  }

  protected download(): void {
    saveBytes(new TextEncoder().encode(this.output() + '\n'), 'appsettings.json', 'application/json;charset=utf-8');
  }

  protected goToError(): void {
    const e = this.error();
    const el = this.inputEl()?.nativeElement;
    if (!e?.line || !e.column || !el) return;
    const lines = this.input().split('\n');
    let at = 0;
    for (let i = 0; i < e.line - 1 && i < lines.length; i++) at += lines[i].length + 1;
    at = Math.min(at + e.column - 1, this.input().length);
    el.focus();
    el.setSelectionRange(at, Math.min(at + 1, this.input().length));
  }
}
