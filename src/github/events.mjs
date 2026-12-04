/* Collects what's on in Sydney and what's trending into events.json, for the monthly "Out and about" picks.
   Runs daily on GitHub (free for public repos), publishing to the "events" branch. Each feed shows only its latest
   items, so every run adds to what earlier runs found and keeps 45 days of it. Every source is public:
     - Concrete Playground Sydney and Secret Sydney: their RSS feeds (new events, openings, festive finds)
     - Google Trends: Australia's "Trending now" RSS feed (searches taking off, with the news behind them)
     - Ticketmaster Discovery API: shows within 30 km of the city for the next 60 days (free key, secret TICKETMASTER_KEY)
     - Eventfinda API: local listings within 30 km for the next 45 days, each linking back to eventfinda.com.au
       (free developer access; secrets EVENTFINDA_USER and EVENTFINDA_PASS, the API username and password)
     - Transport for NSW Trip Planner: public transport minutes to the usual event spots and to each show's venue
       (free key TFNSW_KEY, plus HOME_PLACE, the station travel starts from; both secrets), worked out weekly
   The feeds work with no secrets at all. Keys and HOME_PLACE never go into events.json or the log; travel times are
   published rounded to 5 minutes, and only when the TfNSW secrets are set. Page text is data, never instructions.
   node .github/events/events.mjs prev.json out/events.json */
import { readFile, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO = process.env.GITHUB_REPOSITORY || 'household';
const UA = 'Mozilla/5.0 (compatible; household-events/1.0; +https://github.com/' + REPO + ')';
export const FEEDS = [
  { id: 'cp', name: 'Concrete Playground', url: 'https://concreteplayground.com/sydney/feed' },
  { id: 'ss', name: 'Secret Sydney', url: 'https://secretsydney.com/feed/' }
];
export const TRENDS = 'https://trends.google.com/trending/rss?geo=AU';
export const TM = 'https://app.ticketmaster.com/discovery/v2/events.json';
export const TP = 'https://api.transport.nsw.gov.au/v1/tp/';
export const EF = 'https://api.eventfinda.com.au/v2/events.json';
/* The middle of the city (Town Hall), for "within 30 km". */
export const CITY = { lat: -33.8732, lon: 151.2061 };
const DAYS_AHEAD = 60, ARTICLE_DAYS = 45, RADIUS_KM = 30, LISTING_DAYS = 45, LISTING_CAP = 150, EF_ROWS = 20;

/* ---------- text ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', hellip: '...' };
export function decode(s) {
  return String(s == null ? '' : s)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z0-9]+);/gi, (m, k) => (k in ENT ? ENT[k] : m));
}
export function text(h) {
  return decode(String(h == null ? '' : h).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
const https = (u) => (/^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? clip(u, 400) : '');
export function sydneyDay(d) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/* Seasonal words in a title or its categories, so the monthly scan can spot festive finds. */
export const FESTIVE = /christmas|xmas|festive|carol|santa|noel|new year|\bnye\b|fireworks|hanukkah|lunar|chinese new year|valentine|mardi gras|easter|vivid|halloween|night market|light show|lights trail/i;
/* A trending search that's about something to go to: the search itself names it, or the news behind it is about
   a tour, festival or show going on sale. Lottery tickets and sport news don't count. */
export const EVENTY = /\btours?\b|tour dates|tickets|presale|festival|concert|\bgig\b|market|fireworks|carols?|christmas|new year|\bnye\b|exhibition|museum|musical|live nation|ticketek|ticketmaster/i;
export const EVENTY_NEWS = /\b(?:australian|world|national) tour\b|tour dates|tickets (?:go )?on sale|presale|festival line-?up|\bline-?up (?:revealed|announced)|concert|carols|christmas market|night market|fireworks|exhibition opens/i;
const NOT_EVENTY = /powerball|lotto|lottery|oz lotto|\bvs\b|\bv\b|afl|nrl|cricket|supercars/i;
export function isEventy(title, news) {
  if (NOT_EVENTY.test(title)) return false;
  return EVENTY.test(title) || (Array.isArray(news) ? news : []).some((n) => n && EVENTY_NEWS.test(n.title || ''));
}

/* ---------- RSS ---------- */
export function parseItems(xml) {
  const items = [], re = /<item\b[^>]*>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(String(xml)))) {
    const b = m[1];
    const tag = (name) => { const r = new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*?)<\\/' + name + '>', 'i').exec(b); return r ? r[1] : ''; };
    const cats = [];
    b.replace(/<category\b[^>]*>([\s\S]*?)<\/category>/gi, (_, c) => { const t = text(c); if (t) cats.push(t); return _; });
    const news = [];
    b.replace(/<ht:news_item\b[^>]*>([\s\S]*?)<\/ht:news_item>/gi, (_, n) => {
      const nt = (name) => { const r = new RegExp('<ht:' + name + '\\b[^>]*>([\\s\\S]*?)<\\/ht:' + name + '>', 'i').exec(n); return r ? text(r[1]) : ''; };
      news.push({ title: clip(nt('news_item_title'), 200), link: https(nt('news_item_url')), source: clip(nt('news_item_source'), 80) });
      return _;
    });
    items.push({ title: text(tag('title')), link: text(tag('link')), pub: text(tag('pubDate')), desc: text(tag('description')), cats, traffic: text(tag('ht:approx_traffic')), news });
  }
  return items;
}
const when = (pub) => { const t = Date.parse(pub); return isFinite(t) ? t : 0; };

