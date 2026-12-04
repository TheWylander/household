/* Builds deals.json for the household app from public sources. GitHub runs it free every Wednesday, when the
   supermarket specials change, and on Saturday morning for Umall's weekend picks, and publishes only when something is new.
     - OzBargain's grocery feeds: deals people post, with when they end.
     - The weekly "Catalogue Half-Price Report" on OzBargain: every Coles and Woolworths half-price item in the NSW catalogue.
     - Harris Farm's online specials: the public product list their Shopify shop serves.
     - Umall, Sydney's online Asian supermarket (the same range as Asian Grocer Online): its half-price picks, Saturday to
       Tuesday, and its weekly specials, Wednesday to Friday, from the public product lists of its Shopify shop.
     - Meat Emporium, Sydney's big meat market: whatever its Shopify shop has marked down (a was-price above the price).
     - JFC Online, the Sydney shop of Japan Food Corporation: the same, from its online shop's public product list.
   Nothing about the household is in here. Each phone picks out what matters to it.
   Run: node deals.mjs prev.json out/deals.json   (prev.json is the last deals.json, or {}) */
import { readFile, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO = process.env.GITHUB_REPOSITORY || 'household';
const UA = 'Mozilla/5.0 (compatible; household-deals/1.0; +https://github.com/' + REPO + ')';
const OZB = 'https://www.ozbargain.com.au';
export const FEEDS = [
  OZB + '/cat/groceries/feed',
  OZB + '/deals/coles.com.au/feed',
  OZB + '/deals/woolworths.com.au/feed',
  OZB + '/deals/harrisfarm.com.au/feed',
  OZB + '/deals/liquorland.com.au/feed'   // Liquorland's own site turns GitHub away, so its deals come from OzBargain
];
const HF = 'https://www.harrisfarm.com.au';
/* "online-specials" is the site's All Specials list. The others are its biggest specials aisles, in case that one moves. */
export const HF_LISTS = ['online-specials', 'grocery-specials', 'fruit-and-veg-specials'];
/* OzBargain categories worth showing in a grocery app. */
const KEEP_CATS = /\/cat\/(groceries|alcohol|gift-cards)$/;
const STATE = /^(NSW|VIC|QLD|SA|WA|TAS|ACT|NT)$/;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const LINK_OK = /^https:\/\/(www\.)?(ozbargain\.com\.au|coles\.com\.au|woolworths\.com\.au|harrisfarm\.com\.au|umall\.com\.au|meatemporium\.com\.au|syd\.jfconline\.com\.au)\//;
const UM = 'https://www.umall.com.au';
const ME = 'https://www.meatemporium.com.au';
const JF = 'https://syd.jfconline.com.au';
/* Umall's lists and when each runs: from (0 Sunday to 6 Saturday), for this many more days. */
export const UM_LISTS = [{ handle: 'half-price', from: 6, days: 3 }, { handle: 'weekly-special', from: 3, days: 2 }];

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', ndash: '-', mdash: '-', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', hellip: '...' };
export function decode(s) {
  return String(s == null ? '' : s)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z0-9]+);/gi, (m, k) => (k in ENT ? ENT[k] : m));
}
/* Visible text of a bit of HTML or XML. */
export function text(h) {
  return decode(String(h == null ? '' : h).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
export const cents = (s) => {
  const m = /(\d+(?:\.\d{1,2})?)/.exec(String(s == null ? '' : s).replace(/,/g, ''));
  return m ? Math.round(parseFloat(m[1]) * 100) : 0;
};
export function sydneyDay(d) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/* Supermarket specials run Wednesday to Tuesday. */
export function specialsWeek(s) {
  const back = (new Date(s + 'T12:00:00Z').getUTCDay() + 4) % 7, from = addDays(s, -back);
  return { from, to: addDays(from, 6) };
}
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
const safeLink = (u) => (LINK_OK.test(String(u || '')) ? clip(u, 300) : '');
/* A product's photo, from Harris Farm and Umall's Shopify stores: only a plain image file on Shopify's image CDN. */
export const IMG_OK = /^https:\/\/cdn\.shopify\.com\/s\/files\/[A-Za-z0-9_./%-]+\.(?:jpe?g|png|webp)(?:\?v=\d+)?$/i;
export function shopImg(p) {
  const i = p && Array.isArray(p.images) ? p.images[0] : null, u = i && typeof i.src === 'string' ? i.src.replace(/^(?:https?:)?\/\//, 'https://') : '';
  return u.length <= 300 && IMG_OK.test(u) ? u : '';
}

/* ---------- OzBargain feeds ---------- */
export function parseRss(xml) {
  const items = [], re = /<item\b[^>]*>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(String(xml)))) {
    const b = m[1];
    const tag = (name) => { const r = new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*?)<\\/' + name + '>', 'i').exec(b); return r ? r[1] : ''; };
    const meta = {};
    const mm = /<ozb:meta\b([^>]*)>/i.exec(b);
    if (mm) mm[1].replace(/([\w:-]+)="([^"]*)"/g, (_, k, v) => { meta[k] = decode(v); });
    const flag = /<ozb:title-msg\b[^>]*type="([^"]*)"/i.exec(b);
    const cats = [];
    b.replace(/<category\b([^>]*)>([\s\S]*?)<\/category>/gi, (_, a, c) => { const d = /domain="([^"]*)"/.exec(a); cats.push({ name: text(c), domain: d ? d[1] : '' }); });
    items.push({ title: text(tag('title')), link: text(tag('link')), desc: text(tag('description')), pub: text(tag('pubDate')), cats, meta, flag: flag ? flag[1].toLowerCase() : '' });
  }
  return items;
}
/* "[NSW, ACT] Iceberg Lettuce $1.50 @ Harris Farm" -> states, what, store. */
export function splitTitle(t) {
  let title = String(t || '').trim(), states = [];
  const s = /^\[([^\]]+)\]\s*/.exec(title);
  if (s) {
    const parts = s[1].split(/\s*(?:,|\/|&|\band\b)\s*/i).filter(Boolean).map((x) => x.toUpperCase());
    if (parts.length && parts.every((x) => STATE.test(x))) { states = parts; title = title.slice(s[0].length); }
  }
  const at = title.lastIndexOf(' @ ');
  return { states, what: at > 0 ? title.slice(0, at).trim() : title, store: at > 0 ? title.slice(at + 3).trim() : '' };
}
const dayOf = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(iso || '') ? iso.slice(0, 10) : '');
/* A deal ending at midnight ends the day before. */
const lastDay = (iso) => { const d = dayOf(iso); if (!d) return ''; return /T00:00(:00)?/.test(iso) ? addDays(d, -1) : d; };
const pubDay = (s) => { const d = new Date(s); return isNaN(d) ? '' : sydneyDay(d); };
export const nodeId = (link) => { const m = /\/node\/(\d+)/.exec(String(link || '')); return m ? m[1] : ''; };
export const isReport = (it) => /\+\s*\d+\s+More\s+@\s+Coles\s+(?:and|&)\s+Woolworths/i.test(it.title) || /Half-?Price Report/i.test(it.desc);

