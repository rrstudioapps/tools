// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, WritableSignal, afterNextRender, computed, inject, signal, viewChild,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { LIMITS, type SantaError, type Ticket, decodeTicket, encodeTicket, santa } from './secret-santa';
import { SST_DICTIONARIES } from './secret-santa.i18n';
import { SHARE_SCHEMA } from './secret-santa.share';

interface Card extends Ticket {
  link: string;
}

@Component({
  selector: 'app-secret-santa',
  imports: [CopyButton, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './secret-santa.page.html',
  styleUrl: './secret-santa.page.scss',
})
export class SecretSantaPage {
  protected readonly i18n = inject(I18nService);
  private readonly injector = inject(Injector);
  private readonly ticketHeading = viewChild<ElementRef<HTMLElement>>('ticketHeading');

  protected readonly limits = LIMITS;
  protected readonly names = signal('');
  protected readonly rules = signal('');
  protected readonly note = signal('');
  protected readonly cards = signal<Card[]>([]);
  /** Indice del biglietto aperto: uno solo alla volta. */
  protected readonly open = signal<number | null>(null);
  private readonly failure = signal<SantaError | null>(null);

  /** Biglietto ricevuto con un link (dall'hash, letto solo nel browser). */
  protected readonly ticket = signal<Ticket | 'invalid' | null>(null);
  protected readonly revealed = signal(false);

  protected readonly errorText = computed(() => {
    const e = this.failure();
    if (!e) return '';
    return this.i18n.t('sst.err.' + e.code, {
      name: 'name' in e ? e.name : '',
      line: 'line' in e ? e.line : 0,
      min: LIMITS.people[0],
      max: LIMITS.people[1],
      length: LIMITS.name,
      rules: LIMITS.exclusions,
    });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { names: this.names, rules: this.rules, note: this.note };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);

  constructor() {
    this.i18n.register(SST_DICTIONARIES);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const read = () => {
        this.revealed.set(false);
        this.ticket.set(decodeTicket(location.hash));
      };
      read();
      window.addEventListener('hashchange', read);
      destroyRef.onDestroy(() => window.removeEventListener('hashchange', read));
    });
  }

  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    this.reset();
  }

  protected edit(field: WritableSignal<string>, value: string): void {
    field.set(value);
    this.reset();
  }

  private reset(): void {
    this.cards.set([]);
    this.open.set(null);
    this.failure.set(null);
  }

  protected run(): void {
    this.reset();
    const r = santa(this.names(), this.rules());
    if (!r.ok) return this.failure.set(r.error);
    const base = location.href.split('#')[0];
    const note = this.note().trim().slice(0, LIMITS.note);
    this.cards.set(
      r.names.map((from, i) => {
        const t = { from, to: r.names[r.to[i]], note };
        return { ...t, link: base + encodeTicket(t) };
      }),
    );
  }

  protected clear(): void {
    this.names.set('');
    this.rules.set('');
    this.note.set('');
    this.reset();
  }

  protected toggle(i: number): void {
    this.open.set(this.open() === i ? null : i);
  }

  protected reveal(): void {
    this.revealed.set(true);
    afterNextRender(() => this.ticketHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  /** Lascia il biglietto ricevuto e torna al modulo per organizzare. */
  protected leaveTicket(): void {
    history.replaceState(history.state, '', location.pathname + location.search);
    this.ticket.set(null);
  }

  protected print(): void {
    window.print();
  }
}
