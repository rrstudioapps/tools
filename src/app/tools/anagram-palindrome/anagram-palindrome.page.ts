// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  ALPHABETS, MAX_TEXT, compareAnagram, countLetters, isPalindrome, isWordPalindrome, isogramWords, missingLetters,
  repeatedLetters, shuffleLetters, units, type LetterCount, type ShuffleMode,
} from './anagram-palindrome';
import { AGR_DICTIONARIES } from './anagram-palindrome.i18n';
import { SHARE_SCHEMA } from './anagram-palindrome.share';

/** Quante lettere al contrario mostrare al massimo. */
const PREVIEW = 300;

@Component({
  selector: 'app-anagram-palindrome',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './anagram-palindrome.page.html',
  styleUrl: './anagram-palindrome.page.scss',
})
export class AnagramPalindromePage {
  protected readonly i18n = inject(I18nService);

  protected readonly a = signal('');
  protected readonly b = signal('');
  protected readonly accents = signal(true);
  protected readonly digits = signal(true);
  protected readonly mode = signal<ShuffleMode>('words');
  protected readonly seed = signal('');
  protected readonly modes = computed<SegmentOption<ShuffleMode>[]>(() => [
    { value: 'words', label: this.i18n.t('agr.shuffle.words') },
    { value: 'all', label: this.i18n.t('agr.shuffle.all') },
  ]);

  protected readonly tooLongA = computed(() => this.a().length > MAX_TEXT);
  protected readonly tooLongB = computed(() => this.b().length > MAX_TEXT);
  protected readonly tooLongText = computed(() => this.i18n.t('agr.tooLong', { n: MAX_TEXT }));

  private readonly options = computed(() => ({ ignoreAccents: this.accents(), digits: this.digits() }));

  /** Analisi del primo testo; null se non ha lettere o è troppo lungo. */
  protected readonly analysis = computed(() => {
    if (this.tooLongA()) return null;
    const text = this.a();
    const o = this.options();
    const list = units(text, o);
    if (list.length === 0) return null;
    const palindrome = isPalindrome(list) ? 'yes' : isWordPalindrome(text, o) ? 'words' : 'no';
    const counts = countLetters(list);
    const reversed = [...list].reverse();
    return {
      palindrome,
      reversed: reversed.slice(0, PREVIEW).join('') + (reversed.length > PREVIEW ? '…' : ''),
      missingIt: missingLetters(text, ALPHABETS.it).join(' '),
      missingEn: missingLetters(text, ALPHABETS.en).join(' '),
      repeated: this.letters(repeatedLetters(list)),
      isograms: isogramWords(text, o).join(', '),
      counts,
      total: list.length,
      list,
    };
  });

  protected readonly anagram = computed(() => {
    const first = this.analysis();
    if (!first || this.tooLongB()) return null;
    const second = units(this.b(), this.options());
    if (second.length === 0) return null;
    const r = compareAnagram(first.list, second);
    return {
      verdict: r.identical ? 'same' : r.anagram ? 'yes' : 'no',
      onlyA: this.letters(r.onlyA),
      onlyB: this.letters(r.onlyB),
    };
  });

  protected readonly shuffled = computed(() =>
    this.analysis() && this.seed() !== '' ? shuffleLetters(this.a(), this.seed(), this.mode()) : '',
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { a: this.a, b: this.b, accents: this.accents, digits: this.digits, mode: this.mode, seed: this.seed };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(AGR_DICTIONARIES);
  }

  private letters(list: LetterCount[]): string {
    return list.map((c) => (c.count > 1 ? `${c.letter} ×${c.count}` : c.letter)).join(', ');
  }

  protected newSeed(): void {
    this.seed.set(String(crypto.getRandomValues(new Uint32Array(1))[0]));
  }

  protected example(): void {
    const en = this.i18n.lang() === 'en';
    this.a.set(en ? 'Listen' : 'Attore');
    this.b.set(en ? 'Silent' : 'Teatro');
  }

  protected clear(): void {
    this.a.set('');
    this.b.set('');
    this.seed.set('');
  }
}
