// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, afterNextRender, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { LICENSES, LICENSE_IDS, downloadName, isGnu, licenseText, spdxId, validYear, type LicenseId } from './license-generator';
import { LIC_DICTIONARIES } from './license-generator.i18n';
import { SHARE_SCHEMA } from './license-generator.share';

@Component({
  selector: 'app-license-generator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './license-generator.page.html',
  styleUrl: './license-generator.page.scss',
})
export class LicenseGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly ids = LICENSE_IDS;
  protected readonly licenses = LICENSES;

  protected readonly license = signal<LicenseId>('MIT');
  /** L'anno corrente si mette solo nel browser: non deve finire nella pagina prerenderizzata. */
  protected readonly year = signal('');
  protected readonly holder = signal('');
  protected readonly project = signal('');
  protected readonly orLater = signal(true);

  protected readonly info = computed(() => LICENSES[this.license()]);
  protected readonly gnu = computed(() => isGnu(this.license()));
  protected readonly badYear = computed(() => this.info().holder && !validYear(this.year()));
  protected readonly missing = computed(() => this.info().holder && (!this.year().trim() || !this.holder().trim()));
  protected readonly spdx = computed(() => spdxId(this.license(), this.orLater()));
  protected readonly text = computed(() =>
    this.badYear()
      ? ''
      : licenseText(this.license(), { year: this.year(), holder: this.holder(), project: this.project(), orLater: this.orLater() }),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { license: this.license, year: this.year, holder: this.holder, project: this.project, orLater: this.orLater };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(LIC_DICTIONARIES);
    afterNextRender(() => {
      if (!this.year()) this.year.set(String(new Date().getFullYear()));
    });
  }

  protected download(): void {
    if (!this.browser || !this.text()) return;
    saveBytes(new TextEncoder().encode(this.text()), downloadName(this.license()), 'text/plain;charset=utf-8');
  }

  protected clear(): void {
    this.holder.set('');
    this.project.set('');
    this.year.set(this.browser ? String(new Date().getFullYear()) : '');
  }
}
