/* The events job, run against saved copies of each source. node test/events_job.test.mjs */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, isEventy, mergeArticles, mergeTrends, parseItems, articles, trends, traffic, geohash, tmUrl, tmEvents, tripMinutes, nextSaturday, stopUrl, tripUrl, efUrl, efListings, mergeListings, FEEDS, TRENDS, TM, TP, EF, CITY, PLACES } from '../src/github/events.mjs';

const dir = fileURLToPath(new URL('./fixtures/', import.meta.url));
const read = (f) => readFileSync(dir + f, 'utf8');
let passed = 0;
async function t(name, fn) {
  try { await fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; }
}
const NOW = new Date('2026-12-03T01:00:00Z'); // Thu 3 Dec 2026, noon in Sydney
const KEY = 'tm-key-that-must-not-leak', TKEY = 'tfnsw-key-that-must-not-leak', HOME = 'Central Station';
const EFU = 'ef-user-that-must-not-leak', EFP = 'ef-pass-that-must-not-leak', EFB = Buffer.from(EFU + ':' + EFP).toString('base64');
const EFENV = { EVENTFINDA_USER: EFU, EVENTFINDA_PASS: EFP };
function site(over) {
  const calls = [];
  const pages = Object.assign({
    [FEEDS[0].url]: { status: 200, text: read('cp-feed.xml') },
    [FEEDS[1].url]: { status: 200, text: read('ss-feed.xml') },
    [TRENDS]: { status: 200, text: read('trends-au.xml') }
  }, over || {});
  const get = async (u, h) => {
    calls.push({ u, h });
    if (pages[u]) return pages[u];
    if (u.startsWith(TM)) return pages.tm || { status: 200, text: read('tm-events.json') };
    if (u.startsWith(EF)) return pages.ef || { status: 200, text: read('ef-events.json') };
    if (u.startsWith(TP + 'stop_finder')) return pages.stop || { status: 200, text: read('tfnsw-stop.json') };
    if (u.startsWith(TP + 'trip')) return pages.trip || { status: 200, text: read('tfnsw-trip.json') };
    return { status: 404, text: '' };
  };
  return { get, calls };
}

await t('listings feeds: the last 45 days, newest first, festive finds marked, only safe links', () => {
  const list = articles(parseItems(read('cp-feed.xml')), 'Concrete Playground', NOW);
  assert.deepStrictEqual(list.map((a) => [a.title, a.date, a.festive]), [
    ['The Best Cafes to Study and Work From', '2026-12-02', false],
    ['The Great Artist Market: Festive Edition at Felons Barrel Room', '2026-12-02', true],
    ['Christmas at Darling Harbour 2026', '2026-12-02', true]
  ], 'the August story is too old');
  assert.strictEqual(list[1].link, '', 'a javascript: link is dropped');
  assert.deepStrictEqual([list[2].cats, list[2].blurb], [['Events', 'Christmas'], 'A floating tree, free concerts & fireworks.']);
  const ss = articles(parseItems(read('ss-feed.xml')), 'Secret Sydney', NOW);
  assert.deepStrictEqual(ss.map((a) => [a.title, a.festive]), [
    ['A European-style Christmas night market is coming to Sydney – with snowfall', true],
    ['Sydney’s new museum is free', false]
  ]);
});

await t('Google Trends: searches as numbers, the news behind them, and which are about going out', () => {
  assert.deepStrictEqual([traffic('5000+'), traffic('5K+'), traffic('2,000+'), traffic('1M+'), traffic('')], [5000, 5000, 2000, 1000000, 0]);
  const list = trends(parseItems(read('trends-au.xml')));
  assert.deepStrictEqual(list.map((x) => [x.title, x.searches, x.eventy]), [['powderfinger tour dates', 5000, true], ['jack nicholson', 5000, false], ['carols in the domain', 2000, true]]);
  assert.deepStrictEqual(list[0].news, [{ title: 'Powderfinger announce reunion shows', link: 'https://example.com.au/powderfinger', source: 'Music News' }]);
  assert.strictEqual(list[2].news[0].link, '', 'only https links');
});

