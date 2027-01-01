// Public transport as it runs in real life (end of 2026): Western Railway locals, Metro Lines 2A, 7 and 9, and the MBMT city buses.
// Hours run 0..24, and past midnight as 24.x so a night's last trains stay on the same service day.
// The figures are the published or widely reported ones; operators change them for blocks and holidays, so they are approximate.

// Minutes between trains, from each hour of the day: [from hour, minutes]. Outside first..last there is no service.
export const SERVICES = {
  // Western Railway suburban, Churchgate ⇄ Virar / Dahanu Road. Up = towards Churchgate, down = towards Virar.
  upSlow: { line: 'wr', kind: 'Slow', up: true, first: 4.1, last: 24.7, bands: [[4, 10], [5.5, 7], [7, 5], [11, 8], [16.5, 6], [21, 9], [23, 15]],
    dest: [['Churchgate', 5], ['Andheri', 2], ['Borivali', 2], ['Dadar', 1]], at: { Bhayandar: 0, 'Mira Road': 4 } },
  upFast: { line: 'wr', kind: 'Fast', up: true, first: 4.9, last: 23.4, bands: [[4.9, 15], [6.5, 6], [11, 12], [16.5, 8], [21, 15]],
    dest: [['Churchgate', 4], ['Dadar', 1], ['Andheri', 1]], at: { Bhayandar: 0, 'Mira Road': 3 } },
  dnSlow: { line: 'wr', kind: 'Slow', up: false, first: 4.6, last: 25.9, bands: [[4.6, 12], [6, 8], [8, 7], [11, 8], [16.5, 5], [21, 8], [23, 12], [24.5, 20]],
    dest: [['Virar', 6], ['Nala Sopara', 1], ['Vasai Road', 1], ['Dahanu Road', 1]], at: { 'Mira Road': 0, Bhayandar: 4 } },
  dnFast: { line: 'wr', kind: 'Fast', up: false, first: 5.4, last: 24.2, bands: [[5.4, 15], [7, 10], [11, 12], [16.5, 6], [21, 10], [23, 20]],
    dest: [['Virar', 8], ['Dahanu Road', 1], ['Nala Sopara', 1]], at: { 'Mira Road': 0, Bhayandar: 3 } },
  // Lines 2A (Yellow) and 7 (Red) run as one service through Dahisar (E): Andheri (W) ⇄ Dahisar (E) ⇄ Gundavali.
  l7: { line: 'l27', kind: 'Line 7', first: 6.0, last: 22.5, bands: [[6, 10], [8, 6], [11, 10], [17, 6], [21, 10]], dest: [['Gundavali', 1]], at: { 'Dahisar (East)': 0 } },
  l2a: { line: 'l27', kind: 'Line 2A', first: 6.0, last: 22.5, bands: [[6, 10], [8, 6], [11, 10], [17, 6], [21, 10]], dest: [['Andheri (W)', 1]], at: { 'Anand Nagar': -4, 'Dahisar (East)': 0 } },
  // Line 9 (Red, an extension of Line 7). Phase 1, Dahisar (E) ⇄ Kashigaon, opened on 8 April 2026, with trains through to Gundavali.
  l9n: { line: 'l9', kind: 'Line 9', first: 6.0, last: 22.5, bands: [[6, 12], [8, 8], [11, 12], [17, 8], [21, 12]], dest: [['Kashigaon', 1]],
    at: { 'Dahisar (East)': 0, 'Pandurang Wadi': 2, Miragaon: 4, Kashigaon: 6 } },
  l9s: { line: 'l9', kind: 'Line 9', first: 6.0, last: 22.5, bands: [[6, 12], [8, 8], [11, 12], [17, 8], [21, 12]], dest: [['Gundavali', 1]],
    at: { Kashigaon: 0, Miragaon: 2, 'Pandurang Wadi': 4, 'Dahisar (East)': 6 } },
};

