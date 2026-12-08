// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  DEFAULT_WPM, LONG_DEFAULT, LONG_RANGE, MAX_TEXT, SPEAK_WPM, WPM_RANGE, analyze, durationSeconds, fleschBand, formatClock, gulpeaseBand, parseIntIn,
  type ReadLang,
} from './readability-score';
import { RDB_DICTIONARIES } from './readability-score.i18n';
import { SHARE_SCHEMA } from './readability-score.share';

@Component({
  selector: 'app-readability-score',
  imports: [ShareLink, PrivacyNote, Segmented, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './readability-score.page.html',
  styleUrl: './readability-score.page.scss',
})
export class ReadabilityScorePage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxText = MAX_TEXT;
  protected readonly wpmRange = WPM_RANGE;
  protected readonly longRange = LONG_RANGE;
  protected readonly speakWpm = SPEAK_WPM;

  protected readonly text = signal('');
  protected readonly lang = signal<ReadLang>(this.i18n.lang());
  protected readonly wpm = signal('');
  protected readonly longAt = signal(String(LONG_DEFAULT));
  protected readonly ignoreCommon = signal(true);

  protected readonly langs = computed<SegmentOption<ReadLang>[]>(() => [
    { value: 'it', label: this.i18n.t('rdb.lang.it') },
    { value: 'en', label: this.i18n.t('rdb.lang.en') },
  ]);

  protected readonly defaultWpm = computed(() => DEFAULT_WPM[this.lang()]);
  /** Velocità valida: se il campo è vuoto o non valido vale il predefinito della lingua. */
  protected readonly wpmValue = computed(() => parseIntIn(this.wpm(), WPM_RANGE) ?? this.defaultWpm());
  protected readonly wpmError = computed(() => this.wpm().trim() !== '' && parseIntIn(this.wpm(), WPM_RANGE) === null);
  protected readonly longValue = computed(() => parseIntIn(this.longAt(), LONG_RANGE) ?? LONG_DEFAULT);
  protected readonly longError = computed(() => this.longAt().trim() !== '' && parseIntIn(this.longAt(), LONG_RANGE) === null);

  protected readonly result = computed(() =>
    analyze(this.text(), { lang: this.lang(), longAt: this.longValue(), ignoreCommon: this.ignoreCommon() }),
  );
  protected readonly gulpeaseInfo = computed(() => (this.result() ? gulpeaseBand(this.result()!.gulpease) : null));
  protected readonly fleschLevel = computed(() => (this.result() ? fleschBand(this.result()!.flesch) : null));
  protected readonly readTime = computed(() => formatClock(durationSeconds(this.result()?.words ?? 0, this.wpmValue())));
  protected readonly speakTime = computed(() => formatClock(durationSeconds(this.result()?.words ?? 0, SPEAK_WPM)));

  // Link di condivisione: solo le impostazioni, mai il testo
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { lang: this.lang, wpm: this.wpm, longAt: this.longAt, ignoreCommon: this.ignoreCommon };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(RDB_DICTIONARIES);
  }

  protected num(n: number, digits = 1): string {
    return new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: digits }).format(n);
  }

  protected clear(): void {
    this.text.set('');
  }
}