await t('Ticketmaster: 30 km around the city for 60 days, one row a show, no parking passes or cancelled shows', () => {
  const h = geohash(CITY.lat, CITY.lon, 9);
  assert.strictEqual(h.length, 9);
  assert.ok(h.startsWith('r3gx2'), 'Sydney city is in geohash cell r3gx2: ' + h);
  const u = new URL(tmUrl(KEY, NOW, 0));
  assert.deepStrictEqual(['countryCode', 'radius', 'unit', 'startDateTime', 'endDateTime', 'sort', 'page'].map((k) => u.searchParams.get(k)),
    ['AU', '30', 'km', '2026-12-03T01:00:00Z', '2027-02-01T01:00:00Z', 'date,asc', '0']);
  const list = tmEvents(JSON.parse(read('tm-events.json'))._embedded.events);
  assert.deepStrictEqual(list.map((e) => [e.name, e.date, e.time, e.venue, e.min, e.url ? 'link' : '']), [
    ['Messiah', '2026-12-10', '19:00', 'Sydney Opera House', null, ''],
    ['Powderfinger', '2026-12-12', '19:30', 'Qudos Bank Arena', 89.9, 'link']
  ], 'a link to another site is dropped');
  assert.deepStrictEqual([list[1].suburb, list[1].lat, list[1].lon, list[1].seg, list[1].genre, list[1].max], ['Sydney Olympic Park', -33.8463, 151.0644, 'Music', 'Rock', 199]);
});

await t('Transport for NSW: home stop found by name, quickest trip next Saturday 5pm, rounded to 5 minutes', () => {
  assert.strictEqual(nextSaturday(NOW), '2026-12-05');
  assert.strictEqual(nextSaturday(new Date('2026-12-05T01:00:00Z')), '2026-12-12', 'on a Saturday, the next one');
  const su = new URL(stopUrl(HOME));
  assert.deepStrictEqual([su.searchParams.get('name_sf'), su.searchParams.get('outputFormat')], [HOME, 'rapidJSON']);
  const tu = new URL(tripUrl('200060', -33.8463, 151.0644, '2026-12-05'));
  assert.deepStrictEqual(['itdDate', 'itdTime', 'name_origin', 'type_destination', 'name_destination'].map((k) => tu.searchParams.get(k)), ['20261205', '1700', '200060', 'coord', '151.0644:-33.8463:EPSG:4326']);
  assert.strictEqual(tripMinutes(JSON.parse(read('tfnsw-trip.json'))), 40, '41 minutes door to door is about 40');
  assert.strictEqual(tripMinutes({ journeys: [{ legs: [{ duration: 600 }] }] }), 10, 'from leg durations when times are missing');
  assert.strictEqual(tripMinutes({ journeys: [] }), null);
});

await t('a run with no secrets: the free feeds only, nothing asked of Ticketmaster or Transport for NSW', async () => {
  const s = site();
  const out = await build({ now: NOW, get: s.get, env: {}, wait: 0 });
  assert.deepStrictEqual([out.sources.cp, out.sources.ss, out.sources.trends, out.sources.tm, out.sources.tfnsw],
    [{ ok: true, n: 3 }, { ok: true, n: 2 }, { ok: true, n: 3, eventy: 2 }, { off: true }, { off: true }]);
  assert.ok(!s.calls.some((c) => c.u.startsWith(TM) || c.u.startsWith(TP)));
  assert.deepStrictEqual([out.window.from, out.window.to, out.events.length], ['2026-12-03', '2027-02-01', 0]);
});

await t('a run with every secret: shows with travel times, and no key or home in the file', async () => {
  const s = site();
  const out = await build({ now: NOW, get: s.get, env: { TICKETMASTER_KEY: KEY, TFNSW_KEY: TKEY, HOME_PLACE: HOME }, wait: 0 });
  assert.deepStrictEqual([out.sources.tm, out.sources.tfnsw], [{ ok: true, n: 2, of: 5 }, { ok: true, n: 2, of: 2, places: PLACES.length }]);
  assert.deepStrictEqual(out.events.map((e) => [e.name, e.travel]), [['Messiah', 40], ['Powderfinger', 40]]);
  assert.deepStrictEqual([out.travel.at, out.travel.places[0]], ['2026-12-03', { place: 'Circular Quay', mins: 40 }]);
  const tp = s.calls.filter((c) => c.u.startsWith(TP));
  assert.ok(tp.length === 3 + PLACES.length && tp.every((c) => c.h && c.h.Authorization === 'apikey ' + TKEY), 'Transport for NSW gets its key in the header');
  assert.ok(s.calls.filter((c) => c.u.startsWith(TM)).length === 1, 'one page is enough');
  const file = JSON.stringify(out);
  assert.ok(!file.includes(KEY) && !file.includes(TKEY) && !file.includes(HOME) && !file.includes('200060'), 'no key, home or home stop in events.json');
});