export const LINES = {
  wr: { name: 'Western Railway locals', colour: '#b7a7ff', note: 'Churchgate ⇄ Virar / Dahanu Road. Slow locals stop everywhere; fast locals run non-stop south of Borivali, then call at Dahisar (some), Mira Road and Bhayandar. 12- and 15-car trains.' },
  l27: { name: 'Metro 2A + 7', colour: '#f5c518', note: 'Yellow Line 2A (Andheri W ⇄ Dahisar E, along Link Road) and Red Line 7 (Dahisar E ⇄ Gundavali, along the Western Express Highway) run through as one.' },
  l9: { name: 'Metro Line 9', colour: '#e5484d', note: 'Phase 1, Dahisar (E) ⇄ Kashigaon, has run since 8 April 2026, with trains through to Gundavali on Line 7. Phase 2 to Subhash Chandra Bose Stadium (Bhayandar W) is waiting for its safety clearance.',
    open: ['Dahisar (East)', 'Pandurang Wadi', 'Miragaon', 'Kashigaon'], soon: ['Sai Baba Nagar', 'Medtiya Nagar', 'Shaheed Bhagat Singh Garden', 'Subhash Chandra Bose Stadium'] },
};

// OpenStreetMap's station names, as the boards show them.
const RENAME = { 'Penkarpada Gaon': 'Pandurang Wadi', 'Dahisar (East) [Line 2]': 'Dahisar (East)', 'Dahisar (East) [Line 7]': 'Dahisar (East)', 'Dahisar (East) [Line 9]': 'Dahisar (East)' };
export const stationName = n => RENAME[n] || n;

// MBMT, the city's own buses (BEST runs no regular routes inside Mira-Bhayandar any more). Stops are the map's bus stops, by name.
export const BUSES = [
  { no: '14', from: 'Bhayandar Stn (E)', to: 'Borivali Stn (E)', via: 'Kashimira, Dahisar Check Naka', first: 7.4, last: 21.8, every: 15,
    stops: ['Bhayandar Fatak', 'Golden Nest Circle', 'Cinemax', 'Silver Park', 'Hatkesh', 'Green Park', 'Amar Palace', 'Mira Gaothan', 'Samrat Hotel', 'Golden Chemicals', 'Dahisar Toll Naka', 'Dahisar Check Naka'] },
  { no: '28', from: 'Bhayandar Stn (E)', to: 'Mira Road Stn (E)', via: 'Golden Nest, Shivar Garden', first: 6.5, last: 22.0, every: 30,
    stops: ['Bhayandar Fatak', 'Golden Nest Circle', 'Shivar Garden', 'Umrao', 'Mira Road East'] },
  { no: '10', from: 'Bhayandar Stn (W)', to: 'Thane Stn (E), Kopri', via: 'Kashimira, Ghodbunder Road', first: 6.0, last: 22.0, every: 20,
    stops: ['ST Bus Stand', 'Bhayandar Fatak', 'Golden Nest Circle', 'Cinemax', 'Silver Park', 'Hatkesh', 'Western Hotel', 'Ghodbunder Village', 'Varsova'] },
  { no: '12', from: 'Bhayandar Stn (E)', to: 'K. D. Empire', via: 'Hanuman Mandir, Ram Nagar', first: 6.5, last: 22.0, every: 20,
    stops: ['Bhayandar Fatak', 'Hanuman Mandir', 'Ram Nagar', 'K. D. Empire'] },
  { no: '17', from: 'Mira Road Stn (E)', to: 'Vinay Nagar', via: 'Jangid Circle, Hatkesh', first: 6.5, last: 22.0, every: 20,
    stops: ['Mira Road East', 'Umrao', 'Jangid Circle', 'Silver Park', 'Hatkesh', 'Vinay Nagar'] },
  { no: '23', from: 'Bhayandar Stn (E)', to: 'Penkarpada', via: 'Mira Road Stn (E), Kashimira', first: 6.5, last: 21.5, every: 30,
    stops: ['Bhayandar Fatak', 'Golden Nest Circle', 'Shivar Garden', 'Umrao', 'Mira Road East', 'Jangid Circle', 'Green Park', 'Mira Gaothan', 'Samrat Hotel', 'Golden Chemicals'] },
];