export function toDeals(items, today) {
  const seen = {}, out = [];
  items.forEach((it) => {
    const id = nodeId(it.link);
    if (!id || seen[id]) return;
    seen[id] = true;
    if (it.flag === 'expired' || it.flag === 'targeted') return;
    const main = it.cats.find((c) => /\/cat\//.test(c.domain));
    if (main && !KEEP_CATS.test(main.domain)) return;
    const t = splitTitle(it.title);
    if (t.states.length && t.states.indexOf('NSW') < 0) return;
    const to = lastDay(it.meta.expiry), from = dayOf(it.meta.starting) || pubDay(it.pub);
    if (to && to < today) return;
    const votes = (Number(it.meta['votes-pos']) || 0) - (Number(it.meta['votes-neg']) || 0);
    out.push({ id, t: clip(t.what, 160), s: clip(t.store, 40), st: t.states, link: OZB + '/node/' + id, from, to, votes, hp: isReport(it) || undefined });
  });
  return out.sort((a, b) => (a.from < b.from ? 1 : a.from > b.from ? -1 : b.votes - a.votes));
}

/* ---------- The Card Network (TCN) gift cards ---------- */
/* Its deals come from OzBargain: the brand's own feed and the gift card feed, plus any in the feeds above. Which shops
   each card is taken at comes from OzBargain's gift card wiki, whose table of TCN's multi-choice cards the community
   keeps up to date; it's read once a week. */
export const TCN_FEEDS = [OZB + '/brand/the-card-network/feed', OZB + '/cat/gift-cards/feed'];
export const TCN_WIKI = [OZB + '/wiki/_export/xhtml/gift_card_deals_retailer_faq', OZB + '/wiki/gift_card_deals_retailer_faq'];
const TCN_RE = /\bTCN\b|\bthe card network\b/i;
const CARD_LINK_OK = /^https:\/\/([a-z0-9-]+\.)?(thecardnetwork\.com\.au|card\.gift|choicecard\.gift)(\/[^\s"'<>]*)?$/i;
/* Cards taken at a kind of place rather than a list of shops, so the wiki's table doesn't have them. */
export const TCN_EXTRA = ['Good Food', 'Cinema', 'Pamper', 'Pub & Bar', 'Restaurant', 'Holiday & Hotel'];
const pad2 = (n) => String(n).padStart(2, '0');
/* Bumped when the way the card list is read changes, so the next run reads it afresh. */
const TCN_V = 2;
export function tcnCards(html) {
  const h = String(html || ''), heads = [], re = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let m;
  while ((m = re.exec(h))) heads.push({ at: m.index, end: re.lastIndex, lv: Number(m[1]), t: text(m[2]) });
  const i = heads.findIndex((x) => /^TCN gift cards?$/i.test(x.t));
  if (i < 0) return null;
  const top = heads[i], next = heads.slice(i + 1).find((x) => x.lv <= top.lv), sec = h.slice(top.end, next ? next.at : h.length);
  const as = /correct as at\s+(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})/i.exec(text(sec)), mo = as ? monthIdx(as[2]) : -1;
  const asAt = as && mo >= 0 ? as[3] + '-' + pad2(mo + 1) + '-' + pad2(as[1]) : '';
  const cards = [], seen = {};
  sec.replace(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi, (row, inner) => {
    const cells = [];
    inner.replace(/<t([dh])\b[^>]*>([\s\S]*?)<\/t\1>/gi, (c, k, body) => { cells.push(body); return c; });
    const n = cells.length >= 2 ? clip(text(cells[0]), 40) : '';
    if (!/^TCN\s+\S/i.test(n) || seen[n.toLowerCase()]) return row;
    const href = decode((/<a\b[^>]*href="([^"]+)"/i.exec(cells[0]) || [])[1] || ''), link = CARD_LINK_OK.test(href) ? clip(href, 200) : '';
    /* A card taken at a kind of place is described by its merchant category, not a list of shops. */
    const plain = text(cells[1]);
    if (/\bMCC\b|categori[sz]ed as/i.test(plain)) {
      seen[n.toLowerCase()] = true;
      cards.push({ n, link, shops: [], top: [], note: clip(plain, 300) });
      return row;
    }
    /* Shops in bold are the ones the page picks out as popular for gift card deals. */
    const marked = cells[1].replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (b, tag, x) => '\u0001' + x + '\u0002');
    const shops = [], popular = [], have = {};
    text(marked).split(/\s*,\s*/).forEach((s) => {
      const name = clip(s.replace(/[\u0001\u0002]/g, '').replace(/\s+/g, ' ').trim(), 60), k = name.toLowerCase();
      if (!name || have[k]) return;
      have[k] = true;
      shops.push(name);
      if (s.indexOf('\u0001') >= 0) popular.push(name);
    });
    if (shops.length < 3) return row;
    seen[n.toLowerCase()] = true;
    cards.push({ n, link, shops: shops.slice(0, 200), top: popular.slice(0, 20) });
    return row;
  });
  return cards.filter((c) => c.shops.length).length >= 5 ? { asAt, cards: cards.slice(0, 40) } : null;
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* TCN's deals: how much off (or roughly how much back in points: 20x Everyday Rewards or Flybuys points is about 10%),
   where, and which of its cards. */
export function tcnDeals(items, today, cardNames) {
  const names = Array.from(new Set((cardNames || []).concat(TCN_EXTRA))).filter(Boolean).sort((a, b) => b.length - a.length);
  const seen = {}, out = [];
  items.forEach((it) => {
    const id = nodeId(it.link), t = splitTitle(it.title);
    if (!id || seen[id] || !(it.tcn || TCN_RE.test(it.title) || /^card\.gift$/i.test(t.store))) return;
    seen[id] = true;
    if (it.flag === 'expired' || it.flag === 'targeted') return;
    if (t.states.length && t.states.indexOf('NSW') < 0) return;
    const to = lastDay(it.meta.expiry), from = dayOf(it.meta.starting) || pubDay(it.pub);
    if (to && to < today) return;
    let rest = ' ' + t.what.replace(/\([^)]*\)/g, ' ').replace(/\b(e-?)?gift\s*cards?\b/gi, ' ') + ' ';
    const found = [];
    names.forEach((n) => {
      const r = new RegExp('([^A-Za-z])' + escRe(n) + '(?![A-Za-z])', 'i'), mm = r.exec(rest);
      if (!mm) return;
      found.push({ n, at: mm.index });
      rest = rest.slice(0, mm.index + 1) + ' '.repeat(n.length) + rest.slice(mm.index + 1 + n.length);
    });
    const pct = /(\d{1,2}(?:\.\d+)?)\s*%\s*off/i.exec(t.what), x = /(\d{1,2})x\s+(?:EDR|Everyday Rewards|Flybuys)/i.exec(t.what);
    const off = pct ? Math.round(Number(pct[1])) : 0;
    out.push({ id, t: clip(t.what, 160), s: clip(t.store, 40), link: OZB + '/node/' + id, from, to,
      votes: (Number(it.meta['votes-pos']) || 0) - (Number(it.meta['votes-neg']) || 0), off, back: !off && x ? Math.round(Number(x[1]) / 2) : 0,
      cards: found.sort((a, b) => a.at - b.at).map((f) => f.n).slice(0, 20) });
  });
  return out.sort((a, b) => (a.from < b.from ? 1 : a.from > b.from ? -1 : b.votes - a.votes)).slice(0, 20);
}

/* ---------- the weekly half-price report ---------- */
function monthIdx(name) { const k = String(name || '').toLowerCase().slice(0, 3); return MONTHS.findIndex((m) => m.slice(0, 3) === k); }
export function parseReport(html) {
  const h = String(html || ''), plain = text(h);
  const head = /Half-?Price Report\s*[-–—]\s*(\d{4})-(\d{2})-(\d{2})/i.exec(plain);
  const out = { date: head ? head[1] + '-' + head[2] + '-' + head[3] : '', from: '', to: '', items: [] };
  const valid = /Valid from\s+\w+\s+(\d{1,2})\s+([A-Za-z]+)\s+to\s+\w+\s+(\d{1,2})\s+([A-Za-z]+)/i.exec(plain);
  const year = head ? Number(head[1]) : new Date().getUTCFullYear();
  if (valid && monthIdx(valid[2]) >= 0 && monthIdx(valid[4]) >= 0) {
    const fm = monthIdx(valid[2]), tm = monthIdx(valid[4]), ty = tm < fm ? year + 1 : year;
    const p = (n) => String(n).padStart(2, '0');
    out.from = year + '-' + p(fm + 1) + '-' + p(valid[1]);
    out.to = ty + '-' + p(tm + 1) + '-' + p(valid[3]);
  } else if (out.date) { out.from = out.date; out.to = addDays(out.date, 6); }
  const tables = /<table\b[\s\S]*?<\/table>/gi;
  let tm, lastEnd = 0;
  while ((tm = tables.exec(h))) {
    const before = h.slice(lastEnd, tm.index);
    lastEnd = tm.index + tm[0].length;
    const heads = before.match(/<(h[1-6]|strong|b)\b[^>]*>[\s\S]*?<\/\1>/gi);
    const cat = heads ? clip(text(heads[heads.length - 1]), 40) : '';
    const rows = tm[0].match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
    rows.forEach((r) => {
      const cells = (r.match(/<t[dh]\b[^>]*>[\s\S]*?<\/t[dh]>/gi) || []);
      if (cells.length < 6) return;
      const c = cells.map(text), store = /^coles$/i.test(c[0]) ? 'Coles' : /^woolworths$/i.test(c[0]) ? 'Woolworths' : '';
      if (!store) return;
      const was = cents(c[2]), now = cents(c[4]), off = parseInt(c[5], 10) || (was ? Math.round((was - now) / was * 100) : 0);
      if (!(now > 0) || !(was >= now) || !c[1]) return;
      const a = /href="([^"]+)"/i.exec(cells[1]);
      out.items.push({ s: store, n: clip(c[1], 120), was, now, off, cat, last: clip(c[6] || '', 40), link: a ? safeLink(decode(a[1])) : '', src: 'hp' });
    });
  }
  return out;
}