await t('sources that fail are noted and the rest still comes through', async () => {
  const s = site({ [FEEDS[1].url]: { status: 403, text: 'blocked' }, [TRENDS]: { status: 0, text: '' }, tm: { status: 401, text: '{"fault":{}}' } });
  const logs = [];
  const out = await build({ now: NOW, get: s.get, env: { TICKETMASTER_KEY: KEY, TFNSW_KEY: TKEY, HOME_PLACE: HOME }, wait: 0, log: (m) => logs.push(m) });
  assert.deepStrictEqual([out.sources.cp.ok, out.sources.ss, out.sources.trends, out.sources.tm, out.sources.tfnsw],
    [true, { ok: false, tried: 403 }, { ok: false, tried: 0 }, { ok: false, tried: 401 }, { ok: true, n: 0, of: 0, places: PLACES.length }]);
  assert.ok(logs.length === 3 && !logs.join(' ').includes(KEY), 'logged without the key');
  const s2 = site({ stop: { status: 200, text: '{"locations":[]}' } });
  const out2 = await build({ now: NOW, get: s2.get, env: { TICKETMASTER_KEY: KEY, TFNSW_KEY: TKEY, HOME_PLACE: HOME }, wait: 0 });
  assert.deepStrictEqual([out2.sources.tfnsw, out2.events.every((e) => !('travel' in e))], [{ ok: false, tried: 200 }, true], 'a home stop that is not found: no travel times');
});

await t('Ticketmaster pages: reads on while there are more, at most 5', async () => {
  const page = (n, total) => ({ status: 200, text: JSON.stringify({ _embedded: { events: [{ id: 'e' + n, name: 'Show ' + n, url: 'https://www.ticketmaster.com.au/e' + n, dates: { start: { localDate: '2026-12-2' + n } } }] }, page: { totalPages: total, totalElements: total } }) });
  let n = 0;
  const get = async (u) => (u.startsWith(TM) ? page(n++, 9) : { status: 404, text: '' });
  const out = await build({ now: NOW, get, env: { TICKETMASTER_KEY: KEY }, wait: 0 });
  assert.deepStrictEqual([n, out.events.length, out.sources.tm.of], [5, 5, 9]);
});

await t('each run adds to what earlier runs found, for 45 days', async () => {
  const first = await build({ now: NOW, get: site().get, env: {}, wait: 0 });
  assert.deepStrictEqual(first.goingOut.map((x) => [x.title, x.first, x.last]), [['powderfinger tour dates', '2026-12-03', '2026-12-03'], ['carols in the domain', '2026-12-03', '2026-12-03']]);
  const later = new Date('2026-12-10T01:00:00Z');
  const fresh = '<rss><channel><item><title>New Year at the Quay</title><link>https://concreteplayground.com/sydney/nye</link><pubDate>Wed, 09 Dec 2026 01:00:00 +0000</pubDate></item></channel></rss>';
  const trend = '<rss xmlns:ht="x"><channel><item><title>powderfinger tour dates</title><ht:approx_traffic>20K+</ht:approx_traffic><pubDate>Wed, 9 Dec 2026 20:00:00 -0800</pubDate></item></channel></rss>';
  const s = site({ [FEEDS[0].url]: { status: 200, text: fresh }, [FEEDS[1].url]: { status: 500, text: '' }, [TRENDS]: { status: 200, text: trend } });
  const next = await build({ prev: first, now: later, get: s.get, env: {}, wait: 0 });
  assert.strictEqual(next.articles.length, 6, 'yesterday\'s 5 kept, today\'s 1 added, Secret Sydney down today');
  assert.strictEqual(next.articles[0].title, 'New Year at the Quay');
  assert.deepStrictEqual(next.goingOut.map((x) => [x.title, x.first, x.last, x.searches]), [['powderfinger tour dates', '2026-12-03', '2026-12-10', 20000], ['carols in the domain', '2026-12-03', '2026-12-03', 2000]]);
  const old = mergeArticles([], [{ src: 'x', title: 'Gone', date: '2026-10-01' }, { src: 'x', title: 'Kept', date: '2026-11-01' }], '2026-12-10');
  assert.deepStrictEqual(old.map((a) => a.title), ['Kept'], 'older than 45 days drops off');
  assert.deepStrictEqual(mergeTrends([], [{ title: 'old', last: '2026-10-01', searches: 1 }], '2026-12-10'), []);
});

