// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  EXAMPLE_VERSIONS, LANGS, MAX_COMMAND, PACKAGE_MANAGERS, defaults, dockerfile, dockerignore, needsVersion2, requiredFiles,
  usesBuildCommand, validate, warnings, type Field, type Lang, type Options,
} from './dockerfile-generator';
import { DKF_DICTIONARIES } from './dockerfile-generator.i18n';
import { SHARE_SCHEMA } from './dockerfile-generator.share';

type TextKey = Field;

@Component({
  selector: 'app-dockerfile-generator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dockerfile-generator.page.html',
  styleUrl: './dockerfile-generator.page.scss',
})
export class DockerfileGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly langs = LANGS;
  protected readonly maxCommand = MAX_COMMAND;
  protected readonly o = signal<Options>(defaults('node'));

  protected readonly managers = computed(() => PACKAGE_MANAGERS[this.o().lang]);
  protected readonly second = computed(() => needsVersion2(this.o()));
  protected readonly builds = computed(() => usesBuildCommand(this.o()));
  protected readonly versionExample = computed(() => EXAMPLE_VERSIONS[this.o().lang][0]);
  protected readonly secondExample = computed(() => EXAMPLE_VERSIONS[this.o().lang][1]);
  private readonly errors = computed(() => validate(this.o()));
  /** Errori per campo, già tradotti; le versioni ancora vuote non sono errori da segnare sul campo. */
  protected readonly fieldErrors = computed(() => {
    const out: Partial<Record<Field, string>> = {};
    for (const e of this.errors()) {
      if (e.code === 'required' && (e.field === 'version' || e.field === 'version2')) continue;
      out[e.field] = this.i18n.t('dkf.err.' + e.code);
    }
    return out;
  });
  protected readonly missingVersion = computed(() => this.errors().some((e) => e.code === 'required' && e.field.startsWith('version')));
  protected readonly file = computed(() => dockerfile(this.o()) ?? '');
  protected readonly ignore = computed(() => dockerignore(this.o()));
  protected readonly required = computed(() => requiredFiles(this.o()).join(', '));
  protected readonly warns = computed(() => warnings(this.o()));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const data: ShareData = {};
    const options = this.o();
    for (const key of Object.keys(SHARE_SCHEMA)) data[key] = options[key as keyof Options];
    return data;
  };
  protected restoreShared(data: ShareData): void {
    const lang = LANGS.find((l) => l === data['lang']) ?? this.o().lang;
    const next = { ...defaults(lang) };
    for (const [key, value] of Object.entries(data)) if (Object.hasOwn(SHARE_SCHEMA, key)) Object.assign(next, { [key]: value });
    if (PACKAGE_MANAGERS[lang].length && !PACKAGE_MANAGERS[lang].includes(next.pm)) next.pm = PACKAGE_MANAGERS[lang][0];
    this.o.set(next);
  }

  constructor() {
    this.i18n.register(DKF_DICTIONARIES);
  }

  protected setLang(value: string): void {
    const lang = LANGS.find((l) => l === value);
    if (lang) this.o.set(defaults(lang));
  }

  protected set(key: TextKey | 'pm', value: string): void {
    this.o.update((o) => ({ ...o, [key]: value }));
  }

  protected flag(key: 'healthcheck' | 'staticBuild' | 'spa', value: boolean): void {
    this.o.update((o) => ({ ...o, [key]: value }));
  }

  protected useExamples(): void {
    this.o.update((o) => ({ ...o, version: EXAMPLE_VERSIONS[o.lang][0], version2: EXAMPLE_VERSIONS[o.lang][1] }));
  }

  protected clear(): void {
    this.o.set(defaults(this.o().lang));
  }

  protected download(name: 'Dockerfile' | '.dockerignore', text: string): void {
    if (this.isBrowser) saveBytes(new TextEncoder().encode(text), name, 'text/plain;charset=utf-8');
  }

  protected langName(lang: Lang): string {
    return this.i18n.t('dkf.lang.' + lang);
  }
}
