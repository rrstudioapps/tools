// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MAX_CHARS, MAX_EDIT, NGRAM_SIZES, PASSAGE_SIZES, compare, type Comparison } from './text-similarity';
import { TSM_DICTIONARIES } from './text-similarity.i18n';
import { MAX_SHARED_TEXT, SHARE_SCHEMA } from './text-similarity.share';

type Side = 'a' | 'b';

@Component({
  selector: 'app-text-similarity',
  imports: [CopyButton, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './text-similarity.page.html',
  styleUrl: './text-similarity.page.scss',
})
export class TextSimilarityPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxChars = MAX_CHARS;
  protected readonly maxEdit = MAX_EDIT;
  protected readonly ngramSizes = NGRAM_SIZES;
  protected readonly passageSizes = PASSAGE_SIZES;
  protected readonly sides: readonly Side[] = ['a', 'b'];

  protected readonly a = signal('');
  protected readonly b = signal('');
  protected readonly ignoreCase = signal(true);
  protected readonly collapseSpaces = signal(true);
  protected readonly ignorePunct = signal(false);
  protected readonly ngram = signal(3);
  protected readonly passage = signal(3);
  /** Il confronto parte dal pulsante: a ogni tasto sarebbe troppo pesante sui testi lunghi. */
  protected readonly result = signal<Comparison | null>(null);

  protected readonly rows = computed(() => {
    const r = this.result();
    if (!r) return [];
    const edit = (v: Comparison['levenshtein']) =>
      v ? { value: this.percent(v.similarity), detail: this.i18n.t('tsm.distance', { n: v.distance }) } : null;
    const list = [
      { id: 'levenshtein', result: edit(r.levenshtein) },
      { id: 'damerau', result: edit(r.damerau) },
      { id: 'jaroWinkler', result: r.jaroWinkler === null ? null : { value: this.percent(r.jaroWinkler), detail: '' } },
      { id: 'jaccardWords', result: { value: this.percent(r.jaccardWords), detail: '' } },
      { id: 'jaccardNgrams', result: { value: this.percent(r.jaccardNgrams), detail: '' } },
      { id: 'cosine', result: { value: this.percent(r.cosine), detail: '' } },
    ];
    return list.map((m) => ({
      id: m.id,
      name: this.i18n.t('tsm.m.' + m.id, { n: this.ngram() }),
      when: this.i18n.t('tsm.when.' + m.id),
      value: m.result?.value ?? this.i18n.t('tsm.skipped'),
      detail: m.result?.detail ?? '',
    }));
  });
  protected readonly report = computed(() =>
    this.rows()
      .map((r) => `${r.name}: ${r.value}${r.detail ? ` (${r.detail})` : ''}`)
      .join('\n'),
  );
  protected readonly covers = computed(() => {
    const p = this.result()?.passages;
    return p ? [{ side: 'a' as const, parts: p.a, cover: this.percent(p.coverA) }, { side: 'b' as const, parts: p.b, cover: this.percent(p.coverB) }] : [];
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    // un testo troppo lungo resta fuori: meglio niente che un testo tagliato
    ...(this.a().length <= MAX_SHARED_TEXT ? { a: this.a() } : {}),
    ...(this.b().length <= MAX_SHARED_TEXT ? { b: this.b() } : {}),
    case: this.ignoreCase(),
    spaces: this.collapseSpaces(),
    punct: this.ignorePunct(),
    ngram: this.ngram(),
    passage: this.passage(),
  });

  constructor() {
    this.i18n.register(TSM_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const { a, b, spaces, punct, ngram, passage } = data;
    if (typeof a === 'string') this.a.set(a);
    if (typeof b === 'string') this.b.set(b);
    if (typeof data['case'] === 'boolean') this.ignoreCase.set(data['case']);
    if (typeof spaces === 'boolean') this.collapseSpaces.set(spaces);
    if (typeof punct === 'boolean') this.ignorePunct.set(punct);
    if (typeof ngram === 'number') this.ngram.set(ngram);
    if (typeof passage === 'number') this.passage.set(passage);
    this.result.set(null);
    if (this.a() && this.b()) this.run();
  }

  protected text(side: Side): string {
    return side === 'a' ? this.a() : this.b();
  }

  protected setText(side: Side, value: string): void {
    (side === 'a' ? this.a : this.b).set(value);
    this.result.set(null);
  }

  protected setFlag(flag: 'ignoreCase' | 'collapseSpaces' | 'ignorePunct', value: boolean): void {
    this[flag].set(value);
    this.refresh();
  }

  protected setNgram(value: string): void {
    this.ngram.set(Number(value));
    this.refresh();
  }

  protected setPassage(value: string): void {
    this.passage.set(Number(value));
    this.refresh();
  }

  protected run(): void {
    if (!this.a() || !this.b()) return;
    this.result.set(
      compare(this.a(), this.b(), {
        ignoreCase: this.ignoreCase(),
        collapseSpaces: this.collapseSpaces(),
        ignorePunct: this.ignorePunct(),
        ngram: this.ngram(),
        passage: this.passage(),
      }),
    );
  }

  protected swap(): void {
    const a = this.a();
    this.a.set(this.b());
    this.b.set(a);
    this.refresh();
  }

  protected example(): void {
    this.a.set(this.i18n.t('tsm.example.a'));
    this.b.set(this.i18n.t('tsm.example.b'));
    this.run();
  }

  protected clear(): void {
    this.a.set('');
    this.b.set('');
    this.result.set(null);
  }

  /** Se un confronto è già a schermo lo rifà con le nuove impostazioni. */
  private refresh(): void {
    if (this.result()) this.run();
  }

  private percent(v: number): string {
    return `${formatNumber(Math.round(v * 10_000) / 100, this.i18n.lang(), 2)}%`;
  }
}