await t('going-out searches: tours, shows and markets yes; lottery and sport no', () => {
  assert.ok(isEventy('powderfinger tour dates', []));
  assert.ok(isEventy('pitbull australia tour', []));
  assert.ok(isEventy('ellie goulding', [{ title: 'Ellie Goulding announces Australian tour, tickets on sale Friday' }]));
  assert.ok(!isEventy('150 million powerball', [{ title: "Whatever you do, don't buy this ticket" }]));
  assert.ok(!isEventy('roland dane', [{ title: 'Dane declares youth in charge amid Supercars shift' }]));
  assert.ok(!isEventy('spurs vs raptors', [{ title: 'Spurs win in overtime' }]));
  assert.deepStrictEqual(mergeTrends([], [{ title: '150 million powerball', last: '2026-12-03', searches: 100, news: [] }, { title: 'pitbull australia tour', last: '2026-12-03', searches: 10000, news: [] }], '2026-12-04').map((x) => x.title),
    ['pitbull australia tour'], 'noise kept by an earlier run is cleared');
});

await t('travel times with no Ticketmaster key: the usual spots, worked out once a week', async () => {
  const s = site();
  const out = await build({ now: NOW, get: s.get, env: { TFNSW_KEY: TKEY, HOME_PLACE: HOME }, wait: 0 });
  assert.deepStrictEqual([out.sources.tm, out.sources.tfnsw, out.travel.places.length], [{ off: true }, { ok: true, n: 0, of: 0, places: PLACES.length }, PLACES.length]);
  assert.ok(!JSON.stringify(out).includes(HOME), 'the home station stays out of the file');
  const s2 = site();
  const next = await build({ prev: out, now: new Date('2026-12-06T01:00:00Z'), get: s2.get, env: { TFNSW_KEY: TKEY, HOME_PLACE: HOME }, wait: 0 });
  assert.strictEqual(s2.calls.filter((c) => c.u.startsWith(TP + 'trip')).length, 0, 'three days later, kept');
  assert.strictEqual(next.travel.at, '2026-12-03');
  const s3 = site();
  await build({ prev: out, now: new Date('2026-12-10T01:00:00Z'), get: s3.get, env: { TFNSW_KEY: TKEY, HOME_PLACE: HOME }, wait: 0 });
  assert.strictEqual(s3.calls.filter((c) => c.u.startsWith(TP + 'trip')).length, PLACES.length, 'a week on, worked out again');
});

await t('Eventfinda: dormant until both secrets are set, and nothing asked of it', async () => {
  for (const env of [{}, { EVENTFINDA_USER: EFU }, { EVENTFINDA_PASS: EFP }]) {
    const s = site();
    const out = await build({ now: NOW, get: s.get, env, wait: 0, efWait: 0 });
    assert.deepStrictEqual([out.sources.ef, out.listings], [{ off: true }, []]);
    assert.ok(!s.calls.some((c) => c.u.startsWith(EF)));
  }
});

await t('Eventfinda: 30 km around the city for 45 days, one row a listing, links back to eventfinda.com.au', () => {
  const u = new URL(efUrl(NOW, 40));
  assert.deepStrictEqual(['point', 'radius', 'order', 'rows', 'offset', 'start_date', 'end_date'].map((k) => u.searchParams.get(k)),
    [CITY.lat + ',' + CITY.lon, '30', 'date', '20', '40', '2026-12-03', '2027-01-17']);
  const list = efListings(JSON.parse(read('ef-events.json')).events);
  assert.deepStrictEqual(list, [
    { src: 'Eventfinda', id: '912002', title: 'Summer Light: Photographs & Film', link: 'https://www.eventfinda.com.au/2026/summer-light-exhibition/sydney',
      date: '2026-11-20', start: '10:00', end: '2027-01-26', where: 'Art Gallery of NSW', suburb: 'Sydney CBD', festive: false, lat: -33.8688, lon: 151.2173 },
    { src: 'Eventfinda', id: '912003', title: 'Parramatta Makers Market', link: 'https://www.eventfinda.com.au/2026/makers-market/parramatta',
      date: '2026-12-12', start: '09:00', where: 'Parramatta Square', free: true, festive: true },
    { src: 'Eventfinda', id: '912001', title: 'Carols in the Domain', link: 'https://www.eventfinda.com.au/2026/carols-in-the-domain/sydney',
      date: '2026-12-19', start: '19:30', where: 'The Domain', suburb: 'Sydney CBD', free: true, festive: true, lat: -33.8696, lon: 151.2156 }
  ], 'cancelled, off-site, duplicate, parking and undated listings are dropped; http links become https');
});

