// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './conventional-commit.share';
import { CVC_DICTIONARIES } from './conventional-commit.i18n';
import { TYPES, buildCommit, draftErrors, nextVersion, parseCommit, type Draft, type DraftError } from './conventional-commit';

type Mode = 'build' | 'check';

const EMPTY: Draft = { type: 'feat', scope: '', breaking: false, description: '', body: '', breakingText: '', footers: '' };
const EXAMPLE =
  'fix: prevent racing of requests\n\nIntroduce a request id and a reference to latest request. Dismiss\nincoming responses other than from latest request.\n\nReviewed-by: Z\nRefs: #123';

@Component({
  selector: 'app-conventional-commit',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './conventional-commit.page.html',
  styleUrl: './conventional-commit.page.scss',
})
export class ConventionalCommitPage {
  protected readonly i18n = inject(I18nService);
  protected readonly types = TYPES;

  protected readonly mode = signal<Mode>('build');
  protected readonly draft = signal<Draft>({ ...EMPTY });
  protected readonly message = signal('');
  protected readonly version = signal('');

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'build', label: this.i18n.t('cvc.mode.build') },
    { value: 'check', label: this.i18n.t('cvc.mode.check') },
  ]);

  protected readonly fieldErrors = computed(() => draftErrors(this.draft()));
  /** Finché non si è scritto niente non si segnalano errori. */
  private readonly touched = computed(() => {
    const d = this.draft();
    return !!(d.description || d.scope || d.body || d.breakingText || d.footers) || d.type !== EMPTY.type;
  });
  protected readonly shownErrors = computed(() =>
    this.mode() === 'build' && this.touched() ? this.fieldErrors() : [],
  );

  /** Messaggio in esame: quello composto (se i campi sono a posto) o quello incollato. */
  protected readonly text = computed(() => {
    if (this.mode() === 'check') return this.message();
    return this.fieldErrors().length ? '' : buildCommit(this.draft());
  });
  protected readonly parsed = computed(() => (this.text().trim() ? parseCommit(this.text()) : null));
  protected readonly issues = computed(() =>
    (this.parsed()?.issues ?? []).map((i) => ({
      level: i.level,
      levelText: this.i18n.t('cvc.level.' + i.level),
      text: this.i18n.t('cvc.issue', { line: i.line, text: this.i18n.t('cvc.err.' + i.code) }),
    })),
  );
  protected readonly next = computed(() => {
    const p = this.parsed();
    if (!this.version().trim() || !p?.valid) return null;
    const value = nextVersion(this.version(), p.bump);
    return { value, zero: p.bump === 'major' && /^v?0\./.test(this.version().trim()) };
  });
  protected readonly versionBad = computed(() => !!this.version().trim() && nextVersion(this.version(), 'none') === null);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    ...this.draft(),
    message: this.message(),
    version: this.version(),
  });

  constructor() {
    this.i18n.register(CVC_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Draft> & { mode?: Mode; message?: string; version?: string };
    if (s.mode) this.mode.set(s.mode);
    this.draft.update((d) => ({
      type: s.type ?? d.type,
      scope: s.scope ?? d.scope,
      breaking: s.breaking ?? d.breaking,
      description: s.description ?? d.description,
      body: s.body ?? d.body,
      breakingText: s.breakingText ?? d.breakingText,
      footers: s.footers ?? d.footers,
    }));
    if (s.message !== undefined) this.message.set(s.message);
    if (s.version !== undefined) this.version.set(s.version);
  }

  protected set<K extends keyof Draft>(key: K, value: Draft[K]): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }

  protected has(error: DraftError): boolean {
    return this.shownErrors().includes(error);
  }

  protected loadExample(): void {
    this.message.set(EXAMPLE);
  }

  protected clear(): void {
    this.draft.set({ ...EMPTY });
    this.message.set('');
    this.version.set('');
  }
}
