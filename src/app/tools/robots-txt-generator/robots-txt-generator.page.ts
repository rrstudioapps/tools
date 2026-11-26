// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  AI_CRAWLERS, CHANGE_FREQS, MAX_GROUPS, aiGroup, buildRobots, buildSitemap, emptyGroup, hasAiGroup, lintRobots, parseGroups,
  type ChangeFreq, type RobotsGroup,
} from './robots-txt-generator';
import { RBT_DICTIONARIES } from './robots-txt-generator.i18n';
import { SHARE_SCHEMA } from './robots-txt-generator.share';

type Mode = 'robots' | 'sitemap';
type GroupField = keyof RobotsGroup;

@Component({
  selector: 'app-robots-txt-generator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './robots-txt-generator.page.html',
  styleUrl: './robots-txt-generator.page.scss',
})
export class RobotsTxtGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('robots');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'robots', label: 'robots.txt' },
    { value: 'sitemap', label: 'sitemap.xml' },
  ]);

  protected readonly groups = signal<RobotsGroup[]>([emptyGroup()]);
  protected readonly sitemaps = signal('');

  protected readonly urls = signal('');
  protected readonly lastmod = signal('');
  protected readonly changefreq = signal<ChangeFreq>('');
  protected readonly priority = signal('');
  protected readonly freqs = CHANGE_FREQS;
  protected readonly aiCount = AI_CRAWLERS.length;
  protected readonly maxGroups = MAX_GROUPS;

  protected readonly robots = computed(() => buildRobots(this.groups(), this.sitemaps()));
  protected readonly issues = computed(() => lintRobots(this.groups(), this.sitemaps()));
  protected readonly aiOn = computed(() => hasAiGroup(this.groups()));
  protected readonly sitemap = computed(() => buildSitemap(this.urls(), { lastmod: this.lastmod(), changefreq: this.changefreq(), priority: this.priority() }));
  protected readonly sitemapKb = computed(() => (this.sitemap().bytes / 1024).toFixed(1));

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    mode: this.mode, sitemaps: this.sitemaps, urls: this.urls, lastmod: this.lastmod, changefreq: this.changefreq, priority: this.priority,
  };
  protected readonly shareState = (): ShareData => ({ ...snapshotShare(this.shared), groups: JSON.stringify(this.groups()) });
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    if (typeof data['groups'] === 'string') {
      const g = parseGroups(data['groups']);
      this.groups.set(g.length > 0 ? g : [emptyGroup()]);
    }
  }

  constructor() {
    this.i18n.register(RBT_DICTIONARIES);
  }

  protected issueText(i: { code: string; group: number; value: string }): string {
    return this.i18n.t('rbt.issue.' + i.code, { g: i.group, v: i.value });
  }

  protected urlIssueText(i: { code: string; line: number; value: string }): string {
    return this.i18n.t('rbt.sm.issue.' + i.code, { l: i.line, v: i.value });
  }

  protected setField(index: number, field: GroupField, value: string): void {
    this.groups.update((list) => list.map((g, i) => (i === index ? { ...g, [field]: value } : g)));
  }

  protected addGroup(): void {
    if (this.groups().length < MAX_GROUPS) this.groups.update((list) => [...list, { ...emptyGroup(), agents: '' }]);
  }

  protected removeGroup(index: number): void {
    this.groups.update((list) => list.filter((_, i) => i !== index));
  }

  /** Aggiunge o toglie il gruppo che blocca i crawler di addestramento AI. */
  protected toggleAi(on: boolean): void {
    if (on) {
      if (!hasAiGroup(this.groups())) this.groups.update((list) => [...list.filter((g) => !isBlank(g)), aiGroup()]);
    } else {
      this.groups.update((list) => {
        const rest = list.filter((g) => !hasAiGroup([g]));
        return rest.length > 0 ? rest : [emptyGroup()];
      });
    }
  }

  protected clear(): void {
    if (this.mode() === 'robots') {
      this.groups.set([emptyGroup()]);
      this.sitemaps.set('');
    } else {
      this.urls.set('');
      this.lastmod.set('');
      this.changefreq.set('');
      this.priority.set('');
    }
  }

  protected download(): void {
    if (this.mode() === 'robots') saveBytes(new TextEncoder().encode(this.robots()), 'robots.txt', 'text/plain;charset=utf-8');
    else saveBytes(new TextEncoder().encode(this.sitemap().xml), 'sitemap.xml', 'application/xml;charset=utf-8');
  }
}

const isBlank = (g: RobotsGroup): boolean => g.agents.trim() === '*' && g.disallow.trim() === '' && g.allow.trim() === '' && g.crawlDelay.trim() === '';
