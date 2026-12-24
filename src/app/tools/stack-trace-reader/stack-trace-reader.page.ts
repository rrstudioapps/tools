// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './stack-trace-reader.share';
import { STR_DICTIONARIES } from './stack-trace-reader.i18n';
import { LANG_NAMES, MAX_INPUT, cleanTrace, groupFrames, place, readTrace, splitPrefixes, type Block } from './stack-trace-reader';

/** Righe di traccia disegnate al massimo nella pagina (la copia le comprende tutte). */
const MAX_SHOWN = 600;

const EXAMPLE = `Exception in thread "main" java.lang.IllegalStateException: cannot start
\tat com.example.App.start(App.java:12)
\tat com.example.App.main(App.java:5)
Caused by: java.nio.file.NoSuchFileException: /etc/app.yml
\tat java.base/sun.nio.fs.UnixException.translateToIOException(UnixException.java:92)
\tat java.base/sun.nio.fs.UnixFileSystemProvider.newByteChannel(UnixFileSystemProvider.java:261)
\tat java.base/java.nio.file.Files.newByteChannel(Files.java:380)
\tat com.example.Config.read(Config.java:41)
\t... 2 more`;

@Component({
  selector: 'app-stack-trace-reader',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stack-trace-reader.page.html',
  styleUrl: './stack-trace-reader.page.scss',
})
export class StackTraceReaderPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxInput = MAX_INPUT;
  protected readonly place = place;

  protected readonly source = signal('');
  protected readonly own = signal('');
  protected readonly library = signal('');
  protected readonly group = signal(true);

  protected readonly report = computed(() =>
    this.source().trim() ? readTrace(this.source(), { own: splitPrefixes(this.own()), library: splitPrefixes(this.library()) }) : null,
  );
  protected readonly langName = computed(() => {
    const r = this.report();
    return r ? LANG_NAMES[r.lang] : '';
  });
  protected readonly root = computed(() => {
    const r = this.report();
    return r?.blocks[r.root] ?? null;
  });
  protected readonly views = computed(() => {
    const r = this.report();
    if (!r) return [];
    let left = MAX_SHOWN;
    return r.blocks.map((block, i) => {
      const frames = block.frames.slice(0, left);
      left -= frames.length;
      return { block, isRoot: i === r.root, groups: groupFrames(frames), hidden: block.frames.length - frames.length };
    });
  });
  protected readonly cleaned = computed(() => {
    const r = this.report();
    if (!r) return '';
    return cleanTrace(r, this.group(), {
      libraries: (n) => this.i18n.t('str.clean.lib', { n }),
      omitted: (n) => this.i18n.t('str.omitted', { n }),
      relation: (rel) => this.i18n.t('str.rel.' + rel),
    });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ own: this.own(), library: this.library(), group: this.group() });

  constructor() {
    this.i18n.register(STR_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (typeof data['own'] === 'string') this.own.set(data['own']);
    if (typeof data['library'] === 'string') this.library.set(data['library']);
    if (typeof data['group'] === 'boolean') this.group.set(data['group']);
  }

  protected title(block: Block): string {
    return block.type || this.i18n.t('str.noType');
  }

  protected loadExample(): void {
    this.source.set(EXAMPLE);
  }

  protected clear(): void {
    this.source.set('');
  }
}
