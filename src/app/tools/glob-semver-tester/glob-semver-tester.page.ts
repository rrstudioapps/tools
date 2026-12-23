// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MAX_LINES, formatVersion, testGlob, testSemver, type VersionRow } from './glob-semver-tester';
import { GSV_DICTIONARIES } from './glob-semver-tester.i18n';
import { SHARE_SCHEMA } from './glob-semver-tester.share';

type Tab = 'glob' | 'semver';

@Component({
  selector: 'app-glob-semver-tester',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './glob-semver-tester.page.html',
  styleUrl: './glob-semver-tester.page.scss',
})
export class GlobSemverTesterPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxLines = MAX_LINES;

  protected readonly tab = signal<Tab>('glob');
  protected readonly tabs = computed<SegmentOption<Tab>[]>(() => [
    { value: 'glob', label: this.i18n.t('gsv.tab.glob') },
    { value: 'semver', label: this.i18n.t('gsv.tab.semver') },
  ]);

  // Glob
  protected readonly pattern = signal('src/**/*.{ts,js}');
  protected readonly paths = signal('src/index.ts\nsrc/app/app.js\nsrc/app/app.spec.ts\nsrc/styles.css\nsrc/.hidden/x.ts\nREADME.md\ndist/main.js\nindex.ts');
  protected readonly dot = signal(false);
  protected readonly nocase = signal(false);
  protected readonly gitignore = signal(false);

  private readonly glob = computed(() => testGlob(this.pattern(), this.paths(), { dot: this.dot(), ignoreCase: this.nocase(), gitignore: this.gitignore() }));
  protected readonly globError = computed(() => {
    const g = this.glob();
    return g.ok ? '' : this.i18n.t('gsv.err.glob.' + g.error);
  });
  protected readonly globRows = computed(() => {
    const g = this.glob();
    return g.ok ? g.value.rows : [];
  });
  protected readonly globTruncated = computed(() => {
    const g = this.glob();
    return g.ok && g.value.truncated;
  });
  protected readonly globMatches = computed(() => this.globRows().filter((r) => r.match).length);
  protected readonly globCopy = computed(() => this.globRows().filter((r) => r.match).map((r) => r.path).join('\n'));

  // Semver
  protected readonly range = signal('^1.2.3');
  protected readonly versions = signal('1.2.2\n1.2.3\n1.4.0\n1.9.1\n1.10.0\n2.0.0\n1.5.0-beta.1\n1.2.3-rc.1\n0.9.0');
  protected readonly prerelease = signal(false);

  private readonly semver = computed(() => testSemver(this.range(), this.versions(), this.prerelease()));
  protected readonly semverError = computed(() => {
    const s = this.semver();
    return s.ok ? '' : this.i18n.t('gsv.err.range.' + s.error);
  });
  protected readonly semverRows = computed(() => {
    const s = this.semver();
    return s.ok ? s.value.rows : [];
  });
  protected readonly normalized = computed(() => {
    const s = this.semver();
    return s.ok ? s.value.normalized : '';
  });
  protected readonly semverTruncated = computed(() => {
    const s = this.semver();
    return s.ok && s.value.truncated;
  });
  protected readonly semverMatches = computed(() => this.semverRows().filter((r) => r.match).length);
  protected readonly maxText = computed(() => {
    const s = this.semver();
    return s.ok && s.value.max ? formatVersion(s.value.max) : '';
  });
  protected readonly semverCopy = computed(() => this.semverRows().filter((r) => r.match).map((r) => r.text).join('\n'));

  /** Riassunto annunciato dagli screen reader: l'elenco intero sarebbe troppo lungo. */
  protected readonly summary = computed(() => {
    const glob = this.tab() === 'glob';
    const n = (glob ? this.globRows() : this.semverRows()).length;
    if (!n) return '';
    const count = this.i18n.t('gsv.glob.count', { m: glob ? this.globMatches() : this.semverMatches(), n });
    if (glob) return count;
    return `${this.maxText() ? this.i18n.t('gsv.max', { v: this.maxText() }) : this.i18n.t('gsv.max.none')}. ${count}`;
  });

  /** Motivo dell'esclusione di una riga (un messaggio per ogni insieme dell'intervallo, separati da « · »). */
  protected why(row: VersionRow): string {
    if (!row.version) return this.i18n.t('gsv.sv.invalid');
    const many = row.reasons.length > 1;
    return row.reasons
      .map((f, i) => (many ? `${i + 1}: ` : '') + (f.kind === 'pre' ? this.i18n.t('gsv.why.pre') : this.i18n.t('gsv.why.cmp', { c: f.comparator })))
      .join(' · ');
  }

  // Link di condivisione: impostazioni ed elenchi (niente segreti), nell'hash dell'URL
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    tab: this.tab, pattern: this.pattern, paths: this.paths, dot: this.dot, nocase: this.nocase, gitignore: this.gitignore,
    range: this.range, versions: this.versions, prerelease: this.prerelease,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(GSV_DICTIONARIES);
  }

  protected clear(): void {
    if (this.tab() === 'glob') {
      this.pattern.set('');
      this.paths.set('');
    } else {
      this.range.set('');
      this.versions.set('');
    }
  }
}