/* Articles from a listings site's feed: the last 45 days, newest first. */
export function articles(items, src, now) {
  const since = now.getTime() - ARTICLE_DAYS * 864e5;
  return items.filter((i) => i.title && when(i.pub) >= since).sort((a, b) => when(b.pub) - when(a.pub)).slice(0, 60).map((i) => ({
    src, title: clip(i.title, 200), link: https(i.link), date: sydneyDay(new Date(when(i.pub))), cats: i.cats.slice(0, 6).map((c) => clip(c, 40)),
    festive: FESTIVE.test(i.title + ' ' + i.cats.join(' ')), blurb: clip(i.desc, 240)
  }));
}

/* "5K+" or "20,000+" searches -> 5000 or 20000. */
export function traffic(s) {
  const m = /([\d,.]+)\s*([KkMm]?)\+?/.exec(String(s || ''));
  if (!m) return 0;
  const n = parseFloat(m[1].replace(/,/g, ''));
  return Math.round(n * (/k/i.test(m[2]) ? 1e3 : /m/i.test(m[2]) ? 1e6 : 1));
}
export function trends(items) {
  return items.filter((i) => i.title).slice(0, 40).map((i) => ({
    title: clip(i.title, 120), traffic: clip(i.traffic, 20), searches: traffic(i.traffic), at: when(i.pub) ? new Date(when(i.pub)).toISOString() : '',
    news: i.news.slice(0, 3), eventy: isEventy(i.title, i.news)
  }));
}

