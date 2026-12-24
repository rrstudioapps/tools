// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, afterNextRender, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { encodeQr } from '../qr-code/qr-encoder';
import { toSvg } from '../qr-code/qr-render';
import {
  DEFAULT_SETTINGS, MAX_CLIENTS, MAX_NAME, build, derivePublicKey, generateKeyPair, generatePsk, isKey, supportsX25519,
  type AllowedMode, type Client, type KeyPair, type WgFile, type WgSettings,
} from './wireguard-config';
import { WGC_DICTIONARIES } from './wireguard-config.i18n';
import { SHARE_SCHEMA } from './wireguard-config.share';

type ClientRow = Client & { id: number };

const emptyClient = (id: number): ClientRow => ({ id, name: '', priv: '', pub: '', psk: '' });

@Component({
  selector: 'app-wireguard-config',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wireguard-config.page.html',
  styleUrl: './wireguard-config.page.scss',
})
export class WireguardConfigPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly settings = signal<WgSettings>({ ...DEFAULT_SETTINGS });
  protected readonly server = signal<KeyPair>({ priv: '', pub: '' });
  protected readonly clients = signal<ClientRow[]>([emptyClient(1)]);
  /** null finché non si è provato (nel prerender non si sa). */
  protected readonly x25519 = signal<boolean | null>(null);
  protected readonly selected = signal(0);
  protected readonly touched = signal(false);
  protected readonly zipError = signal(false);
  private nextId = 2;
  private support?: Promise<boolean>;

  protected readonly maxClients = MAX_CLIENTS;
  protected readonly maxName = MAX_NAME;
  protected readonly modes: readonly AllowedMode[] = ['full', 'vpn', 'custom'];

  private readonly built = computed(() => build(this.settings(), this.server(), this.clients()));
  protected readonly errors = computed(() => {
    const b = this.built();
    return b.ok ? [] : b.errors;
  });
  protected readonly files = computed<WgFile[]>(() => {
    const b = this.built();
    return b.ok ? [b.server, ...b.clients] : [];
  });
  protected readonly current = computed(() => this.files()[this.selected()] ?? this.files()[0] ?? null);
  /** QR del file del client scelto (quello del server non si importa da telefono). */
  protected readonly qr = computed(() => {
    const file = this.current();
    if (!file || !file.client) return null;
    try {
      const svg = toSvg(encodeQr(file.text, { ecl: 'L' }), { margin: 4, fg: '#000000', bg: '#ffffff' });
      return 'data:image/svg+xml,' + encodeURIComponent(svg);
    } catch {
      return null;
    }
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ ...this.settings() });

  constructor() {
    this.i18n.register(WGC_DICTIONARIES);
    afterNextRender(() => void this.detect());
  }

  /** Si prova una volta sola; chi serve la risposta subito (campo compilato appena aperta la pagina) l'aspetta. */
  private detect(): Promise<boolean> {
    return (this.support ??= supportsX25519().then((ok) => {
      this.x25519.set(ok);
      return ok;
    }));
  }

  protected restoreShared(data: ShareData): void {
    const patch: Partial<Record<keyof WgSettings, unknown>> = {};
    for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof WgSettings)[]) {
      if (Object.hasOwn(data, key)) patch[key] = data[key];
    }
    this.settings.update((s) => ({ ...s, ...(patch as Partial<WgSettings>) }));
  }

  protected set<K extends keyof WgSettings>(key: K, value: WgSettings[K]): void {
    this.settings.update((s) => ({ ...s, [key]: value }));
  }

  protected hasError(code: string): boolean {
    return this.touched() && (this.errors() as string[]).includes(code);
  }

  protected badKey(value: string): boolean {
    return value !== '' && !isKey(value);
  }

  protected setServerKey(field: 'priv' | 'pub', raw: string): void {
    const value = raw.trim();
    this.server.update((k) => ({ ...k, [field]: value, ...(field === 'priv' && this.x25519() !== false ? { pub: '' } : {}) }));
    if (field !== 'priv') return;
    void this.derive(value, (pub) => this.server.update((k) => (k.priv === value ? { ...k, pub } : k)));
  }

  protected setClient(id: number, field: 'name' | 'priv' | 'pub' | 'psk', raw: string): void {
    const value = field === 'name' ? raw : raw.trim();
    this.patchClient(id, { [field]: value, ...(field === 'priv' && this.x25519() !== false ? { pub: '' } : {}) });
    if (field !== 'priv') return;
    void this.derive(value, (pub) => this.clients.update((list) => list.map((c) => (c.id === id && c.priv === value ? { ...c, pub } : c))));
  }

  private patchClient(id: number, patch: Partial<ClientRow>): void {
    this.clients.update((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  /** Con X25519 la chiave pubblica segue quella privata; senza, la incolla l'utente. */
  private async derive(priv: string, apply: (pub: string) => void): Promise<void> {
    if (!this.browser || !(await this.detect()) || !isKey(priv)) return;
    apply(await derivePublicKey(priv));
  }

  /** `all` rigenera tutto; altrimenti riempie solo ciò che manca. */
  protected async generate(all: boolean): Promise<void> {
    if (!this.browser) return;
    this.touched.set(true);
    const can = await this.detect();
    if (can && (all || !this.server().priv)) this.server.set(await generateKeyPair());
    for (const row of this.clients()) {
      const pair = can && (all || !row.priv) ? await generateKeyPair() : null;
      const psk = all || !row.psk ? generatePsk() : null;
      this.patchClient(row.id, { ...(pair ?? {}), ...(psk ? { psk } : {}) });
    }
  }

  protected addClient(): void {
    if (this.clients().length < MAX_CLIENTS) this.clients.update((list) => [...list, emptyClient(this.nextId++)]);
  }

  protected removeClient(id: number): void {
    this.clients.update((list) => list.filter((c) => c.id !== id));
    this.selected.set(0);
  }

  protected reset(): void {
    this.settings.set({ ...DEFAULT_SETTINGS });
    this.server.set({ priv: '', pub: '' });
    this.clients.set([emptyClient(this.nextId++)]);
    this.selected.set(0);
    this.touched.set(false);
    this.zipError.set(false);
  }

  protected downloadCurrent(): void {
    const file = this.current();
    if (file) saveBytes(new TextEncoder().encode(file.text), file.name, 'text/plain;charset=utf-8');
  }

  protected async downloadZip(): Promise<void> {
    const files = this.files();
    if (!this.browser || files.length === 0) return;
    this.zipError.set(false);
    try {
      const { zipSync, strToU8 } = await import('fflate');
      saveBytes(zipSync(Object.fromEntries(files.map((f) => [f.name, strToU8(f.text)]))), 'wireguard-config.zip', 'application/zip');
    } catch {
      this.zipError.set(true);
    }
  }
}
