// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  ACTIONS, DEFAULT_RULES, DEFAULT_SETTINGS, DIRECTIONS, FILE_NAMES, IN_POLICIES, MAX_COMMENT, MAX_RULES, OUT_POLICIES, PROTOS, build, decodeRule, encodeRule,
  type Rule, type Settings, type Target,
} from './firewall-rules-generator';
import { FWR_DICTIONARIES } from './firewall-rules-generator.i18n';
import { SHARE_SCHEMA } from './firewall-rules-generator.share';

type Row = Rule & { id: number };

@Component({
  selector: 'app-firewall-rules-generator',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './firewall-rules-generator.page.html',
  styleUrl: './firewall-rules-generator.page.scss',
})
export class FirewallRulesGeneratorPage {
  protected readonly i18n = inject(I18nService);

  private nextId = 0;
  private readonly row = (r: Rule): Row => ({ ...r, id: ++this.nextId });

  protected readonly settings = signal<Settings>({ ...DEFAULT_SETTINGS });
  protected readonly rules = signal<Row[]>(DEFAULT_RULES.map(this.row));
  protected readonly target = signal<Target>('ufw');

  protected readonly actions = ACTIONS;
  protected readonly directions = DIRECTIONS;
  protected readonly protos = PROTOS;
  protected readonly inPolicies = IN_POLICIES;
  protected readonly outPolicies = OUT_POLICIES;
  protected readonly maxRules = MAX_RULES;
  protected readonly maxComment = MAX_COMMENT;
  protected readonly targets: SegmentOption<Target>[] = [
    { value: 'ufw', label: 'ufw' },
    { value: 'v4', label: 'iptables' },
    { value: 'v6', label: 'ip6tables' },
    { value: 'nft', label: 'nftables' },
  ];

  private readonly built = computed(() => build(this.settings(), this.rules(), this.i18n.lang()));
  protected readonly errors = computed(() => {
    const b = this.built();
    return b.ok ? [] : b.errors;
  });
  protected readonly warnings = computed(() => {
    const b = this.built();
    return b.ok ? b.warnings : [];
  });
  protected readonly output = computed(() => {
    const b = this.built();
    return b.ok ? b.files[this.target()] : '';
  });
  protected readonly fileName = computed(() => FILE_NAMES[this.target()]);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ ...this.settings(), rules: this.rules().map(encodeRule), target: this.target() });

  constructor() {
    this.i18n.register(FWR_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const patch: Record<string, unknown> = {};
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (Object.hasOwn(data, key)) patch[key] = data[key];
    }
    this.settings.update((s) => ({ ...s, ...(patch as Partial<Settings>) }));
    const rules = data['rules'];
    if (Array.isArray(rules)) this.rules.set(rules.flatMap((line) => decodeRule(line) ?? []).map(this.row));
    const target = data['target'];
    if (typeof target === 'string') this.target.set(target as Target);
  }

  protected set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.settings.update((s) => ({ ...s, [key]: value }));
  }

  protected setRule<K extends keyof Rule>(id: number, key: K, value: Rule[K]): void {
    this.rules.update((list) => list.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  }

  protected addRule(): void {
    if (this.rules().length >= MAX_RULES) return;
    this.rules.update((list) => [...list, this.row({ action: 'allow', dir: 'in', proto: 'tcp', ports: '', address: '', comment: '' })]);
  }

  protected removeRule(id: number): void {
    this.rules.update((list) => list.filter((r) => r.id !== id));
  }

  protected reset(): void {
    this.settings.set({ ...DEFAULT_SETTINGS });
    this.rules.set(DEFAULT_RULES.map(this.row));
  }

  protected hasError(code: string, rule = 0): boolean {
    return this.errors().some((e) => e.code === code && e.rule === rule);
  }

  protected download(): void {
    const text = this.output();
    if (text) saveBytes(new TextEncoder().encode(text), this.fileName(), 'text/plain;charset=utf-8');
  }
}
