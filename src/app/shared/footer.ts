// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BuildDay } from '../core/build-day';
import { CHANGELOG_SLUG } from '../core/i18n/lang-routing';
import { I18nService } from '../core/i18n/i18n.service';
import { PwaService } from '../core/pwa/pwa.service';
import { OfflineDialog } from './offline-dialog';
import { CONTACT_EMAIL, GITHUB_PROFILE_URL, INSTAGRAM_URL, KOFI_URL, LICENSE_URL, STUDIO_URL, REPO_URL, TIKTOK_URL, YOUTUBE_URL } from '../core/links';
import { TOOLS } from '../tools/tools.registry';
import { feedbackUrl } from './tool-feedback-url';

@Component({
  selector: 'app-footer',
  imports: [RouterLink, OfflineDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './footer.html',
  styleUrl: './footer.scss',
})
export class Footer {
  protected readonly i18n = inject(I18nService);
  protected readonly pwa = inject(PwaService);
  /** Anno del copyright: quello della build, uguale nel prerender e nel browser. */
  protected readonly year = inject(BuildDay).day.slice(0, 4);
  protected readonly kofi = KOFI_URL;
  protected readonly site = STUDIO_URL;
  protected readonly email = CONTACT_EMAIL;
  /** Numero di strumenti arrotondato per difetto alla decina ("130+"). */
  protected readonly toolCount = Math.floor(TOOLS.length / 10) * 10;
  protected readonly github = GITHUB_PROFILE_URL;
  protected readonly instagram = INSTAGRAM_URL;
  protected readonly tiktok = TIKTOK_URL;
  protected readonly youtube = YOUTUBE_URL;
  protected readonly license = LICENSE_URL;
  // il link al codice sorgente resta sempre visibile: la AGPL chiede di offrirlo a chi usa il sito
  protected readonly repo = REPO_URL;
  /** Modulo "nuovo strumento" (senza id né pagina dello strumento: solo lingua e URL canonico della pagina corrente). */
  protected readonly changelogSlug = computed(() => CHANGELOG_SLUG[this.i18n.lang()]);
  protected readonly suggest = computed(() =>
    feedbackUrl('new-tool', { slug: this.i18n.slug(), lang: this.i18n.lang() }),
  );
}