/* ---------- Harris Farm ---------- */
/* Harris Farm's "was" price is often per kilo while the special is per item or pack (a 250g brie "was $36.99"), so
   only the special price is kept. Its product types carry shelf codes: "Frdg1-Cheese" is Cheese. */
export const hfCat = (t) => clip(String(t || '').replace(/^[A-Za-z]+\d*[A-Za-z]?-/, '').trim(), 40);
export function hfItems(products) {
  const out = [], seen = {};
  (products || []).forEach((p) => {
    if (!p || !p.title) return;
    (p.variants || []).slice(0, 3).forEach((v) => {
      const now = cents(v && v.price), was = cents(v && v.compare_at_price);
      if (!(now > 0 && was > now)) return;
      const n = clip(String(p.title).trim() + (v.title && !/^default title$/i.test(v.title) ? ' ' + v.title : ''), 120);
      if (seen[n.toLowerCase()]) return;
      seen[n.toLowerCase()] = true;
      out.push({ s: 'Harris Farm', n, was: 0, now, off: 0, cat: hfCat(p.product_type), last: '', link: p.handle ? safeLink(HF + '/products/' + encodeURIComponent(p.handle)) : '', img: shopImg(p), src: 'hf' });
    });
  });
  return out.slice(0, 400);
}

/* ---------- Umall ---------- */
const onOrBefore = (s, dow) => addDays(s, -((new Date(s + 'T12:00:00Z').getUTCDay() - dow + 7) % 7));
/* The run of a Umall list that today falls in, or the last one if it has ended. */
export function umWindow(today, l) { const from = onOrBefore(today, l.from); return { from, to: addDays(from, l.days) }; }
/* Umall's product types and tags, to the shop categories the app sorts into aisles. First match wins, so frozen
   durian is Freezer, not fruit. */
