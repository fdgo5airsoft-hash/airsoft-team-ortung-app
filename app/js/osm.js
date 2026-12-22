// Geländedaten aus OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL). Koordinaten in Metern: x nach Osten, y nach Norden.
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const AREA = { forest: 1, scrub: 1, grass: 1, farm: 1, water: 1, sand: 1, settle: 1, pitch: 1, building: 1 };
export function classify(t = {}) {
  if (t.building && t.building !== 'no') return 'building';
  const h = t.highway;
  if (h) {
    if (/^(motorway|trunk|primary|secondary|tertiary)/.test(h)) return 'road';
    if (/^(residential|unclassified|living_street|service|pedestrian)$/.test(h)) return 'street';
    if (h === 'track') return 'track';
    if (/^(path|footway|bridleway|cycleway|steps)$/.test(h)) return 'path';
    return null;
  }
  if (t.waterway === 'riverbank' || t.natural === 'water' || t.landuse === 'reservoir' || t.landuse === 'basin') return 'water';
  if (/^(river|stream|ditch|drain|canal)$/.test(t.waterway)) return 'stream';
  if (t.railway === 'rail') return 'rail';
  if (t.landuse === 'forest' || t.natural === 'wood') return 'forest';
  if (/^(scrub|heath|wetland)$/.test(t.natural)) return 'scrub';
  if (t.natural === 'grassland' || /^(meadow|grass|village_green)$/.test(t.landuse)) return 'grass';
  if (/^(farmland|orchard|vineyard)$/.test(t.landuse)) return 'farm';
  if (/^(sand|bare_rock|scree|beach)$/.test(t.natural) || t.landuse === 'quarry') return 'sand';
  if (/^(residential|industrial|commercial|retail|farmyard|military|brownfield)$/.test(t.landuse)) return 'settle';
  if (/^(pitch|playground|track)$/.test(t.leisure)) return 'pitch';
  if (/^(wall|fence|hedge|retaining_wall|city_wall)$/.test(t.barrier)) return 'fence';
  if (t.natural === 'cliff' || t.man_made === 'embankment') return 'cliff';
  return null;
}
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
function rings(ways) { // offene Teilstücke zu geschlossenen Ringen verbinden
  const pool = ways.map(w => w.slice()), out = [];
  while (pool.length) {
    let r = pool.pop();
    for (let hit = true; hit && !same(r[0], r.at(-1));) {
      hit = false;
      for (let i = 0; i < pool.length; i++) {
        const w = pool[i], e = r.at(-1);
        if (same(e, w[0])) r = r.concat(w.slice(1));
        else if (same(e, w.at(-1))) r = r.concat(w.slice(0, -1).reverse());
        else continue;
        pool.splice(i, 1); hit = true; break;
      }
    }
    if (r.length > 2) { if (!same(r[0], r.at(-1))) r.push(r[0]); out.push(r); }
  }
  return out;
}
export function parseOsm(json, [lat0, lon0]) {
  const ky = 111195.08, kx = ky * Math.cos(lat0 * Math.PI / 180), out = {};
  const pts = g => (g || []).filter(Boolean).map(p => [+((p.lon - lon0) * kx).toFixed(1), +((p.lat - lat0) * ky).toFixed(1)]);
  const add = (k, parts) => { if (parts.length) (out[k] ??= []).push(parts.map(p => p.flat())); };
  for (const e of json.elements || []) {
    const k = classify(e.tags);
    if (!k) continue;
    if (e.type === 'way') {
      const p = pts(e.geometry);
      if (p.length > 1) add(k, [p]);
    } else if (e.type === 'relation' && AREA[k]) {
      add(k, rings((e.members || []).filter(m => m.type === 'way').map(m => pts(m.geometry)).filter(p => p.length > 1)));
    }
  }
  return out;
}
export const query = (lat, lon, r) => {
  const a = `(around:${r},${lat.toFixed(5)},${lon.toFixed(5)})`, keys = 'highway|building|natural|landuse|waterway|railway|leisure|barrier|man_made';
  // is_in: findet auch den großen Wald, dessen Rand außerhalb des Umkreises liegt
  const inside = '[~"^(natural|landuse)$"~"."]';
  return `[out:json][timeout:60];is_in(${lat.toFixed(5)},${lon.toFixed(5)})->.i;(way(pivot.i)${inside};relation(pivot.i)[type=multipolygon]${inside};way[~"^(${keys})$"~"."]${a};relation[type=multipolygon][~"^(natural|landuse|building)$"~"."]${a};);out geom;`;
};
export async function loadArea(lat, lon, radius, onBytes, signal) {
  let err;
  for (const url of SERVERS) {
    try {
      const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query(lat, lon, radius) }), signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const rd = r.body.getReader(), parts = []; let n = 0;
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        parts.push(value); n += value.length; onBytes?.(n);
        if (n > 6e7) throw new Error('zu groß');
      }
      const j = JSON.parse(await new Blob(parts).text());
      if (j.remark && !j.elements?.length) throw new Error(j.remark);
      const layers = parseOsm(j, [lat, lon]);
      if (!Object.keys(layers).length) throw new Error('leer');
      return { id: String(Date.now()), lat, lon, radius, at: Date.now(), layers };
    } catch (e) { if (signal?.aborted) throw e; err = e; }
  }
  throw err;
}
export async function searchPlace(q) {
  const r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q, format: 'json', limit: 5, 'accept-language': 'de' }));
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return (await r.json()).map(p => ({ name: p.display_name, pos: [+p.lat, +p.lon] }));
}
