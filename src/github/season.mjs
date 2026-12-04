/* The season's icons. In December the app's icons are dressed for Christmas; the rest of the year they're the usual
   ones. Both sets are always on the site, so turning the season is only a matter of which names the page, the manifest
   and the service worker give. Runs every day from .github/workflows/season.yml and changes files only on the days
   the season turns (1 December and 1 January, Sydney time).

   The service worker's cache name ends -x in December and -n otherwise, so each phone fetches the season's icons the
   next time it opens the app. Its list of files to keep is left alone: it already holds both sets. */
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const ICONS = '(apple-touch-icon|icon-32|icon-192|icon-512|icon-maskable-512)';
/* In the page and the manifest: the href or src that names an icon. */
const PAGE = new RegExp('(href="|"src": ")' + ICONS + '(?:-xmas)?\\.png"', 'g');
/* In the service worker: the pop-ups' icon (single quotes; the file list uses double quotes and is left alone). */
const SW_ICON = new RegExp("'" + ICONS + "(?:-xmas)?\\.png'", 'g');
const SW_VERSION = /const VERSION = 'household-([a-z0-9]+)-[xn]';/;

export function sydneyMonth(now) {
  return Number(new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', month: 'numeric' }).format(now));
}
export const seasonFor = (now) => (sydneyMonth(now) === 12 ? 'xmas' : 'usual');

export function turn(kind, text, season) {
  const sfx = season === 'xmas' ? '-xmas' : '';
  if (kind === 'sw') {
    return text.replace(SW_ICON, (m, name) => "'" + name + sfx + ".png'")
      .replace(SW_VERSION, (m, v) => "const VERSION = 'household-" + v + (sfx ? '-x' : '-n') + "';");
  }
  return text.replace(PAGE, (m, pre, name) => pre + name + sfx + '.png"');
}

/* Which season the site's files are in now, from the page's apple-touch-icon. */
export const seasonOf = (page) => (/href="apple-touch-icon-xmas\.png"/.test(page) ? 'xmas' : 'usual');

async function main() {
  const [dir = '.', forced] = process.argv.slice(2);
  const season = forced === 'xmas' || forced === 'usual' ? forced : seasonFor(new Date());
  const files = [['page', dir + '/index.html'], ['page', dir + '/manifest.json'], ['sw', dir + '/service-worker.js']];
  let changed = false;
  for (const [kind, path] of files) {
    const text = await readFile(path, 'utf8'), next = turn(kind, text, season);
    if (next !== text) { await writeFile(path, next); changed = true; }
  }
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'changed=' + changed + '\nseason=' + season + '\n');
  console.log(changed ? 'Turned the icons to ' + (season === 'xmas' ? "December's" : 'the usual ones') + '.' : 'Icons already right for ' + season + '.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
