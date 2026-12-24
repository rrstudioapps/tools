// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { isValidZone } from '../timezone-converter/timezones';
import { CITIES } from './sunrise-sunset.cities';

export const CUSTOM = 'custom';

/** Nel link: città o coordinate scritte a mano, fuso e data. La posizione rilevata dal dispositivo non ci va mai. */
export const SHARE_SCHEMA: Schema = {
  city: { type: 'enum', values: [...CITIES.map((c) => c.id), CUSTOM] },
  lat: { type: 'string', max: 12, chars: '0123456789.,-' },
  lon: { type: 'string', max: 12, chars: '0123456789.,-' },
  zone: { type: 'string', max: 64, valid: isValidZone },
  date: { type: 'string', max: 10, chars: '0123456789-' },
};
