// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_PATTERN, TooLong, Unsupported, generateCandidates, mutate, parsePattern, seeded, syntaxError, visible, type Flags, type Mutation,
} from './regex-string-generator';
import { RGS_DICTIONARIES } from './regex-string-generator.i18n';
import { SHARE_SCHEMA } from './regex-string-generator.share';
import { NoWorker, VERIFY_TIMEOUT_MS, runVerify } from './verify-client';

interface Results {
  match: string[];
  miss: Mutation[];
  /** Candidate di «corrisponde» scartate dalla verifica. */
  discarded: number;
  seed: string;
  timedOut: boolean;
}

const FLAGS = ['i', 's', 'u'] as const;

@Component({
  selector: 'app-regex-string-generator',
  imports: [CopyButton, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './regex-string-generator.page.html',
  styleUrl: './regex-string-generator.page.scss',
})
export class RegexStringGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly maxPattern = MAX_PATTERN;
  protected readonly flagNames = FLAGS;
  protected readonly pattern = signal('');
  protected readonly flags = signal<Flags>({ i: false, s: false, u: false });
  protected readonly full = signal(true);
  protected readonly count = signal(10);
  protected readonly extra = signal(5);
  protected readonly seed = signal('');

  protected readonly busy = signal(false);
  protected readonly results = signal<Results | null>(null);
  private readonly failure = signal<{ key: string; detail: string } | null>(null);
  protected readonly error = computed(() => {
    const f = this.failure();
    return f ? this.i18n.t(f.key, { detail: f.detail, s: VERIFY_TIMEOUT_MS / 1000 }) : '';
  });

  protected readonly matchRows = computed(() => (this.results()?.match ?? []).map((value) => this.row(value)));
  protected readonly missRows = computed(() =>
    (this.results()?.miss ?? []).map((m) => ({ ...this.row(m.value), why: this.i18n.t('rgs.change.' + m.change + (m.at ? '.at' : ''), { n: m.at }) })),
  );
  /** Una per riga; se qualcuna contiene a capo si copiano con gli escape, per non spezzarle. */
  protected readonly matchText = computed(() => this.lines(this.results()?.match ?? []));
  protected readonly missText = computed(() => this.lines(this.results()?.miss.map((m) => m.value) ?? []));
  protected readonly json = computed(() => {
    const r = this.results();
    return r ? JSON.stringify({ match: r.match, noMatch: r.miss.map((m) => m.value) }, null, 2) : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    pattern: this.pattern(),
    ...this.flags(),
    full: this.full(),
    count: this.count(),
    extra: this.extra(),
    seed: this.seed(),
  });

  protected restoreShared(data: ShareData): void {
    this.reset();
    if (typeof data['pattern'] === 'string') this.pattern.set(data['pattern']);
    const flags = { ...this.flags() };
    for (const f of FLAGS) if (typeof data[f] === 'boolean') flags[f] = data[f] as boolean;
    this.flags.set(flags);
    if (typeof data['full'] === 'boolean') this.full.set(data['full']);
    if (typeof data['count'] === 'number') this.count.set(data['count']);
    if (typeof data['extra'] === 'number') this.extra.set(data['extra']);
    if (typeof data['seed'] === 'string') this.seed.set(data['seed']);
  }

  private cancel: (() => void) | null = null;
  private run = 0;

  constructor() {
    this.i18n.register(RGS_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.reset());
  }

  protected setPattern(value: string): void {
    this.pattern.set(value);
    this.reset();
  }

  protected setFlag(flag: keyof Flags, on: boolean): void {
    this.flags.update((f) => ({ ...f, [flag]: on }));
    this.reset();
  }

  protected setFull(on: boolean): void {
    this.full.set(on);
    this.reset();
  }

  protected setNumber(which: 'count' | 'extra', raw: string, input: HTMLInputElement): void {
    const [min, max, fallback] = which === 'count' ? [1, 100, 10] : [0, 50, 5];
    const n = raw.trim() === '' || !Number.isFinite(Number(raw)) ? fallback : Math.min(max, Math.max(min, Math.floor(Number(raw))));
    this[which].set(n);
    input.value = String(n);
    this.reset();
  }

  protected setSeed(value: string): void {
    this.seed.set(value);
    this.reset();
  }

  protected useSeed(seed: string): void {
    this.seed.set(seed);
  }

  protected clear(): void {
    this.pattern.set('');
    this.seed.set('');
    this.reset();
  }

  protected async generate(): Promise<void> {
    if (!this.browser || this.pattern() === '') return;
    this.reset();
    const id = this.run;
    const source = this.pattern();
    const flags = this.flags();
    const count = this.count();
    const syntax = syntaxError(source, flags);
    if (syntax) return this.fail('rgs.err.syntax', syntax);
    const seed = this.seed() || Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');
    const random = seeded(seed);
    let candidates: string[];
    try {
      candidates = generateCandidates(parsePattern(source, flags), random, count, this.extra());
    } catch (e) {
      if (e instanceof Unsupported) return this.fail('rgs.err.' + e.reason, e.detail);
      if (e instanceof TooLong) return this.fail('rgs.err.long');
      throw e;
    }
    const mutations = mutate(candidates.slice(0, count), random, count);
    this.busy.set(true);
    const job = runVerify({ source, flags, full: this.full(), match: candidates, miss: mutations.map((m) => m.value) });
    this.cancel = job.cancel;
    try {
      const verdicts = await job.result;
      if (id !== this.run) return;
      const match = candidates.filter((_, i) => verdicts.match[i] === true).slice(0, count);
      const miss = mutations.filter((_, i) => verdicts.miss[i] === false).slice(0, count);
      const discarded = verdicts.match.filter((v) => v === false).length;
      this.results.set({ match, miss, discarded, seed, timedOut: verdicts.timedOut });
      if (verdicts.timedOut) this.fail('rgs.err.timeout');
    } catch (e) {
      if (id === this.run) this.fail(e instanceof NoWorker ? 'rgs.err.noworker' : 'rgs.err.generic');
    } finally {
      if (id === this.run) this.busy.set(false);
    }
  }

  private row(value: string): { shown: string; length: string } {
    const n = [...value].length;
    return {
      shown: value === '' ? this.i18n.t('rgs.empty') : visible(value),
      length: n === 1 ? this.i18n.t('rgs.chars.one') : this.i18n.t('rgs.chars', { n }),
    };
  }

  private lines(values: string[]): string {
    const multiline = values.some((v) => /[\r\n\u2028\u2029]/.test(v));
    return values.map((v) => (multiline ? visible(v) : v)).join('\n');
  }

  private fail(key: string, detail = ''): void {
    this.failure.set({ key, detail });
  }

  /** Butta i risultati e ferma la verifica in corso: non valgono più per i campi attuali. */
  private reset(): void {
    this.run++;
    this.cancel?.();
    this.cancel = null;
    this.busy.set(false);
    this.results.set(null);
    this.failure.set(null);
  }
}
