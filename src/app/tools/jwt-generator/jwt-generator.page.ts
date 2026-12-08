// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  ALGS, algFamily, buildToken, expiresAt, generateKeyPair, parseJsonObject, publicPemFromPrivate, randomJti, secretBytes, setClaim, setHeaderAlg,
  type Alg, type JwtError, type SigningKey, type TimeUnit, type TokenResult,
} from './jwt-generator';
import { JWTG_DICTIONARIES } from './jwt-generator.i18n';
import { SHARE_SCHEMA } from './jwt-generator.share';

const DEFAULT_HEADER = '{\n  "alg": "HS256",\n  "typ": "JWT"\n}';
const DEFAULT_PAYLOAD = '{\n  "sub": "1234567890",\n  "name": "John Doe",\n  "iat": 1516239022\n}';
/** Segreto di esempio, pubblico e usato ovunque nella documentazione di JWT: non è un segreto vero. */
const DEFAULT_SECRET = 'your-256-bit-secret';
const UNITS: TimeUnit[] = ['minutes', 'hours', 'days'];

@Component({
  selector: 'app-jwt-generator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './jwt-generator.page.html',
  styleUrl: './jwt-generator.page.scss',
})
export class JwtGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly alg = signal<Alg>('HS256');
  protected readonly header = signal(DEFAULT_HEADER);
  protected readonly payload = signal(DEFAULT_PAYLOAD);
  protected readonly secret = signal(DEFAULT_SECRET);
  protected readonly secretB64 = signal(false);
  protected readonly keyPem = signal('');
  protected readonly publicPem = signal('');
  protected readonly generating = signal(false);
  protected readonly offset = signal('1');
  protected readonly unit = signal<TimeUnit>('hours');
  protected readonly claimError = signal('');
  protected readonly result = signal<TokenResult | null>(null);

  protected readonly algOptions: SegmentOption<Alg>[] = ALGS.map((a) => ({ value: a, label: a }));
  protected readonly family = computed(() => algFamily(this.alg()));
  protected readonly units = computed(() => UNITS.map((u) => ({ value: u, label: this.i18n.t('jwtg.unit.' + u) })));

  protected readonly headerError = computed(() => this.jsonError(this.header(), 'header'));
  protected readonly payloadError = computed(() => this.jsonError(this.payload(), 'payload'));
  /** Errore di firma da mostrare (le sole parti già segnalate sotto i campi JSON non si ripetono). */
  protected readonly signError = computed<JwtError | null>(() => {
    const r = this.result();
    if (!r || r.ok) return null;
    return r.error === 'headerJson' || r.error === 'headerObject' || r.error === 'payloadJson' || r.error === 'payloadObject' ? null : r.error;
  });
  /** Errori «di attesa» (manca il segreto o la chiave): un suggerimento, non un errore. */
  protected readonly signWaiting = computed(() => this.signError() === 'secretEmpty' || this.signError() === 'keyMissing');
  protected readonly token = computed(() => {
    const r = this.result();
    return r && r.ok ? r.token : '';
  });
  protected readonly parts = computed(() => {
    const r = this.result();
    return r && r.ok ? r : null;
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const h = this.header();
    const p = this.payload();
    const n = Number(this.offset());
    return {
      alg: this.alg(),
      header: h.length <= 2000 ? h : '',
      payload: p.length <= 2000 ? p : '',
      offset: Number.isInteger(n) && n >= 1 && n <= 100000 ? n : 1,
      unit: this.unit(),
    };
  };
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['alg'] === 'string' && (ALGS as readonly string[]).includes(s['alg'])) this.alg.set(s['alg'] as Alg);
    if (typeof s['header'] === 'string' && s['header'] !== '') this.header.set(s['header']);
    if (typeof s['payload'] === 'string' && s['payload'] !== '') this.payload.set(s['payload']);
    if (typeof s['offset'] === 'number') this.offset.set(String(s['offset']));
    if (s['unit'] === 'minutes' || s['unit'] === 'hours' || s['unit'] === 'days') this.unit.set(s['unit']);
  }

  private seq = 0;
  private pubSeq = 0;

  constructor() {
    this.i18n.register(JWTG_DICTIONARIES);
    effect(() => {
      const args = { alg: this.alg(), header: this.header(), payload: this.payload(), secret: this.secret(), b64: this.secretB64(), pem: this.keyPem() };
      untracked(() => void this.sign(args));
    });
    effect(() => {
      const alg = this.alg();
      const pem = this.keyPem();
      untracked(() => void this.derivePublic(alg, pem));
    });
  }

  private jsonError(text: string, kind: 'header' | 'payload'): string {
    const r = parseJsonObject(text);
    if (r.ok) return '';
    return this.i18n.t(`jwtg.err.${kind}.${r.error}`);
  }

  private async sign(a: { alg: Alg; header: string; payload: string; secret: string; b64: boolean; pem: string }): Promise<void> {
    const id = ++this.seq;
    let key: SigningKey;
    if (algFamily(a.alg) === 'hmac') {
      const bytes = secretBytes(a.secret, a.b64);
      if (!bytes) {
        this.result.set({ ok: false, error: 'secretEncoding' });
        return;
      }
      key = { secret: bytes };
    } else {
      key = { privatePem: a.pem };
    }
    const res = await buildToken(a.alg, a.header, a.payload, key);
    if (id === this.seq) this.result.set(res);
  }

  private async derivePublic(alg: Alg, pem: string): Promise<void> {
    const id = ++this.pubSeq;
    if ((alg !== 'RS256' && alg !== 'ES256') || pem.trim() === '') {
      this.publicPem.set('');
      return;
    }
    const pub = await publicPemFromPrivate(alg, pem);
    if (id === this.pubSeq) this.publicPem.set(pub ?? '');
  }

  protected setAlg(alg: Alg): void {
    const before = algFamily(this.alg());
    this.alg.set(alg);
    const h = setHeaderAlg(this.header(), alg);
    if (h !== null) this.header.set(h);
    // una chiave RSA non serve a ES256 e viceversa
    if (before !== algFamily(alg)) this.keyPem.set('');
  }

  protected async generateKeys(): Promise<void> {
    const alg = this.alg();
    if (alg !== 'RS256' && alg !== 'ES256') return;
    this.generating.set(true);
    try {
      const pair = await generateKeyPair(alg);
      if (pair && this.alg() === alg) this.keyPem.set(pair.privatePem);
    } finally {
      this.generating.set(false);
    }
  }

  private applyClaim(name: string, value: unknown): void {
    const next = setClaim(this.payload(), name, value);
    if (next === null) {
      this.claimError.set(this.i18n.t('jwtg.err.claim'));
      return;
    }
    this.claimError.set('');
    this.payload.set(next);
  }

  protected addNow(name: 'iat' | 'nbf'): void {
    this.applyClaim(name, Math.floor(Date.now() / 1000));
  }

  protected addExp(): void {
    const exp = expiresAt(Date.now() / 1000, Number(this.offset()), this.unit());
    if (exp === null) {
      this.claimError.set(this.i18n.t('jwtg.err.offset'));
      return;
    }
    this.applyClaim('exp', exp);
  }

  protected addText(name: 'iss' | 'sub' | 'aud'): void {
    this.applyClaim(name, this.i18n.t('jwtg.example.' + name));
  }

  protected addJti(): void {
    this.applyClaim('jti', randomJti());
  }
}
