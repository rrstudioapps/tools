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
import { MAX_ENV_CHARS, buildReport, compareEnv, displayValue, parseEnv, type DiffStatus } from './env-diff';
import { EVD_DICTIONARIES } from './env-diff.i18n';
import { SHARE_SCHEMA } from './env-diff.share';

/** Righe mostrate al massimo nella tabella (il report copiato le contiene tutte). */
const MAX_ROWS = 1000;

type Side = 'a' | 'b';

@Component({
  selector: 'app-env-diff',
  imports: [ShareLink, PrivacyNote, CopyButton, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './env-diff.page.html',
  styleUrl: './env-diff.page.scss',
})
export class EnvDiffPage {
  protected readonly i18n = inject(I18nService);

  protected readonly textA = signal('');
  protected readonly textB = signal('');
  protected readonly fileA = signal('');
  protected readonly fileB = signal('');
  protected readonly bigA = signal(false);
  protected readonly bigB = signal(false);

  /** Di default i valori sono mascherati: spesso sono segreti. */
  protected readonly mask = signal(true);
  protected readonly ignoreWs = signal(false);
  protected readonly showSame = signal(false);

  protected readonly statuses: DiffStatus[] = ['added', 'removed', 'changed', 'same'];

  private readonly parsedA = computed(() => parseEnv(this.textA()));
  private readonly parsedB = computed(() => parseEnv(this.textB()));
  protected readonly hasInput = computed(() => this.textA().trim() !== '' || this.textB().trim() !== '');
  protected readonly result = computed(() => compareEnv(this.parsedA().entries, this.parsedB().entries, { ignoreWhitespace: this.ignoreWs() }));

  protected readonly visibleRows = computed(() => {
    const all = this.result().rows.filter((r) => this.showSame() || r.status !== 'same');
    return {
      total: all.length,
      rows: all.slice(0, MAX_ROWS).map((r) => ({
        key: r.key,
        status: r.status,
        a: r.a === undefined ? null : displayValue(r.a, this.mask()),
        b: r.b === undefined ? null : displayValue(r.b, this.mask()),
      })),
    };
  });

  protected readonly warnings = computed(() => {
    const out: string[] = [];
    for (const side of ['a', 'b'] as const) {
      const p = side === 'a' ? this.parsedA() : this.parsedB();
      const name = side.toUpperCase();
      for (const d of p.duplicates) out.push(this.i18n.t('evd.warn.dup', { side: name, key: d.key, lines: d.lines.join(', ') }));
      for (const s of p.issues) out.push(this.i18n.t('evd.warn.' + s.reason, { side: name, line: s.line }));
    }
    return out;
  });

  protected readonly report = computed(() =>
    buildReport(this.result(), {
      mask: this.mask(),
      labels: {
        added: this.i18n.t('evd.rep.added'),
        removed: this.i18n.t('evd.rep.removed'),
        changed: this.i18n.t('evd.rep.changed'),
        same: this.i18n.t('evd.rep.same'),
      },
    }),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ mask: this.mask(), ignoreWs: this.ignoreWs(), showSame: this.showSame() });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['mask'] === 'boolean') this.mask.set(s['mask']);
    if (typeof s['ignoreWs'] === 'boolean') this.ignoreWs.set(s['ignoreWs']);
    if (typeof s['showSame'] === 'boolean') this.showSame.set(s['showSame']);
  }

  constructor() {
    this.i18n.register(EVD_DICTIONARIES);
  }

  protected onText(side: Side, value: string): void {
    this.set(side, value, '', false);
  }

  protected async onFile(side: Side, file: File): Promise<void> {
    const text = await file.slice(0, MAX_ENV_CHARS * 2).text();
    this.set(side, text, file.name, file.size > MAX_ENV_CHARS * 2 || text.length > MAX_ENV_CHARS);
  }

  private set(side: Side, text: string, name: string, big: boolean): void {
    (side === 'a' ? this.textA : this.textB).set(text);
    (side === 'a' ? this.fileA : this.fileB).set(name);
    (side === 'a' ? this.bigA : this.bigB).set(big);
  }

  protected swap(): void {
    const [ta, tb, fa, fb, ba, bb] = [this.textA(), this.textB(), this.fileA(), this.fileB(), this.bigA(), this.bigB()];
    this.set('a', tb, fb, bb);
    this.set('b', ta, fa, ba);
  }

  protected clear(): void {
    this.set('a', '', '', false);
    this.set('b', '', '', false);
  }

  protected download(): void {
    saveBytes(new TextEncoder().encode(this.report() + '\n'), 'env-diff-report.txt', 'text/plain;charset=utf-8');
  }
}