const UM_CATS = [
  ['Freezer', /\b(frozen|ice ?cream)\b/],
  ['Fruit & Veg', /\b(vegetables?|veg|fruits?|leafy|greens|herbs?|mushrooms?|durians?|pears?|grapes?|melons?|mangoes|mango|citrus|kiwifruit)\b/],
  ['Meat & Seafood', /\b(meat|beef|pork|chicken|lamb|duck|seafood|fish|prawns?|shrimp|crab|squid)\b/],
  ['Snacks & Confectionery', /\b(snacks?|chips|crackers?|biscuits?|cookies?|chocolates?|candy|candies|confectionery|lollies|jerky)\b/],
  ['Drinks', /\b(drinks?|beverages?|tea|coffee|juices?|soda|beer|wine|sake|soju)\b/],
  ['Household', /\b(cleaning|household|kitchen|laundry|tissues?|bowls?|cookware|deodori[sz]ers?)\b/],
  ['Health & Beauty', /\b(beauty|skin ?care|health|personal care|toothpaste|floss|shampoo|cosmetics?)\b/]
];
export function umCat(p) {
  const hay = [p && p.product_type, ((p && p.tags) || []).join(' '), p && p.title].join(' ').toLowerCase().replace(/[-_/]+/g, ' ');
  for (const [cat, re] of UM_CATS) if (re.test(hay)) return cat;
  return 'Pantry';
}
export function umItems(products, to) {
  const out = [], seen = {};
  (products || []).forEach((p) => {
    if (!p || !p.title) return;
    (p.variants || []).slice(0, 3).forEach((v) => {
      const now = cents(v && v.price), was = cents(v && v.compare_at_price);
      if (!(now > 0 && was > now)) return;
      const n = clip(text(p.title) + (v.title && !/^default title$/i.test(v.title) ? ' ' + text(v.title) : ''), 120), k = n.toLowerCase();
      if (!n || seen[k]) return;
      seen[k] = true;
      out.push({ s: 'Umall', n, was, now, off: Math.round((1 - now / was) * 100), cat: umCat(p), last: '', link: p.handle ? safeLink(UM + '/products/' + encodeURIComponent(p.handle)) : '', img: shopImg(p), src: 'um', to });
    });
  });
  return out.slice(0, 300);
}
/* ---------- Meat Emporium ---------- */
/* Its product types, to the shop categories the app sorts into aisles: meat unless it says otherwise. */
export function meCat(p) {
  const t = String((p && p.product_type) || '').toLowerCase();
  if (/equipment|accessor|merch|charcoal|wood|class|gift/.test(t)) return 'Household';
  if (/sauce|rub|grocer|condiment|bread|dairy|chips|caviar|snack|drink/.test(t)) return 'Pantry';
  return 'Meat & Seafood';
}
/* Meat is sold by weight, so a "was" price is for the same pack as the price. Sold-out cuts are left out. */
export function meItems(products) {
  const out = [], seen = {};
  (products || []).forEach((p) => {
    if (!p || !p.title) return;
    (p.variants || []).slice(0, 3).forEach((v) => {
      const now = cents(v && v.price), was = cents(v && v.compare_at_price);
      if (!(now > 0 && was > now) || (v && v.available === false)) return;
      const n = clip(text(p.title) + (v.title && !/^default title$/i.test(v.title) ? ' ' + text(v.title) : ''), 120), k = n.toLowerCase();
      if (!n || seen[k]) return;
      seen[k] = true;
      out.push({ s: 'Meat Emporium', n, was, now, off: Math.round((1 - now / was) * 100), cat: meCat(p), last: '', link: p.handle ? safeLink(ME + '/products/' + encodeURIComponent(p.handle)) : '', img: shopImg(p), src: 'me' });
    });
  });
  return out.slice(0, 200);
}
/* ---------- JFC Online ---------- */
/* Japanese groceries, sorted into aisles the way Umall's are. Only what's in stock with a was-price above the price. */
export function jfItems(products) {
  const out = [], seen = {};
  (products || []).forEach((p) => {
    if (!p || !p.title) return;
    (p.variants || []).slice(0, 3).forEach((v) => {
      const now = cents(v && v.price), was = cents(v && v.compare_at_price);
      if (!(now > 0 && was > now) || (v && v.available === false)) return;
      const n = clip(text(p.title) + (v.title && !/^default title$/i.test(v.title) ? ' ' + text(v.title) : ''), 120), k = n.toLowerCase();
      if (!n || seen[k]) return;
      seen[k] = true;
      out.push({ s: 'JFC', n, was, now, off: Math.round((1 - now / was) * 100), cat: umCat(p), last: '', link: p.handle ? safeLink(JF + '/products/' + encodeURIComponent(p.handle)) : '', img: shopImg(p), src: 'jf' });
    });
  });
  return out.slice(0, 200);
}
/* A Shopify shop's public product list, up to three pages of 250. */
async function shopifyProducts(fetchText, url, wait) {
  const r = await fetchText(url);
  await pause(wait);
  if (!r || r.status !== 200) return { status: r ? r.status : 0, products: null };
  let data = null;
  try { data = JSON.parse(r.text); } catch (e) { data = null; }
  if (!data || !Array.isArray(data.products)) return { status: r.status, products: null };
  let products = data.products;
  for (let page = 2; page <= 3 && data && Array.isArray(data.products) && data.products.length === 250; page++) {
    const more = await fetchText(url + '&page=' + page);
    await pause(wait);
    try { data = more && more.status === 200 ? JSON.parse(more.text) : null; } catch (e) { data = null; }
    if (data && Array.isArray(data.products)) products = products.concat(data.products);
  }
  return { status: 200, products };
}

