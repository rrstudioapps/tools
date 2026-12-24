// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, effect, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatBytes } from '../../shared/text-stats';
import {
  CROSS_ORIGINS, MAX_FILE_BYTES, MAX_TEXT, SRI_ALGOS, TAG_KINDS, buildTag, integrityValue, isCrossOriginUrl, sriHashes, verifyIntegrity,
  type CrossOrigin, type SriAlgo, type SriHashes, type TagKind,
} from './sri-hash-generator';
import { SRI_DICTIONARIES } from './sri-hash-generator.i18n';
import { SHARE_SCHEMA } from './sri-hash-generator.share';

@Component({
  selector: 'app-sri-hash-generator',
  imports: [ShareLink, PrivacyNote, CopyButton, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sri-hash-generator.page.html',
  styleUrl: './sri-hash-generator.page.scss',
})
export class SriHashGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly kinds = TAG_KINDS;
  protected readonly crossOrigins = CROSS_ORIGINS;

  protected readonly text = signal('');
  protected readonly url = signal('');
  protected readonly kind = signal<TagKind>('script');
  protected readonly cross = signal<CrossOrigin>('anonymous');
  private readonly use256 = signal(false);
  private readonly use384 = signal(true);
  private readonly use512 = signal(false);
  protected readonly expected = signal('');
  private readonly uses = { sha256: this.use256, sha384: this.use384, sha512: this.use512 };

  protected readonly fileName = signal('');
  private readonly fileBytes = signal<Uint8Array | null>(null);
  private readonly fileError = signal<'' | 'tooLarge' | 'read'>('');
  protected readonly busy = signal(false);
  private readonly hashes = signal<SriHashes | null>(null);
  private readonly hashError = signal(false);
  /** Cambiano a ogni nuovo file o calcolo: i risultati più vecchi si scartano. */
  private fileJob = 0;
  private hashJob = 0;
  /** Indirizzo messo dal nome del file: si aggiorna col file successivo, quello scritto a mano no. */
  private autoUrl = '';

  private readonly bytes = computed(() => {
    if (this.fileName()) return this.fileBytes();
    const t = this.text();
    return t && t.length <= MAX_TEXT ? new TextEncoder().encode(t) : null;
  });
  protected readonly meta = computed(() => formatBytes(this.bytes()?.length ?? 0, this.i18n.locale()));
  protected readonly inputError = computed(() => {
    const e = this.fileError();
    if (e) return this.i18n.t('sri.err.' + e, { max: formatBytes(MAX_FILE_BYTES, this.i18n.locale()) });
    if (this.hashError()) return this.i18n.t('sri.err.crypto');
    return !this.fileName() && this.text().length > MAX_TEXT ? this.i18n.t('sri.err.tooLong') : '';
  });

  protected readonly algoRows = computed(() => {
    const h = this.hashes();
    return SRI_ALGOS.map((id) => ({
      id,
      label: 'SHA-' + id.slice(3),
      checked: this.uses[id](),
      value: h ? `${id}-${h[id]}` : '',
    }));
  });
  protected readonly integrity = computed(() => {
    const h = this.hashes();
    return h ? integrityValue(h, SRI_ALGOS.filter((a) => this.uses[a]())) : '';
  });
  protected readonly tag = computed(() => {
    const i = this.integrity();
    return i ? buildTag(this.kind(), this.url(), i, this.cross()) : '';
  });
  protected readonly noneChosen = computed(() => !!this.hashes() && !this.integrity());
  protected readonly crossWarning = computed(() => this.cross() === 'none' && isCrossOriginUrl(this.url()));
  protected readonly verdict = computed(() => {
    const h = this.hashes();
    const e = this.expected().trim();
    if (!h || !e) return null;
    const r = verifyIntegrity(e, h);
    if (!r) return { state: 'invalid', text: this.i18n.t('sri.verify.invalid') };
    const algo = 'SHA-' + r.algo.slice(3);
    return { state: r.ok ? 'ok' : 'ko', text: this.i18n.t(r.ok ? 'sri.verify.ok' : 'sri.verify.ko', { algo }) };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    text: this.text, url: this.url, kind: this.kind, cross: this.cross,
    use256: this.use256, use384: this.use384, use512: this.use512, expected: this.expected,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    this.removeFile();
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(SRI_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.fileJob++;
      this.hashJob++;
    });
    effect(() => {
      const data = this.bytes();
      const job = ++this.hashJob;
      this.hashError.set(false);
      if (!data || !this.browser) {
        this.hashes.set(null);
        return;
      }
      sriHashes(data).then(
        (h) => {
          if (job === this.hashJob) this.hashes.set(h);
        },
        () => {
          if (job !== this.hashJob) return;
          this.hashes.set(null);
          this.hashError.set(true);
        },
      );
    });
  }

  protected toggle(id: SriAlgo, on: boolean): void {
    this.uses[id].set(on);
  }

  protected onText(value: string): void {
    this.fileError.set('');
    this.text.set(value);
  }

  protected async onFile(file: File): Promise<void> {
    this.removeFile();
    if (file.size > MAX_FILE_BYTES) {
      this.fileError.set('tooLarge');
      return;
    }
    const job = this.fileJob;
    this.fileName.set(file.name);
    this.busy.set(true);
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      if (job !== this.fileJob) return;
      this.fileBytes.set(data);
      // l'indirizzo vuoto prende il nome del file, e il tipo di tag segue l'estensione
      if (!this.url().trim() || this.url() === this.autoUrl) {
        this.autoUrl = encodeURIComponent(file.name);
        this.url.set(this.autoUrl);
      }
      if (/\.css$/i.test(file.name)) this.kind.set('style');
      else if (/\.mjs$/i.test(file.name)) this.kind.set('module');
      else if (/\.js$/i.test(file.name) && this.kind() === 'style') this.kind.set('script');
    } catch {
      if (job !== this.fileJob) return;
      this.removeFile();
      this.fileError.set('read');
    } finally {
      if (job === this.fileJob) this.busy.set(false);
    }
  }

  protected removeFile(): void {
    this.fileJob++;
    this.fileName.set('');
    this.fileBytes.set(null);
    this.fileError.set('');
    this.busy.set(false);
  }

  protected clear(): void {
    this.removeFile();
    this.text.set('');
    this.url.set('');
    this.expected.set('');
  }
}
