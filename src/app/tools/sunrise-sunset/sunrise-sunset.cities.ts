// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Località proposte: capoluoghi italiani e città del mondo, coordinate approssimate del centro. */
export interface City {
  id: string;
  group: 'it' | 'world';
  it: string;
  en: string;
  lat: number;
  lon: number;
  zone: string;
}

const italy = (id: string, it: string, lat: number, lon: number, en = it): City => ({ id, group: 'it', it, en, lat, lon, zone: 'Europe/Rome' });
const world = (id: string, it: string, en: string, lat: number, lon: number, zone: string): City => ({ id, group: 'world', it, en, lat, lon, zone });

export const CITIES: readonly City[] = [
  italy('ancona', 'Ancona', 43.6158, 13.5189),
  italy('aosta', 'Aosta', 45.7375, 7.3154),
  italy('bari', 'Bari', 41.1171, 16.8719),
  italy('bologna', 'Bologna', 44.4949, 11.3426),
  italy('bolzano', 'Bolzano', 46.4983, 11.3548),
  italy('cagliari', 'Cagliari', 39.2238, 9.1217),
  italy('campobasso', 'Campobasso', 41.561, 14.6684),
  italy('catania', 'Catania', 37.5079, 15.083),
  italy('catanzaro', 'Catanzaro', 38.9098, 16.5877),
  italy('firenze', 'Firenze', 43.7696, 11.2558, 'Florence'),
  italy('genova', 'Genova', 44.4056, 8.9463, 'Genoa'),
  italy('laquila', 'L’Aquila', 42.3498, 13.3995),
  italy('lecce', 'Lecce', 40.3515, 18.175),
  italy('messina', 'Messina', 38.1938, 15.554),
  italy('milano', 'Milano', 45.4642, 9.19, 'Milan'),
  italy('napoli', 'Napoli', 40.8518, 14.2681, 'Naples'),
  italy('palermo', 'Palermo', 38.1157, 13.3615),
  italy('perugia', 'Perugia', 43.1107, 12.3908),
  italy('potenza', 'Potenza', 40.6404, 15.8056),
  italy('roma', 'Roma', 41.9028, 12.4964, 'Rome'),
  italy('torino', 'Torino', 45.0703, 7.6869, 'Turin'),
  italy('trento', 'Trento', 46.0748, 11.1217),
  italy('trieste', 'Trieste', 45.6495, 13.7768),
  italy('venezia', 'Venezia', 45.4408, 12.3155, 'Venice'),
  italy('verona', 'Verona', 45.4384, 10.9916),
  world('amsterdam', 'Amsterdam', 'Amsterdam', 52.3676, 4.9041, 'Europe/Amsterdam'),
  world('athens', 'Atene', 'Athens', 37.9838, 23.7275, 'Europe/Athens'),
  world('beijing', 'Pechino', 'Beijing', 39.9042, 116.4074, 'Asia/Shanghai'),
  world('berlin', 'Berlino', 'Berlin', 52.52, 13.405, 'Europe/Berlin'),
  world('buenos-aires', 'Buenos Aires', 'Buenos Aires', -34.6037, -58.3816, 'America/Argentina/Buenos_Aires'),
  world('cairo', 'Il Cairo', 'Cairo', 30.0444, 31.2357, 'Africa/Cairo'),
  world('delhi', 'Delhi', 'Delhi', 28.6139, 77.209, 'Asia/Kolkata'),
  world('dubai', 'Dubai', 'Dubai', 25.2048, 55.2708, 'Asia/Dubai'),
  world('honolulu', 'Honolulu', 'Honolulu', 21.3069, -157.8583, 'Pacific/Honolulu'),
  world('johannesburg', 'Johannesburg', 'Johannesburg', -26.2041, 28.0473, 'Africa/Johannesburg'),
  world('lisbon', 'Lisbona', 'Lisbon', 38.7223, -9.1393, 'Europe/Lisbon'),
  world('london', 'Londra', 'London', 51.5074, -0.1278, 'Europe/London'),
  world('longyearbyen', 'Longyearbyen (Svalbard)', 'Longyearbyen (Svalbard)', 78.2232, 15.6267, 'Arctic/Longyearbyen'),
  world('los-angeles', 'Los Angeles', 'Los Angeles', 34.0522, -118.2437, 'America/Los_Angeles'),
  world('madrid', 'Madrid', 'Madrid', 40.4168, -3.7038, 'Europe/Madrid'),
  world('mexico-city', 'Città del Messico', 'Mexico City', 19.4326, -99.1332, 'America/Mexico_City'),
  world('moscow', 'Mosca', 'Moscow', 55.7558, 37.6173, 'Europe/Moscow'),
  world('nairobi', 'Nairobi', 'Nairobi', -1.2921, 36.8219, 'Africa/Nairobi'),
  world('new-york', 'New York', 'New York', 40.7128, -74.006, 'America/New_York'),
  world('paris', 'Parigi', 'Paris', 48.8566, 2.3522, 'Europe/Paris'),
  world('reykjavik', 'Reykjavík', 'Reykjavík', 64.1466, -21.9426, 'Atlantic/Reykjavik'),
  world('sao-paulo', 'San Paolo', 'São Paulo', -23.5505, -46.6333, 'America/Sao_Paulo'),
  world('singapore', 'Singapore', 'Singapore', 1.3521, 103.8198, 'Asia/Singapore'),
  world('sydney', 'Sydney', 'Sydney', -33.8688, 151.2093, 'Australia/Sydney'),
  world('tokyo', 'Tokyo', 'Tokyo', 35.6762, 139.6503, 'Asia/Tokyo'),
  world('tromso', 'Tromsø', 'Tromsø', 69.6492, 18.9553, 'Europe/Oslo'),
];