/* ---------- putting it together ---------- */
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
export async function build({ prev, now = new Date(), fetchText, wait = 400, log = () => {} }) {
  const P = prev && typeof prev === 'object' ? prev : {}, PS = P.sources || {}, today = sydneyDay(now), at = now.toISOString();
  const out = { v: 1, updated: at, today, sources: {}, specials: [], deals: [] };
  const live = (x) => x && x.to && x.to >= today;

  /* OzBargain feeds */
  const items = [];
  let feeds = 0;
  for (const u of FEEDS) {
    const r = await fetchText(u);
    if (r && r.status === 200 && /<rss\b|<channel\b/i.test(r.text)) { feeds++; items.push(...parseRss(r.text)); } else log('Feed not read: ' + u + ' (' + (r ? r.status : 'no answer') + ')');
    await pause(wait);
  }
  out.deals = feeds ? toDeals(items, today).slice(0, 80) : (Array.isArray(P.deals) ? P.deals.filter((d) => !d.to || d.to >= today) : []);
  out.sources.ozb = { ok: feeds > 0, feeds, n: out.deals.length, at: feeds ? at : (PS.ozb && PS.ozb.at) || null };

  /* The Card Network's gift cards: its deals, which also go in with the deals above, and which shops each card is
     taken at (read again once a week, and kept from last time if the wiki can't be read). */
  const tItems = [];
  for (const u of TCN_FEEDS) {
    const r = await fetchText(u);
    if (r && r.status === 200 && /<rss\b|<channel\b/i.test(r.text)) parseRss(r.text).forEach((it) => { if (/\/brand\//.test(u)) it.tcn = true; tItems.push(it); });
    else log('Feed not read: ' + u + ' (' + (r ? r.status : 'no answer') + ')');
    await pause(wait);
  }
  const PT = P.tcn && typeof P.tcn === 'object' ? P.tcn : {}, prevCards = Array.isArray(PT.cards) ? PT.cards : [];
  let cards = null, cardsAt = (PS.tcn && PS.tcn.cardsAt) || '';
  if (!prevCards.length || !cardsAt || PT.v !== TCN_V || now.getTime() - Date.parse(cardsAt) > 6 * 864e5) {
    for (const u of TCN_WIKI) {
      const r = await fetchText(u), got = r && r.status === 200 ? tcnCards(r.text) : null;
      await pause(wait);
      if (got) { cards = got; cardsAt = at; break; }
      log('TCN card list not read: ' + u + ' (' + (r ? r.status : 'no answer') + ')');
    }
  }
  if (!cards && prevCards.length) cards = { asAt: PT.asAt || '', cards: prevCards };
  const tDeals = tcnDeals(items.concat(tItems), today, (cards ? cards.cards : []).map((c) => c.n.replace(/^TCN\s+/i, '')));
  out.tcn = { v: TCN_V, asAt: cards ? cards.asAt : '', cards: cards ? cards.cards : [], deals: tDeals };
  const haveDeal = {};
  out.deals.forEach((d) => { haveDeal[d.id] = true; });
  tDeals.forEach((d) => { if (!haveDeal[d.id]) out.deals.push({ id: d.id, t: d.t, s: d.s, st: [], link: d.link, from: d.from, to: d.to, votes: d.votes, tcn: true }); });
  out.sources.tcn = { ok: !!(cards && cards.cards.length), cards: cards ? cards.cards.length : 0, deals: tDeals.length, asAt: out.tcn.asAt, cardsAt, at };

  /* The half-price report: read again only when there's a new one. Next week's list is often posted days early;
     it waits while this week's is still running, so the weekend shop sees what's on now. */
  const reports = items.filter(isReport).map((it) => ({ id: nodeId(it.link), pub: new Date(it.pub).getTime() || 0, title: it.title })).filter((x) => x.id).sort((a, b) => b.pub - a.pub);
  const pr = PS.report, prevItems = (Array.isArray(P.specials) ? P.specials : []).filter((x) => x.src === 'hp');
  const prOn = live(pr) && !!pr.from && pr.from <= today && prevItems.length > 0;
  let rep = null;
  if (reports.length && pr && pr.id === reports[0].id && live(pr) && prevItems.length) rep = { meta: pr, items: prevItems };
  else if (reports.length) {
    const r = await fetchText(OZB + '/node/' + reports[0].id);
    const parsed = r && r.status === 200 ? parseReport(r.text) : null;
    if (parsed && parsed.items.length && parsed.to >= today && parsed.from > today && prOn) {
      rep = { meta: pr, items: prevItems };
      log('Next week\'s half-price list is out (from ' + parsed.from + '). This week\'s stays until then.');
    } else if (parsed && parsed.items.length && parsed.to >= today) {
      rep = { meta: { ok: true, id: reports[0].id, link: OZB + '/node/' + reports[0].id, date: parsed.date, from: parsed.from, to: parsed.to, at }, items: parsed.items };
    } else log('Half-price report not read: node ' + reports[0].id + ' (' + (r ? r.status : 'no answer') + ')');
    await pause(wait);
  }
  if (!rep && live(pr) && prevItems.length) rep = { meta: Object.assign({}, pr, { stale: true }), items: prevItems };
  if (rep) {
    rep.meta.n = rep.items.length;
    rep.meta.coles = rep.items.filter((x) => x.s === 'Coles').length;
    rep.meta.woolies = rep.items.filter((x) => x.s === 'Woolworths').length;
    out.sources.report = rep.meta;
    out.specials.push(...rep.items);
  } else out.sources.report = { ok: false };

  /* Harris Farm: the list that worked last time first. */
  const ph = PS.harris || {}, lists = ph.handle ? [ph.handle].concat(HF_LISTS.filter((x) => x !== ph.handle)) : HF_LISTS;
  let hf = null;
  const tried = [];
  for (const handle of lists) {
    const r = await fetchText(HF + '/collections/' + handle + '/products.json?limit=250');
    await pause(wait);
    tried.push([handle, r ? r.status : 0]);
    if (!r || r.status !== 200) continue;
    let data = null;
    try { data = JSON.parse(r.text); } catch (e) { data = null; }
    if (!data || !Array.isArray(data.products) || !data.products.length) continue;
    let products = data.products;
    for (let page = 2; page <= 3 && data && Array.isArray(data.products) && data.products.length === 250; page++) {
      const more = await fetchText(HF + '/collections/' + handle + '/products.json?limit=250&page=' + page);
      await pause(wait);
      try { data = more && more.status === 200 ? JSON.parse(more.text) : null; } catch (e) { data = null; }
      if (data && Array.isArray(data.products)) products = products.concat(data.products);
    }
    const list = hfItems(products);
    if (list.length) { const wk = specialsWeek(today); hf = { meta: { ok: true, handle, from: wk.from, to: wk.to, at }, items: list }; break; }
  }
  const prevHf = (Array.isArray(P.specials) ? P.specials : []).filter((x) => x.src === 'hf');
  if (!hf) {
    log('Harris Farm specials not read');
    if (live(ph) && prevHf.length) hf = { meta: Object.assign({}, ph, { stale: true }), items: prevHf };
  }
  if (hf) { hf.meta.n = hf.items.length; out.sources.harris = hf.meta; out.specials.push(...hf.items); } else out.sources.harris = { ok: false, tried };

  /* Umall: whichever of its lists is running today. Each special carries its own end day. */
  const um = [], umTried = [], seenUm = {};
  let umOk = false, umFrom = '', umTo = '', umList = '';
  for (const l of UM_LISTS) {
    const w = umWindow(today, l);
    if (w.to < today) continue;
    const got = await shopifyProducts(fetchText, UM + '/collections/' + l.handle + '/products.json?limit=250', wait);
    umTried.push([l.handle, got.status]);
    if (!got.products) continue;
    umOk = true;
    umItems(got.products, w.to).forEach((x) => { const k = x.n.toLowerCase(); if (!seenUm[k]) { seenUm[k] = true; um.push(x); } });
    if (!umFrom || w.from < umFrom) umFrom = w.from;
    if (w.to > umTo) umTo = w.to;
    umList = umList ? umList + ', ' + l.handle : l.handle;
  }
  const prevUm = (Array.isArray(P.specials) ? P.specials : []).filter((x) => x.src === 'um' && x.to && x.to >= today);
  if (umOk) { out.sources.umall = { ok: true, lists: umList, from: umFrom, to: umTo, at, n: um.length }; out.specials.push(...um); }
  else if (prevUm.length) {
    log('Umall specials not read, keeping what still runs from last time');
    out.sources.umall = Object.assign({}, PS.umall || {}, { ok: true, stale: true, n: prevUm.length });
    out.specials.push(...prevUm);
  } else { log('Umall specials not read'); out.sources.umall = { ok: false, tried: umTried }; }

  /* Meat Emporium: what's marked down now. Its sales have no end day, so they run to the end of the specials week and
     are looked at again on every run. */
  const pm = PS.meat || {}, prevMe = (Array.isArray(P.specials) ? P.specials : []).filter((x) => x.src === 'me');
  const meGot = await shopifyProducts(fetchText, ME + '/products.json?limit=250', wait);
  if (meGot.products) {
    const list = meItems(meGot.products), wk = specialsWeek(today);
    out.sources.meat = { ok: true, from: wk.from, to: wk.to, at, n: list.length };
    out.specials.push(...list);
  } else if (live(pm) && prevMe.length) {
    log('Meat Emporium specials not read, keeping what ran last time');
    out.sources.meat = Object.assign({}, pm, { ok: true, stale: true, n: prevMe.length });
    out.specials.push(...prevMe);
  } else { log('Meat Emporium specials not read'); out.sources.meat = { ok: false, tried: meGot.status }; }

  /* JFC Online: the same as Meat Emporium. Its markdowns have no end day, so they run to the end of the specials week. */
  const pj = PS.jfc || {}, prevJf = (Array.isArray(P.specials) ? P.specials : []).filter((x) => x.src === 'jf');
  /* A shop that asks for a sign-in (401) or turns the job away (403) is left alone for a week, as the job never signs
     in. Then it asks once more, in case the shop has opened up. */
  const shut = (pj.tried === 401 || pj.tried === 403) && pj.at && Date.parse(at) - Date.parse(pj.at) < 7 * 864e5;
  const jfGot = shut ? { status: pj.tried, products: null } : await shopifyProducts(fetchText, JF + '/products.json?limit=250', wait);
  if (jfGot.products) {
    const list = jfItems(jfGot.products), wk = specialsWeek(today);
    out.sources.jfc = { ok: true, from: wk.from, to: wk.to, at, n: list.length, of: jfGot.products.length };
    out.specials.push(...list);
  } else if (live(pj) && prevJf.length) {
    log('JFC Online specials not read, keeping what ran last time');
    out.sources.jfc = Object.assign({}, pj, { ok: true, stale: true, n: prevJf.length });
    out.specials.push(...prevJf);
  } else if (shut) {
    out.sources.jfc = { ok: false, tried: pj.tried, at: pj.at };
  } else {
    log(jfGot.status === 401 || jfGot.status === 403 ? 'JFC Online asks for a sign-in (' + jfGot.status + '), so it is left alone for a week' : 'JFC Online specials not read');
    out.sources.jfc = { ok: false, tried: jfGot.status, at };
  }
  return out;
}

/* What a run found, leaving out times and vote counts, so a run with nothing new can skip publishing. */
export function fingerprint(out) {
  const o = out && typeof out === 'object' ? out : {}, s = o.sources || {};
  return JSON.stringify({
    report: s.report && s.report.ok ? [s.report.id, s.report.to] : null,
    harris: s.harris && s.harris.ok ? [s.harris.from, s.harris.to] : null,
    umall: s.umall && s.umall.ok ? [s.umall.from, s.umall.to] : null,
    meat: s.meat && s.meat.ok ? [s.meat.from, s.meat.to] : null,
    /* A sign-in refusal counts too, so the day it started is published and the next runs leave the shop alone. */
    jfc: s.jfc && s.jfc.ok ? [s.jfc.from, s.jfc.to] : s.jfc && (s.jfc.tried === 401 || s.jfc.tried === 403) ? ['shut', s.jfc.at || ''] : null,
    tcn: o.tcn && Array.isArray(o.tcn.cards) ? [o.tcn.asAt, o.tcn.cards.map((c) => c.n + ':' + (c.shops || []).length).join(',')] : null,
    specials: (Array.isArray(o.specials) ? o.specials : []).map((x) => [x.s, x.n, x.now, x.was, x.img ? 1 : 0]),
    deals: (Array.isArray(o.deals) ? o.deals : []).map((d) => d.id + '|' + d.to).sort()
  });
}

async function realFetch(url) {
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: /products\.json/.test(url) ? 'application/json' : /\/feed$/.test(url) ? 'application/rss+xml, application/xml;q=0.9, */*;q=0.5' : 'text/html, */*;q=0.5' },
      redirect: 'follow', signal: AbortSignal.timeout(20000)
    });
    return { status: r.status, text: await r.text() };
  } catch (e) {
    return { status: 0, text: String(e && e.message) };
  }
}