/* ---------- Ticketmaster ---------- */
const B32 = '0123456789bcdefghjkmnpqrstuvwxyz';
export function geohash(lat, lon, len = 9) {
  let la = [-90, 90], lo = [-180, 180], bit = 0, ch = 0, even = true, out = '';
  while (out.length < len) {
    const r = even ? lo : la, v = even ? lon : lat, mid = (r[0] + r[1]) / 2;
    if (v >= mid) { ch = ch * 2 + 1; r[0] = mid; } else { ch = ch * 2; r[1] = mid; }
    even = !even;
    if (++bit === 5) { out += B32[ch]; bit = 0; ch = 0; }
  }
  return out;
}
const tmTime = (d) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
export function tmUrl(key, now, page) {
  const q = new URLSearchParams({ apikey: key, countryCode: 'AU', geoPoint: geohash(CITY.lat, CITY.lon, 9), radius: String(RADIUS_KM), unit: 'km',
    startDateTime: tmTime(now), endDateTime: tmTime(new Date(now.getTime() + DAYS_AHEAD * 864e5)), size: '200', sort: 'date,asc', page: String(page) });
  return TM + '?' + q.toString();
}
const SKIP = /parking|car park|carpark|upgrade|vip package|hospitality package|gift card|voucher|merch|locker/i;
export function tmEvents(list) {
  const seen = new Set(), out = [];
  (Array.isArray(list) ? list : []).forEach((e) => {
    if (!e || typeof e !== 'object' || !e.name || SKIP.test(e.name)) return;
    const st = e.dates && e.dates.start || {}, status = e.dates && e.dates.status && e.dates.status.code || '';
    if (/cancel|postpon/i.test(status) || !/^\d{4}-\d{2}-\d{2}$/.test(st.localDate || '')) return;
    const v = (e._embedded && Array.isArray(e._embedded.venues) && e._embedded.venues[0]) || {}, c = (Array.isArray(e.classifications) && e.classifications[0]) || {};
    const key = (e.name + '|' + st.localDate + '|' + (v.name || '')).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const pr = (Array.isArray(e.priceRanges) && e.priceRanges[0]) || {}, loc = v.location || {};
    const lat = Number(loc.latitude), lon = Number(loc.longitude), url = https(e.url);
    out.push({
      id: clip(e.id, 40), name: clip(text(e.name), 160), date: st.localDate, time: /^\d{2}:\d{2}/.test(st.localTime || '') ? st.localTime.slice(0, 5) : '',
      seg: clip(c.segment && c.segment.name, 40), genre: clip(c.genre && c.genre.name, 40), venue: clip(v.name, 120), suburb: clip(v.city && v.city.name, 60),
      lat: isFinite(lat) && lat ? +lat.toFixed(5) : null, lon: isFinite(lon) && lon ? +lon.toFixed(5) : null,
      min: pr.min > 0 ? Math.round(pr.min * 100) / 100 : null, max: pr.max > 0 ? Math.round(pr.max * 100) / 100 : null, cur: clip(pr.currency, 3),
      onsale: clip(e.sales && e.sales.public && e.sales.public.startDateTime, 25),
      url: /^https:\/\/([a-z0-9-]+\.)*(ticketmaster|livenation)\.com(\.au)?\//i.test(url) ? url : ''
    });
  });
  return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/* ---------- Eventfinda ---------- */
/* Listings within 30 km of the city for the next 45 days, soonest first. The API allows 20 a page and one request a
   second; the username and password go in a Basic header and nowhere else. */
export function efUrl(now, offset) {
  const today = sydneyDay(now);
  const q = new URLSearchParams({ point: CITY.lat + ',' + CITY.lon, radius: String(RADIUS_KM), order: 'date', rows: String(EF_ROWS),
    offset: String(offset), start_date: today, end_date: addDays(today, LISTING_DAYS) });
  return EF + '?' + q.toString();
}
const efAuth = (user, pass) => 'Basic ' + Buffer.from(user + ':' + pass).toString('base64');
const EF_LINK = /^https:\/\/(www\.)?eventfinda\.com\.au\/[^\s"'<>]*$/i;
const efWhen = (s) => { const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(s || '')); return m ? { day: m[1], time: m[2] ? m[2] + ':' + m[3] : '' } : null; };
/* One row a listing: date is its first day, start its start time, end its last day when it runs over several. */
export function efListings(list) {
  const seen = new Set(), out = [];
  (Array.isArray(list) ? list : []).forEach((e) => {
    if (!e || typeof e !== 'object' || e.id == null || !e.name || SKIP.test(e.name)) return;
    if (e.is_cancelled === true || e.is_cancelled === 1 || e.is_cancelled === '1') return;
    const id = clip(e.id, 40), a = efWhen(e.datetime_start), b = efWhen(e.datetime_end);
    const link = String(e.url || '').replace(/^http:\/\/(www\.)?eventfinda\.com\.au\//i, 'https://www.eventfinda.com.au/');
    if (seen.has(id) || !a || !EF_LINK.test(link)) return;
    seen.add(id);
    const loc = e.location && typeof e.location === 'object' ? e.location : {}, cat = e.category && typeof e.category === 'object' ? e.category : {};
    const parts = text(e.location_summary).split(/\s*,\s*/).filter(Boolean), title = clip(text(e.name), 160);
    const row = { src: 'Eventfinda', id, title, link: clip(link, 400), date: a.day };
    if (a.time && a.time !== '00:00') row.start = a.time;
    if (b && b.day > a.day) row.end = b.day;
    row.where = clip(text(loc.name) || parts[0] || '', 120);
    if (parts.length >= 3) row.suburb = clip(parts[parts.length - 2], 60);
    if (e.is_free === true || e.is_free === 1 || e.is_free === '1') row.free = true;
    row.festive = FESTIVE.test(title + ' ' + text(cat.name));
    const p = e.point || {}, lat = Number(p.lat), lon = Number(p.lng != null ? p.lng : p.lon);
    if (isFinite(lat) && isFinite(lon) && lat && lon) { row.lat = +lat.toFixed(5); row.lon = +lon.toFixed(5); }
    out.push(row);
  });
  return out.sort((x, y) => (x.date + (x.start || '')).localeCompare(y.date + (y.start || '')));
}
/* Today's listings replace earlier copies; earlier ones stay until they've finished; at most 150, soonest first. */
export function mergeListings(fresh, prev, today) {
  const by = new Map();
  [...(Array.isArray(fresh) ? fresh : []), ...(Array.isArray(prev) ? prev : [])].forEach((x) => {
    if (x && x.src === 'Eventfinda' && x.id && /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') && (x.end || x.date) >= today && !by.has(x.id)) by.set(x.id, x);
  });
  return [...by.values()].sort((x, y) => (x.date + (x.start || '')).localeCompare(y.date + (y.start || ''))).slice(0, LISTING_CAP);
}

/* ---------- Transport for NSW ---------- */
/* Where Sydney's festivals, markets and shows usually are, for "about N minutes by public transport". */
export const PLACES = [
  ['Circular Quay', -33.8612, 151.2108], ['The Rocks', -33.8590, 151.2081], ['Sydney Opera House', -33.8568, 151.2153], ['Barangaroo', -33.8610, 151.2017],
  ['Martin Place', -33.8679, 151.2101], ['Town Hall and QVB', -33.8732, 151.2061], ['The Domain', -33.8688, 151.2173], ['Darling Harbour', -33.8752, 151.2006],
  ['Surry Hills', -33.8860, 151.2120], ['Carriageworks', -33.8936, 151.1931], ['Newtown', -33.8981, 151.1790], ['Moore Park', -33.8930, 151.2245],
  ['Bondi Beach', -33.8915, 151.2767], ['Manly', -33.8000, 151.2846], ['North Sydney', -33.8390, 151.2072], ['Chatswood', -33.7969, 151.1803],
  ['Sydney Olympic Park', -33.8463, 151.0644], ['Parramatta Square', -33.8170, 151.0034], ['Parramatta Park', -33.8148, 150.9980],
  ['Top Ryde', -33.8133, 151.1060], ['North Ryde Common', -33.8012, 151.1208], ['Boronia Park, Hunters Hill', -33.8260, 151.1398]
].map(([name, lat, lon]) => ({ name, lat, lon }));
const TP_V = '10.2.1.42';
export function nextSaturday(now) {
  const s = sydneyDay(now), dow = new Date(s + 'T12:00:00Z').getUTCDay();
  return addDays(s, ((6 - dow + 7) % 7) || 7);
}
export function stopUrl(place) {
  return TP + 'stop_finder?' + new URLSearchParams({ outputFormat: 'rapidJSON', type_sf: 'any', name_sf: place, coordOutputFormat: 'EPSG:4326', TfNSWSF: 'true', version: TP_V }).toString();
}
export function tripUrl(from, lat, lon, day) {
  return TP + 'trip?' + new URLSearchParams({ outputFormat: 'rapidJSON', coordOutputFormat: 'EPSG:4326', depArrMacro: 'dep', itdDate: day.replace(/-/g, ''), itdTime: '1700',
    type_origin: 'any', name_origin: from, type_destination: 'coord', name_destination: lon + ':' + lat + ':EPSG:4326', calcNumberOfTrips: '3', TfNSWTR: 'true', version: TP_V }).toString();
}
/* The quickest journey's door-to-door minutes, rounded to 5. */
export function tripMinutes(j) {
  let best = 0;
  (j && Array.isArray(j.journeys) ? j.journeys : []).forEach((jr) => {
    const legs = Array.isArray(jr && jr.legs) ? jr.legs : [];
    if (!legs.length) return;
    const a = Date.parse(legs[0].origin && (legs[0].origin.departureTimeEstimated || legs[0].origin.departureTimePlanned));
    const b = Date.parse(legs[legs.length - 1].destination && (legs[legs.length - 1].destination.arrivalTimeEstimated || legs[legs.length - 1].destination.arrivalTimePlanned));
    let m = isFinite(a) && isFinite(b) && b > a ? (b - a) / 6e4 : legs.reduce((s, l) => s + (Number(l.duration) || 0), 0) / 60;
    if (m > 0 && (!best || m < best)) best = m;
  });
  return best >= 3 && best <= 300 ? Math.max(5, Math.round(best / 5) * 5) : null;
}

/* ---------- keeping what earlier runs found ---------- */
/* Articles from this run and earlier ones, one each, for the last 45 days, newest first. */
export function mergeArticles(now, prev, today) {
  const since = addDays(today, -ARTICLE_DAYS), seen = new Set(), out = [];
  [...now, ...(Array.isArray(prev) ? prev : [])].forEach((a) => {
    if (!a || typeof a !== 'object' || !a.title || !(a.date >= since)) return;
    const k = (a.link || a.src + '|' + a.title).toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(a);
  });
  return out.sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 250);
}
/* Searches about going out, across runs: when first and last seen, and the most searches reached. */
export function mergeTrends(list, prev, today) {
  const since = addDays(today, -ARTICLE_DAYS), by = new Map();
  (Array.isArray(prev) ? prev : []).forEach((t) => { if (t && t.title && t.last >= since && isEventy(t.title, t.news)) by.set(t.title.toLowerCase(), Object.assign({}, t)); });
  list.filter((t) => t.eventy).forEach((t) => {
    const k = t.title.toLowerCase(), o = by.get(k);
    if (o) { o.last = today; o.searches = Math.max(o.searches || 0, t.searches); o.traffic = o.searches === t.searches ? t.traffic : o.traffic; if (t.news.length) o.news = t.news; }
    else by.set(k, { title: t.title, traffic: t.traffic, searches: t.searches, first: today, last: today, news: t.news });
  });
  return [...by.values()].sort((a, b) => String(b.last).localeCompare(String(a.last)) || b.searches - a.searches).slice(0, 80);
}

/* ---------- putting it together ---------- */
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (t) => { try { return JSON.parse(t); } catch (e) { return null; } };
export async function build({ prev = {}, now = new Date(), get, env = {}, wait = 300, efWait = 1100, log = () => {} }) {
  const P = prev && typeof prev === 'object' ? prev : {};
  const today = sydneyDay(now), out = { v: 1, updated: now.toISOString(), window: { from: today, to: addDays(today, DAYS_AHEAD) }, sources: {}, articles: [], trends: [], goingOut: [], events: [], listings: [] };

  for (const f of FEEDS) {
    const r = await get(f.url, { Accept: 'application/rss+xml, application/xml;q=0.9, */*;q=0.5' });
    const items = r && r.status === 200 ? parseItems(r.text) : [];
    if (items.length) { const list = articles(items, f.name, now); out.articles.push(...list); out.sources[f.id] = { ok: true, n: list.length }; }
    else { log(f.name + ' feed not read'); out.sources[f.id] = { ok: false, tried: r ? r.status : 0 }; }
    await pause(wait);
  }

  const tr = await get(TRENDS, { Accept: 'application/rss+xml, application/xml;q=0.9, */*;q=0.5' });
  const ti = tr && tr.status === 200 ? parseItems(tr.text) : [];
  if (ti.length) { out.trends = trends(ti); out.sources.trends = { ok: true, n: out.trends.length, eventy: out.trends.filter((t) => t.eventy).length }; }
  else { log('Google Trends feed not read'); out.sources.trends = { ok: false, tried: tr ? tr.status : 0 }; }

  out.articles = mergeArticles(out.articles, P.articles, today);
  out.goingOut = mergeTrends(out.trends, P.goingOut, today);

  if (!env.TICKETMASTER_KEY) out.sources.tm = { off: true };
  else {
    const all = [];
    let page = 0, pages = 1, status = 0, total = 0;
    while (page < pages && page < 5) {
      const r = await get(tmUrl(env.TICKETMASTER_KEY, now, page), { Accept: 'application/json' });
      status = r ? r.status : 0;
      const j = status === 200 ? json(r.text) : null;
      if (!j) break;
      const list = j._embedded && Array.isArray(j._embedded.events) ? j._embedded.events : [];
      all.push(...list);
      pages = Math.max(0, Number(j.page && j.page.totalPages) || 0);
      total = Number(j.page && j.page.totalElements) || all.length;
      page++;
      if (page < pages) await pause(Math.max(wait, 250));
    }
    if (all.length || status === 200) { out.events = tmEvents(all); out.sources.tm = { ok: true, n: out.events.length, of: total }; }
    else { log('Ticketmaster not read (status ' + status + ')'); out.sources.tm = { ok: false, tried: status }; }
  }

  if (!env.EVENTFINDA_USER || !env.EVENTFINDA_PASS) out.sources.ef = { off: true };
  else {
    const h = { Accept: 'application/json', Authorization: efAuth(env.EVENTFINDA_USER, env.EVENTFINDA_PASS) }, all = [];
    let offset = 0, count = Infinity, status = 0;
    while (offset < count && offset < Math.ceil(LISTING_CAP / EF_ROWS) * EF_ROWS) {
      if (offset) await pause(efWait);
      const r = await get(efUrl(now, offset), h);
      status = r ? r.status : 0;
      const j = status === 200 ? json(r.text) : null;
      if (!j) break;
      const list = Array.isArray(j.events) ? j.events : j.events && Array.isArray(j.events.event) ? j.events.event : [];
      all.push(...list);
      const c = Number(j['@attributes'] && j['@attributes'].count);
      count = isFinite(c) && c >= 0 ? c : all.length;
      if (list.length < EF_ROWS) break;
      offset += EF_ROWS;
    }
    if (all.length || status === 200) {
      const fresh = efListings(all);
      out.listings = mergeListings(fresh, P.listings, today);
      out.sources.ef = { ok: true, n: fresh.length, of: isFinite(count) ? count : all.length };
    } else {
      log('Eventfinda not read (status ' + status + ')');
      out.listings = mergeListings([], P.listings, today);
      out.sources.ef = { ok: false, tried: status };
    }
  }

  if (!env.TFNSW_KEY || !env.HOME_PLACE) out.sources.tfnsw = { off: true };
  else {
    const h = { Accept: 'application/json', Authorization: 'apikey ' + env.TFNSW_KEY };
    const sf = await get(stopUrl(env.HOME_PLACE), h), sj = sf && sf.status === 200 ? json(sf.text) : null;
    const locs = sj && Array.isArray(sj.locations) ? sj.locations : [];
    const home = (locs.find((l) => l && l.isBest) || locs[0] || {}).id;
    if (!home) { log('Transport for NSW: the home stop was not found'); out.sources.tfnsw = { ok: false, tried: sf ? sf.status : 0 }; }
    else {
      const day = nextSaturday(now), venues = new Map();
      out.events.forEach((e) => { const k = e.venue + '|' + e.lat + '|' + e.lon; if (e.lat != null && e.lon != null && !venues.has(k) && venues.size < 25) venues.set(k, e); });
      let n = 0;
      for (const [k, e] of venues) {
        const r = await get(tripUrl(home, e.lat, e.lon, day), h);
        const mins = r && r.status === 200 ? tripMinutes(json(r.text)) : null;
        if (mins) { n++; out.events.forEach((x) => { if (x.venue + '|' + x.lat + '|' + x.lon === k) x.travel = mins; }); }
        await pause(Math.max(wait, 250));
      }
      /* The usual spots change little, so they're worked out once a week and kept in between. */
      const pt = P.travel && typeof P.travel === 'object' ? P.travel : null;
      if (pt && Array.isArray(pt.places) && pt.places.length && pt.at >= addDays(today, -6)) out.travel = pt;
      else {
        const places = [];
        for (const pl of PLACES) {
          const r = await get(tripUrl(home, pl.lat, pl.lon, day), h);
          const mins = r && r.status === 200 ? tripMinutes(json(r.text)) : null;
          if (mins) places.push({ place: pl.name, mins });
          await pause(Math.max(wait, 250));
        }
        out.travel = places.length ? { at: today, by: 'public transport, Saturday about 5pm', places } : (pt || { places: [] });
      }
      out.sources.tfnsw = { ok: n > 0 || out.travel.places.length > 0, n, of: venues.size, places: out.travel.places.length };
    }
  }
  return out;
}

async function realGet(url, headers) {
  try {
    const r = await fetch(url, { headers: Object.assign({ 'User-Agent': UA }, headers || {}), redirect: 'follow', signal: AbortSignal.timeout(20000) });
    return { status: r.status, text: await r.text() };
  } catch (e) {
    return { status: 0, text: '' };
  }
}

async function main() {
  const [prevPath = 'prev.json', outPath = 'out/events.json'] = process.argv.slice(2);
  let prev = {};
  try { prev = JSON.parse(await readFile(prevPath, 'utf8')); } catch (e) { prev = {}; }
  const env = { TICKETMASTER_KEY: process.env.TICKETMASTER_KEY || '', TFNSW_KEY: process.env.TFNSW_KEY || '', HOME_PLACE: process.env.HOME_PLACE || '',
    EVENTFINDA_USER: process.env.EVENTFINDA_USER || '', EVENTFINDA_PASS: process.env.EVENTFINDA_PASS || '' };
  const out = await build({ prev, get: realGet, env, log: (m) => console.log('::warning::' + m) });
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, JSON.stringify(out));
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'written=true\n');
  const s = out.sources, say = (x, what) => (!x ? 'not run' : x.off ? 'no key yet' : x.ok ? x.n + ' ' + what : 'not read' + (x.tried ? ' (' + x.tried + ')' : ''));
  console.log('Concrete Playground: ' + say(s.cp, 'articles') + ' (' + out.articles.filter((a) => a.src === 'Concrete Playground' && a.festive).length + ' festive)' +
    ' | Secret Sydney: ' + say(s.ss, 'articles') + ' | Google Trends: ' + say(s.trends, 'searches') + (s.trends && s.trends.ok ? ' (' + s.trends.eventy + ' about events)' : '') +
    ' | Ticketmaster: ' + say(s.tm, 'events') + ' | Eventfinda: ' + say(s.ef, 'listings') + ' | Travel times: ' + (s.tfnsw && s.tfnsw.off ? 'no key yet' : s.tfnsw && s.tfnsw.ok ? (s.tfnsw.places || 0) + ' spots, ' + s.tfnsw.n + ' venues' : 'not read' + (s.tfnsw && s.tfnsw.tried ? ' (' + s.tfnsw.tried + ')' : '')) +
    ' | Kept: ' + out.articles.length + ' articles over 45 days, ' + out.goingOut.length + ' going-out searches, ' + out.listings.length + ' listings');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
