/* The season job: which month it is in Sydney, and turning the built site's icons between December's and the usual
   ones and back, without touching the service worker's file list. Run after build.py. */
import assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { sydneyMonth, seasonFor, turn, seasonOf } from '../src/github/season.mjs';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..', 'pwa', 'site');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok   ' + name); };

t('Sydney time decides the month', () => {
  assert.strictEqual(sydneyMonth(new Date('2026-11-30T13:30:00Z')), 12, 'half past midnight on 1 December in Sydney');
  assert.strictEqual(seasonFor(new Date('2026-11-30T12:30:00Z')), 'usual', 'still 30 November there');
  assert.strictEqual(seasonFor(new Date('2026-12-31T12:59:00Z')), 'xmas', "New Year's Eve, a minute before midnight");
  assert.strictEqual(seasonFor(new Date('2026-12-31T13:05:00Z')), 'usual', 'just after midnight on 1 January');
});

const page = readFileSync(join(SITE, 'index.html'), 'utf8'), manifest = readFileSync(join(SITE, 'manifest.json'), 'utf8'), sw = readFileSync(join(SITE, 'service-worker.js'), 'utf8');
const files = (s) => JSON.parse(/const FILES = (\[.*?\]);/.exec(s)[1]);
const named = (s) => [...s.matchAll(/(?:href="|"src": "|')((?:apple-touch-icon|icon-32|icon-192|icon-512|icon-maskable-512)(?:-xmas)?\.png)/g)].map((m) => m[1]);

t('the site holds both sets of icons', () => {
  for (const f of ['apple-touch-icon', 'icon-32', 'icon-192', 'icon-512', 'icon-maskable-512']) {
    assert.ok(existsSync(join(SITE, f + '.png')) && existsSync(join(SITE, f + '-xmas.png')), f);
    assert.ok(files(sw).includes(f + '.png') && files(sw).includes(f + '-xmas.png'), 'the service worker keeps both: ' + f);
  }
});

const was = seasonOf(page), other = was === 'xmas' ? 'usual' : 'xmas';
t('turning the season renames every icon the page, manifest and pop-ups use, and the cache', () => {
  const p = turn('page', page, other), m = turn('page', manifest, other), w = turn('sw', sw, other);
  assert.strictEqual(seasonOf(p), other);
  const want = other === 'xmas' ? /-xmas\.png$/ : /^(?!.*-xmas).*\.png$/;
  for (const x of [...named(p), ...named(m), ...named(w.replace(/const FILES = .*?;/, ''))]) {
    assert.ok(want.test(x), 'turned: ' + x);
    assert.ok(existsSync(join(SITE, x)), 'and the file is there: ' + x);
  }
  assert.ok(named(p).length === 2 && named(m).length === 4 && named(w.replace(/const FILES = .*?;/, '')).length === 2, 'two links, four manifest icons (one for the My cards shortcut), the pop-up icon and badge');
  assert.deepStrictEqual(files(w), files(sw), "the service worker's file list is left alone");
  assert.notStrictEqual(/VERSION = '([^']+)'/.exec(w)[1], /VERSION = '([^']+)'/.exec(sw)[1], 'the cache gets a new name');
  assert.strictEqual(p.replace(/(apple-touch-icon|icon-32)(-xmas)?\.png/g, ''), page.replace(/(apple-touch-icon|icon-32)(-xmas)?\.png/g, ''), 'nothing else in the page changes');
  assert.strictEqual(turn('page', p, was), page, 'and turning back gives the page as built');
  assert.strictEqual(turn('sw', w, was), sw, 'and the service worker as built');
  assert.strictEqual(turn('page', page, was), page, 'turning to the season it is in changes nothing');
});

console.log(n + ' groups passed');
