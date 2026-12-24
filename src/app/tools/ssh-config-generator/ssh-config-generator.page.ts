// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  FORWARD_TYPES, MAX_BLOCKS, MAX_FORWARDS, NO_DEFAULTS, check, commandAlias, emptyBlock, generate, parseConfig,
  type Block, type Defaults, type ForwardType, type Issue,
} from './ssh-config-generator';
import { SHC_DICTIONARIES } from './ssh-config-generator.i18n';
import { SHARE_SCHEMA } from './ssh-config-generator.share';

type TextKey = 'patterns' | 'comment' | 'hostName' | 'user' | 'port' | 'identityFile' | 'proxyJump' | 'extra';

@Component({
  selector: 'app-ssh-config-generator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ssh-config-generator.page.html',
  styleUrl: './ssh-config-generator.page.scss',
})
export class SshConfigGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly blocks = signal<Block[]>([emptyBlock()]);
  protected readonly defaults = signal<Defaults>({ ...NO_DEFAULTS });
  protected readonly selected = signal(0);
  protected readonly source = signal('');
  /** Esito dell'ultima lettura: chiave del messaggio e numero di blocchi. */
  private readonly readState = signal<{ key: string; n: number } | null>(null);
  protected readonly forwardTypes = FORWARD_TYPES;
  protected readonly maxBlocks = MAX_BLOCKS;
  protected readonly maxForwards = MAX_FORWARDS;

  protected readonly current = computed(() => this.blocks()[this.selected()] ?? this.blocks()[0]);
  protected readonly output = computed(() => generate(this.blocks(), this.defaults()));
  protected readonly issues = computed(() => check(this.blocks(), this.defaults()));
  protected readonly errors = computed(() => this.messages('error'));
  protected readonly warnings = computed(() => this.messages('warn'));
  protected readonly tabs = computed(() => this.blocks().map((b, i) => this.label(b, i)));
  protected readonly commands = computed(() => {
    const alias = commandAlias(this.current());
    const lines = ['chmod 600 ~/.ssh/config'];
    if (alias) lines.push(`ssh -G ${alias}`, `ssh ${alias}`);
    return lines.join('\n');
  });
  protected readonly readMessage = computed(() => {
    const s = this.readState();
    return s ? this.i18n.t(s.key, { n: s.n }) : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ ...this.defaults() });

  constructor() {
    this.i18n.register(SHC_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    this.defaults.update((d) => ({ ...d, ...(data as Partial<Defaults>) }));
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected set<K extends keyof Block>(key: K, value: Block[K]): void {
    const index = this.selected();
    this.blocks.update((list) => list.map((b, i) => (i === index ? { ...b, [key]: value } : b)));
  }

  protected text(key: TextKey, event: Event): void {
    this.set(key, this.value(event));
  }

  protected setDefault<K extends keyof Defaults>(key: K, value: Defaults[K]): void {
    this.defaults.update((d) => ({ ...d, [key]: value }));
  }

  protected addHost(): void {
    if (this.blocks().length >= MAX_BLOCKS) return;
    this.blocks.update((list) => [...list, emptyBlock()]);
    this.selected.set(this.blocks().length - 1);
  }

  protected removeHost(): void {
    const index = this.selected();
    this.blocks.update((list) => (list.length > 1 ? list.filter((_, i) => i !== index) : [emptyBlock()]));
    this.selected.set(Math.min(index, this.blocks().length - 1));
  }

  /** Le opzioni di inizio file devono restare in cima: sotto un Host diventerebbero sue. */
  protected canMove(step: -1 | 1): boolean {
    const other = this.blocks()[this.selected() + step];
    return !!other && other.kind !== 'global' && this.current().kind !== 'global';
  }

  /** L'ordine conta: per ogni opzione vale il primo valore che corrisponde. */
  protected move(step: -1 | 1): void {
    const from = this.selected();
    const to = from + step;
    if (!this.canMove(step)) return;
    const list = [...this.blocks()];
    [list[from], list[to]] = [list[to], list[from]];
    this.blocks.set(list);
    this.selected.set(to);
  }

  protected addForward(): void {
    const list = this.current().forwards;
    if (list.length < MAX_FORWARDS) this.set('forwards', [...list, { type: 'LocalForward', listen: '', dest: '' }]);
  }

  protected removeForward(index: number): void {
    this.set('forwards', this.current().forwards.filter((_, i) => i !== index));
  }

  protected setForward(index: number, key: 'type' | 'listen' | 'dest', value: string): void {
    this.set(
      'forwards',
      this.current().forwards.map((f, i) => (i === index ? { ...f, [key]: key === 'type' ? (value as ForwardType) : value } : f)),
    );
  }

  protected read(): void {
    const { blocks, truncated } = parseConfig(this.source());
    if (!blocks.length) {
      this.readState.set({ key: 'shc.read.nothing', n: 0 });
      return;
    }
    this.blocks.set(blocks);
    this.selected.set(0);
    this.defaults.set({ ...NO_DEFAULTS });
    this.readState.set({ key: truncated ? 'shc.read.truncated' : 'shc.read.done', n: blocks.length });
  }

  protected clear(): void {
    this.blocks.set([emptyBlock()]);
    this.defaults.set({ ...NO_DEFAULTS });
    this.selected.set(0);
    this.source.set('');
    this.readState.set(null);
  }

  protected download(): void {
    const text = this.output();
    if (text) saveBytes(new TextEncoder().encode(text), 'config', 'application/octet-stream');
  }

  private label(b: Block, index: number): string {
    if (b.kind === 'global') return this.i18n.t('shc.global');
    const name = b.patterns.trim();
    if (b.kind === 'match') return `Match ${name}`;
    return name || this.i18n.t('shc.unnamed', { n: index + 1 });
  }

  private messages(level: Issue['level']): string[] {
    return this.issues()
      .filter((i) => i.level === level)
      .map((i) => {
        const where = i.block < 0 ? this.i18n.t('shc.defaults') : this.tabs()[i.block];
        return `${where}: ${this.i18n.t(`shc.issue.${i.code}`, i.params)}`;
      });
  }
}