const svcHour = h => h < 3.5 ? h + 24 : h;   // 1 am belongs to the night before
const hash = (i, k) => { let x = Math.imul(i + 1, 2654435761) ^ Math.imul(k.length * 977 + k.charCodeAt(0), 40503); x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13; return (x >>> 0) / 4294967296; };

// Minutes between trains on a service at this hour, or 0 when it is not running.
export function headway(key, hour) { const s = SERVICES[key], h = svcHour(hour); if (!s || h < s.first || h > s.last) return 0; let m = s.bands[0][1]; for (const [from, v] of s.bands) if (h >= from) m = v; return m; }

// The day's departures from the service's first station, each with where it goes and how long it is.
const days = {};
function day(key) { if (days[key]) return days[key]; const s = SERVICES[key], out = [], tot = s.dest.reduce((a, d) => a + d[1], 0);
  for (let t = s.first, i = 0; t <= s.last + 1e-6; i++) { let r = hash(i, key) * tot, dest = s.dest[0][0]; for (const [d, w] of s.dest) if ((r -= w) < 0) { dest = d; break; }
    out.push({ t, dest, cars: s.line === 'wr' ? (s.kind === 'Fast' && hash(i, key + 'c') < .35 ? 15 : 12) : 6 });
    const m = headway(key, t % 24) || s.bands[s.bands.length - 1][1]; t += (m + (m >= 8 ? Math.round((hash(i, key + 'j') - .5) * 2) : 0)) / 60; }
  return days[key] = out; }

export const trainName = (key, d) => { const s = SERVICES[key]; return s.line === 'wr' ? d.dest + ' ' + s.kind : s.kind + ' → ' + d.dest; };

// The train that would be leaving now, to give a train that sets off in the game its name.
export function departure(key, hour) { const h = svcHour(hour), l = day(key); return l.find(d => d.t >= h - .02) || l[l.length - 1]; }

// The next departures from a station on the services that call there: [{ t: '9:14', dest, kind, key, mins }].
export function next(station, hour, n = 6, keys = Object.keys(SERVICES)) { const h = svcHour(hour), out = [];
  for (const key of keys) { const s = SERVICES[key], off = s.at[station]; if (off == null) continue;
    for (const d of day(key)) { const t = d.t + off / 60; if (t >= h) { out.push({ t, at: fmt(t), dest: d.dest, cars: d.cars, kind: s.kind, key, mins: Math.round((t - h) * 60) }); if (out.length > 60) break; } } }
  return out.sort((a, b) => a.t - b.t).slice(0, n); }

// First and last at a station, as clock times.
export function span(key, station) { const s = SERVICES[key], off = (s.at[station] ?? 0) / 60, l = day(key); return [fmt(l[0].t + off), fmt(l[l.length - 1].t + off)]; }

export const fmt = t => { t = (t % 24 + 24) % 24; let h = Math.floor(t), m = Math.round((t - h) * 60); if (m === 60) { h = (h + 1) % 24; m = 0; } return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };

// When the next bus leaves the first stop of a route: [clock time, minutes from now] or null after the last one.
export function nextBus(r, hour) { const h = svcHour(hour); for (let t = r.first; t <= r.last + 1e-6; t += r.every / 60) if (t >= h) return [fmt(t), Math.round((t - h) * 60)]; return null; }

// A word for how busy the line is now.
export function status(key, hour) { const m = headway(key, hour); if (!m) return 'No service now'; const s = SERVICES[key], h = svcHour(hour), peak = (h >= 7 && h < 11) || (h >= 16.5 && h < 21);
  return (peak ? 'Peak' : h >= 22 || h < 6 ? 'Late' : 'Off-peak') + ' · every ' + m + ' min'; }
