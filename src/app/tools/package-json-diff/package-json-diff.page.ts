// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { PJD_DICTIONARIES } from './package-json-diff.i18n';
import { SHARE_SCHEMA } from './package-json-diff.share';
import {
  MAX_CHARS, SAMPLE_NEW, SAMPLE_OLD, diff, parseInput, summarize, toMarkdown, type Dependency, type Diff, type Parsed,
} from './package-json-diff';

type Side = 'old' | 'new';
const SIDES: readonly Side[] = ['old', 'new'];
/** Oltre, la tabella a schermo si ferma (il Markdown le ha tutte). */
const MAX_ROWS = 500;

@Component({
  selector: 'app-package-json-diff',
  imports: [CopyButton, FileDrop, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './package-json-diff.page.html',
  styleUrl: './package-json-diff.page.scss',
})
export class PackageJsonDiffPage {
  protected readonly i18n = inject(I18nService);

  protected readonly sides = SIDES;
  private readonly texts = { old: signal(''), new: signal('') };
  private readonly fileErrors = { old: signal(''), new: signal('') };
  protected readonly onlyBreaking = signal(false);

  private readonly parsed = {
    old: computed(() => this.parse(this.texts.old())),
    new: computed(() => this.parse(this.texts.new())),
  };

  protected readonly result = computed<Diff | null>(() => {
    const a = this.parsed.old();
    const b = this.parsed.new();
    return a?.ok && b?.ok && a.kind === b.kind ? diff(a.data, b.data, a.kind) : null;
  });
  protected readonly mismatch = computed(() => {
    const a = this.parsed.old();
    const b = this.parsed.new();
    return a?.ok && b?.ok && a.kind !== b.kind ? this.i18n.t('pjd.err.kind') : '';
  });
  protected readonly summary = computed(() => {
    const r = this.result();
    return r ? summarize(r) : null;
  });
  private readonly filtered = computed(() => (this.result()?.dependencies ?? []).filter((d) => !this.onlyBreaking() || d.breaking));
  protected readonly rows = computed(() =>
    this.filtered()
      .slice(0, MAX_ROWS)
      .map((d) => ({ d, change: this.changeText(d), section: this.sectionText(d) })),
  );
  protected readonly hidden = computed(() => Math.max(0, this.filtered().length - MAX_ROWS));
  protected readonly markdown = computed(() => {
    const r = this.result();
    if (!r) return '';
    const t = (key: string): string => this.i18n.t(key);
    return toMarkdown(r, {
      title: t(r.kind === 'lock' ? 'pjd.md.title.lock' : 'pjd.md.title'),
      breakingTitle: t('pjd.md.breaking'),
      depsTitle: t('pjd.deps'),
      fieldsTitle: t('pjd.fields'),
      none: t('pjd.same'),
      columns: [t('pjd.col.name'), t('pjd.col.change'), t('pjd.col.from'), t('pjd.col.to'), t('pjd.col.section')],
      change: (d) => this.changeText(d),
      section: (d) => this.sectionText(d),
      group: { scripts: t('pjd.group.scripts'), engines: t('pjd.group.engines'), other: t('pjd.group.other') },
    });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ breaking: this.onlyBreaking() });
  protected restoreShared(data: ShareData): void {
    if (typeof data['breaking'] === 'boolean') this.onlyBreaking.set(data['breaking']);
  }

  /** Ultima lettura chiesta per lato: un file lento non sovrascrive quello scelto dopo. */
  private readonly requests = { old: 0, new: 0 };

  constructor() {
    this.i18n.register(PJD_DICTIONARIES);
  }

  protected text(side: Side): string {
    return this.texts[side]();
  }

  protected setText(side: Side, value: string): void {
    this.requests[side]++;
    this.fileErrors[side].set('');
    this.texts[side].set(value);
  }

  protected async openFile(side: Side, file: File): Promise<void> {
    const id = ++this.requests[side];
    let content = '';
    let error = '';
    if (file.size > MAX_CHARS) error = 'pjd.err.size';
    else {
      try {
        content = await file.text();
      } catch {
        error = 'pjd.err.read';
      }
    }
    if (id !== this.requests[side]) return;
    this.texts[side].set(content);
    this.fileErrors[side].set(error);
  }

  protected error(side: Side): string {
    const file = this.fileErrors[side]();
    if (file) return this.i18n.t(file);
    const p = this.parsed[side]();
    return p && !p.ok ? this.i18n.t('pjd.err.' + p.error, { detail: p.detail }) : '';
  }

  protected loadExample(): void {
    this.setText('old', SAMPLE_OLD);
    this.setText('new', SAMPLE_NEW);
  }

  protected swap(): void {
    const old = this.texts.old();
    const next = this.texts.new();
    this.setText('old', next);
    this.setText('new', old);
  }

  protected clear(): void {
    for (const side of SIDES) this.setText(side, '');
  }

  protected download(): void {
    saveBytes(new TextEncoder().encode(this.markdown()), this.i18n.lang() === 'it' ? 'dipendenze.md' : 'dependencies.md', 'text/markdown;charset=utf-8');
  }

  private parse(text: string): Parsed | null {
    return text.trim() ? parseInput(text) : null;
  }

  private changeText(d: Dependency): string {
    if (d.change !== 'updated' && d.change !== 'moved') return this.i18n.t('pjd.change.' + d.change);
    const parts = [this.i18n.t('pjd.change.' + d.change)];
    if (d.jump === 'same') {
      if (d.change === 'updated') parts.push(this.i18n.t('pjd.jump.same'));
    } else if (d.jump !== 'other') parts.push(this.i18n.t('pjd.jump.' + d.jump));
    else if (d.change === 'updated') parts.push(this.i18n.t('pjd.jump.other'));
    if (d.direction === 'down') parts.push(this.i18n.t('pjd.down'));
    if (d.breaking) parts.push(this.i18n.t('pjd.breaking'));
    return parts.join(', ');
  }

  private sectionText(d: Dependency): string {
    if (this.result()?.kind === 'lock') {
      const tags = [d.direct ? this.i18n.t('pjd.direct') : this.i18n.t('pjd.indirect')];
      if (d.section) tags.push(d.section);
      return tags.join(', ');
    }
    return d.change === 'moved' ? `${d.fromSection} → ${d.section}` : d.section;
  }
}