await t('Eventfinda: the secrets go in a Basic header only, never in the file or the log', async () => {
  const s = site(), logs = [];
  const out = await build({ now: NOW, get: s.get, env: EFENV, wait: 0, efWait: 0, log: (m) => logs.push(m) });
  const ef = s.calls.filter((c) => c.u.startsWith(EF));
  assert.ok(ef.length === 1 && ef[0].h.Authorization === 'Basic ' + EFB, 'one page, Basic auth');
  assert.ok(!ef[0].u.includes(EFU) && !ef[0].u.includes(EFP), 'not in the address');
  assert.deepStrictEqual([out.sources.ef, out.listings.map((x) => x.id)], [{ ok: true, n: 3, of: 7 }, ['912002', '912003', '912001']]);
  const bad = site({ ef: { status: 401, text: '{"error":"bad credentials"}' } });
  await build({ now: NOW, get: bad.get, env: EFENV, wait: 0, efWait: 0, log: (m) => logs.push(m) });
  const seen = JSON.stringify(out) + logs.join(' ');
  assert.ok(logs.length === 1 && [EFU, EFP, EFB].every((k) => !seen.includes(k)), 'logged once, without the secrets');
});

await t('Eventfinda: pages of 20 a second apart, at most 8, capped at 150 soonest first', async () => {
  let n = 0;
  const page = (off) => ({ status: 200, text: JSON.stringify({ '@attributes': { count: 400 }, events: Array.from({ length: 20 }, (_, i) => {
    const k = off + i, day = '2026-12-' + String(4 + (k % 27)).padStart(2, '0');
    return { id: 7000 + k, name: 'Listing ' + k, url: 'https://www.eventfinda.com.au/2026/l' + k + '/sydney', datetime_start: day + ' 18:00:00' };
  }) }) });
  const get = async (u) => { if (!u.startsWith(EF)) return { status: 404, text: '' }; n++; return page(Number(new URL(u).searchParams.get('offset'))); };
  const out = await build({ now: NOW, get, env: EFENV, wait: 0, efWait: 0 });
  assert.deepStrictEqual([n, out.sources.ef, out.listings.length], [8, { ok: true, n: 160, of: 400 }, 150]);
  assert.ok(out.listings.every((x, i, a) => !i || a[i - 1].date <= x.date), 'sorted by date');
  let m = 0;
  const short = async (u) => (u.startsWith(EF) ? (m++, { status: 200, text: read('ef-events.json') }) : { status: 404, text: '' });
  await build({ now: NOW, get: short, env: EFENV, wait: 0, efWait: 0 });
  assert.strictEqual(m, 1, 'a short page is the last');
});

await t('Eventfinda: each run adds to the last by id, finished listings drop off, a failed run keeps what was found', async () => {
  const first = await build({ now: NOW, get: site().get, env: EFENV, wait: 0, efWait: 0 });
  const later = new Date('2026-12-14T01:00:00Z');
  const fresh = JSON.stringify({ '@attributes': { count: 2 }, events: [
    { id: 912001, name: 'Carols in the Domain (sold out)', url: 'https://www.eventfinda.com.au/2026/carols-in-the-domain/sydney', datetime_start: '2026-12-19 19:30:00' },
    { id: 912099, name: 'New Year Picnic', url: 'https://www.eventfinda.com.au/2026/nye-picnic/sydney', datetime_start: '2026-12-31 17:00:00' }] });
  const next = await build({ prev: first, now: later, get: site({ ef: { status: 200, text: fresh } }).get, env: EFENV, wait: 0, efWait: 0 });
  assert.deepStrictEqual(next.listings.map((x) => [x.id, x.title, x.festive]), [
    ['912002', 'Summer Light: Photographs & Film', false], ['912001', 'Carols in the Domain (sold out)', true], ['912099', 'New Year Picnic', true]
  ], 'the 12 December market is over; carols updated; the exhibition runs to January');
  const down = await build({ prev: next, now: later, get: site({ ef: { status: 500, text: '' } }).get, env: EFENV, wait: 0, efWait: 0 });
  assert.deepStrictEqual([down.sources.ef, down.listings.length], [{ ok: false, tried: 500 }, 3]);
  const many = Array.from({ length: 200 }, (_, i) => ({ src: 'Eventfinda', id: 'x' + i, title: 't', link: '', date: '2026-12-' + String(10 + (i % 20)), festive: false }));
  assert.strictEqual(mergeListings([], many, '2026-12-03').length, 150);
  assert.deepStrictEqual(mergeListings([], [{ src: 'Other', id: 'a', date: '2026-12-20' }, { src: 'Eventfinda', id: 'b', date: 'soon' }], '2026-12-03'), [], 'only well-formed Eventfinda rows');
});

console.log(passed + ' groups passed');
