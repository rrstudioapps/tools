// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, afterNextRender, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { baseLang, localVoices, pickVoice } from '../text-to-speech/tts';
import { NAT_DICTIONARIES } from './nato-alphabet.i18n';
import { SHARE_SCHEMA } from './nato-alphabet.share';
import { ALPHABETS, ALPHABET_IDS, MAX_INPUT, decode, spell, spelledText, speechText, type AlphabetId } from './nato-alphabet';

type Direction = 'spell' | 'decode';

@Component({
  selector: 'app-nato-alphabet',
  imports: [CopyButton, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nato-alphabet.page.html',
  styleUrl: './nato-alphabet.page.scss',
})
export class NatoAlphabetPage {
  protected readonly i18n = inject(I18nService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly ids = ALPHABET_IDS;
  protected readonly max = MAX_INPUT;
  protected readonly alphabet = signal<AlphabetId>('nato');
  protected readonly direction = signal<Direction>('spell');
  protected readonly text = signal('');
  protected readonly slow = signal(false);
  protected readonly speaking = signal(false);
  protected readonly voiceFailed = signal(false);
  /** Solo voci installate nel dispositivo; vuoto durante il prerender. */
  private readonly voices = signal<SpeechSynthesisVoice[]>([]);
  protected readonly voicesChecked = signal(false);
  private session = 0;

  protected readonly directions = computed<SegmentOption<Direction>[]>(() => [
    { value: 'spell', label: this.i18n.t('nat.direction.spell') },
    { value: 'decode', label: this.i18n.t('nat.direction.decode') },
  ]);
  protected readonly lines = computed(() => (this.direction() === 'spell' ? spell(this.text(), this.alphabet()) : []));
  protected readonly decoded = computed(() => (this.direction() === 'decode' ? decode(this.text(), this.alphabet()) : null));
  protected readonly output = computed(() => this.decoded()?.text ?? spelledText(this.lines()));
  protected readonly missing = computed(() => this.lines().some((l) => l.some((w) => w.some((c) => c.word === null))));
  protected readonly table = computed(() => [...ALPHABETS[this.alphabet()].words].map(([char, word]) => ({ char, word })));
  protected readonly voice = computed(() => {
    const lang = ALPHABETS[this.alphabet()].voice;
    const v = pickVoice(this.voices(), lang);
    return v && baseLang(v.lang) === lang ? v : null;
  });
  /** In decodifica si leggono le parole scritte, in compitazione quelle prodotte. */
  private readonly spoken = computed(() => (this.direction() === 'spell' ? speechText(this.lines()) : this.text().slice(0, MAX_INPUT).trim()));
  protected readonly canSpeak = computed(() => this.voice() !== null && this.spoken() !== '');

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ alphabet: this.alphabet(), direction: this.direction(), text: this.text().slice(0, MAX_INPUT * 8) });

  constructor() {
    this.i18n.register(NAT_DICTIONARIES);
    afterNextRender(() => {
      const synth = this.synth;
      if (!synth) return void this.voicesChecked.set(true);
      const refresh = () => {
        this.voices.set(localVoices(synth.getVoices()));
        if (this.voices().length > 0) this.voicesChecked.set(true);
      };
      synth.addEventListener?.('voiceschanged', refresh);
      refresh();
      // alcuni browser caricano le voci in ritardo senza avvisare
      const late = setTimeout(refresh, 600);
      const give = setTimeout(() => this.voicesChecked.set(true), 1500);
      this.destroyRef.onDestroy(() => {
        synth.removeEventListener?.('voiceschanged', refresh);
        clearTimeout(late);
        clearTimeout(give);
      });
    });
    this.destroyRef.onDestroy(() => this.stop());
  }

  private get synth(): SpeechSynthesis | null {
    return typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
  }

  protected restoreShared(data: ShareData): void {
    this.stop();
    const s = data;
    if (ALPHABET_IDS.includes(s['alphabet'] as AlphabetId)) this.alphabet.set(s['alphabet'] as AlphabetId);
    if (s['direction'] === 'spell' || s['direction'] === 'decode') this.direction.set(s['direction']);
    if (typeof s['text'] === 'string') this.text.set(s['text']);
  }

  protected setText(value: string): void {
    this.stop();
    this.text.set(value);
  }

  protected setAlphabet(value: string): void {
    this.stop();
    this.alphabet.set(value as AlphabetId);
  }

  protected speak(): void {
    const synth = this.synth;
    const voice = this.voice();
    // senza una voce locale non si legge: il motore userebbe quella predefinita, che può essere di rete
    if (!synth || !voice || voice.localService !== true || !this.spoken()) return;
    this.stop();
    const mine = this.session;
    const u = new SpeechSynthesisUtterance(this.spoken());
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = this.slow() ? 0.6 : 1;
    u.onend = () => {
      if (mine === this.session) this.speaking.set(false);
    };
    u.onerror = () => {
      if (mine !== this.session) return;
      this.speaking.set(false);
      this.voiceFailed.set(true);
    };
    this.speaking.set(true);
    synth.speak(u);
  }

  @HostListener('window:pagehide')
  protected stop(): void {
    this.session++;
    this.voiceFailed.set(false);
    if (!this.speaking()) return;
    this.speaking.set(false);
    this.synth?.cancel();
  }
}