async function main() {
  const [prevPath = 'prev.json', outPath = 'out/deals.json'] = process.argv.slice(2);
  let prev = {};
  try { prev = JSON.parse(await readFile(prevPath, 'utf8')); } catch (e) { prev = {}; }
  const out = await build({ prev, fetchText: realFetch, log: (m) => console.log('::warning::' + m) });
  const changed = fingerprint(out) !== fingerprint(prev);
  if (!changed && prev.updated) out.updated = prev.updated;
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, JSON.stringify(out));
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'changed=' + changed + '\n');
  const s = out.sources;
  console.log((changed ? 'New deals. ' : 'Nothing new, so nothing published. ') + 'OzBargain deals: ' + out.deals.length + ' | half-price list: ' + (s.report.n || 0) + (s.report.stale ? ' (kept from last run)' : '') +
    ' | Harris Farm: ' + (s.harris.n || 0) + (s.harris.handle ? ' from /collections/' + s.harris.handle : '') + (s.harris.stale ? ' (kept from last run)' : '') +
    ' | Umall: ' + (s.umall.n || 0) + (s.umall.lists ? ' from ' + s.umall.lists : '') + (s.umall.stale ? ' (kept from last run)' : '') +
    ' | Meat Emporium: ' + (s.meat.n || 0) + (s.meat.stale ? ' (kept from last run)' : '') +
    ' | JFC Online: ' + (s.jfc && s.jfc.ok ? (s.jfc.n || 0) + (s.jfc.of ? ' of ' + s.jfc.of + ' products' : '') + (s.jfc.stale ? ' (kept from last run)' : '') : s.jfc && (s.jfc.tried === 401 || s.jfc.tried === 403) ? 'asks for a sign-in, tried again a week after ' + String(s.jfc.at).slice(0, 10) : 'not read') +
    ' | TCN: ' + (s.tcn ? s.tcn.cards + ' cards' + (s.tcn.asAt ? ' (as at ' + s.tcn.asAt + ')' : '') + ', ' + s.tcn.deals + ' deals' : 'not read'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
