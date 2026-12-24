// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni: file, testo e coordinate (dati di posizione) non finiscono mai nel link. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['file', 'coords'] },
  to: { type: 'enum', values: ['gpx', 'kml', 'geojson', 'csv'] },
  track: { type: 'boolean' },
};
