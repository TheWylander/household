"""Christmas on every page: through December every screen, from signing in to the dialogs, wears the Christmas look
(lights under the heading, or in the green total, a faint snowfall, lights along the top of dialogs, festive toasts),
and from 1 January all of it is gone. Screenshots of each screen go to shots/xmas-<screen>.png."""
import json
import pathlib
import subprocess
import sys
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'shots'
SHOTS.mkdir(exist_ok=True)
PORT = 8810 + int(__import__('os').environ.get('HH_PORT_SHIFT', '0'))
BASE = f'http://127.0.0.1:{PORT}/pwa/site/index.html'
TEST_CONFIG = "window.HH_FIREBASE = { apiKey: 'test-key', authDomain: 'test-project.firebaseapp.com', projectId: 'test-project', appId: '1:1:web:1' };"
FONT_CSS = (
    "@font-face{font-family:'Figtree';font-style:normal;font-weight:300 900;src:url(http://127.0.0.1:%d/test/fonts/figtree.woff2) format('woff2')}"
    "@font-face{font-family:'Bricolage Grotesque';font-style:normal;font-weight:200 800;src:url(http://127.0.0.1:%d/test/fonts/bricolage.woff2) format('woff2')}" % (PORT, PORT)
)
PICKS_URL, EVENTS_URL = 'https://picks.test/picks.json', 'https://events.test/events.json'
NOW = datetime.now(ZoneInfo('Australia/Sydney'))
TODAY = NOW.date()
DECEMBER = TODAY.month == 12
M = TODAY.strftime('%Y-%m')
PICKS = {'v': 1, 'updated': TODAY.isoformat(), 'next': (TODAY + timedelta(days=16)).isoformat(), 'months': [
    {'month': M, 'lede': 'Festive picks for the two of us.', 'plans': [], 'notes': [], 'items': [
        {'id': 'carols', 'title': 'Carols in the park', 'kind': 'carols', 'date': (TODAY + timedelta(days=2)).isoformat(), 'start': '17:00', 'end': '21:00',
         'where': 'The Park', 'cost': 'Free', 'free': True, 'near': True, 'top': True, 'url': 'https://example.org/carols'}]}]}
failures, problems = [], []


def check(cond, msg):
    print(('ok   ' if cond else 'FAIL ') + msg)
    if not cond:
        failures.append(msg)


def act(page, a, arg=None, wait=200):
    page.locator(f'[data-act="{a}"]' + (f'[data-arg="{arg}"]' if arg is not None else '')).first.click()
    page.wait_for_timeout(wait)


def watch(page, name):
    page.on('pageerror', lambda e: problems.append(f'{name}: pageerror {e}'))
    page.on('console', lambda m: problems.append(f'{name}: console {m.type}: {m.text}') if m.type == 'error' and 'net::ERR' not in m.text and 'Failed to load resource' not in m.text else None)
    return page


def run(page, a, arg=None):
    """Does what one of the app's buttons does, even one not on the current screen."""
    page.evaluate("([a, v]) => { const b = document.createElement('button'); b.setAttribute('data-act', a); if (v !== null) b.setAttribute('data-arg', v); document.getElementById('app').appendChild(b); b.click(); }", [a, arg])


def go(page, view):
    run(page, 'go', view)


def xmas_on(page):
    return page.evaluate("document.documentElement.classList.contains('xmas')")


def dressed(page):
    """How this screen wears Christmas: lights under its heading, or lights in its green card."""
    return page.evaluate("""() => ({
      garland: document.querySelectorAll('#app .garland .lights .b').length,
      hero: document.querySelectorAll('#app .hero.xmas .lights .b, #app .stage.xmas .lights .b, #app .out-strip.xmas .lights .b').length,
      dialog: document.querySelectorAll('#app .dialog .dlg-garland .lights .b').length,
      wide: document.documentElement.scrollWidth > window.innerWidth })""")


CONTRAST = """() => {
  const rgb = (c) => (c.match(/[\\d.]+/g) || []).map(Number);
  const lum = (c) => { const [r, g, b] = rgb(c).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const a = rgb(getComputedStyle(e).backgroundColor); if (a.length && (a.length < 4 || a[3] > 0.5)) return getComputedStyle(e).backgroundColor; }
    return getComputedStyle(document.documentElement).backgroundColor; };
  const out = [];
  document.querySelectorAll('body *').forEach((el) => {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || el.closest('.sr, svg, [aria-hidden="true"]')) return;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (!r.width || !r.height || s.visibility === 'hidden' || r.bottom < 0 || r.top > innerHeight * 3) return;
    let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); if (o < 0.5) return;
    const bg = bgOf(el), onPage = bg === 'rgb(92, 19, 34)', a = lum(s.color), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700);
    if (ratio < (onPage ? 7 : big ? 3 : 4.5)) out.push(el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0] + ' "' + el.textContent.trim().slice(0, 24) + '" ' + ratio.toFixed(2));
  });
  return out;
}"""


MARKS = """() => {
  const rgb = (c) => (String(c).match(/[\\d.]+/g) || []).map(Number);
  const lum = (c) => { const [r, g, b] = rgb(c).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (x, y) => { const a = lum(x), b = lum(y); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  const solid = (c) => { const a = rgb(c); return a.length >= 3 && (a.length < 4 || a[3] > 0.5); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (solid(c)) return c; } return getComputedStyle(document.documentElement).backgroundColor; };
  const shown = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const bd = (s) => (parseFloat(s.borderTopWidth) > 0 ? [s.borderTopColor] : []);
  const ring = (s) => { const m = String(s.boxShadow).match(/rgba?\\([^)]*\\)/g); return m ? m.filter(solid) : []; };
  const out = [], seen = {};
  const need = (name, fgs, bg, min) => { const best = Math.max.apply(null, fgs.filter(solid).map((f) => ratio(f, bg)).concat([0]));
    if (best < (min || 3) && !seen[name]) { seen[name] = 1; out.push(name + ' ' + best.toFixed(2)); } };
  const q = (sel, fn) => document.querySelectorAll('#app ' + sel).forEach((el) => { if (shown(el)) fn(el, getComputedStyle(el)); });
  q('.pace .pc-line', (el, s) => need('pace line', [s.stroke], bgOf(el.closest('.card'))));
  q('.pace .pc-budget', (el, s) => need('pace budget line', [s.stroke], bgOf(el.closest('.card'))));
  q('.pace .pc-dot:not(#pcHairDot)', (el, s) => need('pace dot', [s.fill], bgOf(el.closest('.card'))));
  q('.pace .pc-t', (el, s) => need('pace axis label', [s.fill], bgOf(el.closest('.card')), 4.5));
  q('.col-fill', (el, s) => { if (el.getBoundingClientRect().height > 2) need((el.closest('.col.on') ? 'picked column' : 'column'), [s.backgroundColor], bgOf(el.closest('.card'))); });
  q('.cols-ref', (el, s) => need('reference line', [s.borderTopColor], bgOf(el.closest('.card'))));
  q('.col-tip', (el, s) => need('column value tag', [s.color], s.backgroundColor, 4.5));
  q('.cols-key span[class^="cols-key-"]', (el, s) => need('chart key ' + el.className, [s.borderTopColor], bgOf(el.closest('.card'))));
  q('.wk-bar', (el, s) => { if (el.getBoundingClientRect().height > 2) need('day of the week bar', [s.backgroundColor], bgOf(el.closest('.card'))); });
  q('.meter > span', (el, s) => { if (el.getBoundingClientRect().width > 3) need('budget bar: spent against what is left', [s.backgroundColor], bgOf(el.parentElement)); });
  q('.seg button[aria-pressed="true"]', (el, s) => need('picked segment "' + el.textContent.trim().slice(0, 14) + '"', [s.backgroundColor].concat(ring(s)), bgOf(el.parentElement)));
  q('.chip[aria-pressed="true"]', (el, s) => need('picked chip "' + el.textContent.trim().slice(0, 14) + '"', [s.backgroundColor].concat(bd(s)), bgOf(el.parentElement)));
  q('.nav-i.on', (el) => need('this tab, in the tab bar', [getComputedStyle(el, '::before').backgroundColor], bgOf(el.parentElement)));
  q('.cal-day.today', (el, s) => need('today in the calendar', bd(s).concat([s.backgroundColor]), bgOf(el.parentElement)));
  q('.cal-day.sel', (el, s) => need('the picked day', [s.backgroundColor].concat(bd(s)), bgOf(el.parentElement)));
  q('.dot', (el, s) => need('a calendar dot (' + el.className + ')', [s.backgroundColor].concat(bd(s), ring(s)), bgOf(el.parentElement)));
  return out;
}"""


def marks(page, name):
    low = page.evaluate(MARKS)
    check(not low, f'{name}: chart lines, bars, dots and picked states stand out at 3:1 or more: ' + '; '.join(low[:8]))


def screen(page, name, want='garland'):
    page.wait_for_timeout(250)
    marks(page, name)
    small = page.evaluate("[...document.querySelectorAll('#app .link.sm, #app .back-link')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height < 43.5; }).map((e) => e.textContent.trim().slice(0, 20))")
    check(not small, f'{name}: small links and Back are 44px tall to tap: ' + '; '.join(small))
    low = page.evaluate(CONTRAST)
    check(not low, f'{name}: every word reads on the maroon page and in the cards: ' + '; '.join(low[:6]))
    d = dressed(page)
    ok = xmas_on(page) and not d['wide'] and (d['garland'] == 12 and d['hero'] == 12 if want == 'both' else d['garland'] == 12 and d['hero'] == 0 if want == 'garland' else d['hero'] == 12 and d['garland'] == 0)
    check(ok, f'{name}: Christmas look ({want}) ' + json.dumps(d))
    page.screenshot(path=str(SHOTS / f'xmas-{name}.png'))


def plain(page, name):
    page.wait_for_timeout(250)
    d = dressed(page)
    check(not xmas_on(page) and d['garland'] == 0 and d['hero'] == 0 and d['dialog'] == 0, f'{name}: back to normal in January ' + json.dumps(d))


server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    if not DECEMBER:
        print('ok   not December: the December half runs only in December')
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = browser.new_context(reduced_motion='reduce', viewport={'width': 402, 'height': 874}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                  locale='en-AU', timezone_id='Australia/Sydney', service_workers='block')
        ctx.add_init_script(path=str(ROOT / 'test' / 'firebase-mock.js'))
        ctx.add_init_script("window.HH_PICKS_URL = '%s'; window.HH_EVENTS_URL = '%s'; window.HH_CUTOUT = () => null;" % (PICKS_URL, EVENTS_URL))
        ctx.route('**/firebase-config.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body=TEST_CONFIG))
        ctx.route('**/firebase-*-compat.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body='/* test double */'))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=FONT_CSS))
        ctx.route('https://fonts.gstatic.com/**', lambda r: r.abort())
        ctx.route('https://raw.githubusercontent.com/**', lambda r: r.abort())
        ctx.route('https://api.github.com/**', lambda r: r.abort())
        ctx.route(PICKS_URL, lambda r: r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(PICKS)))
        ctx.route(EVENTS_URL, lambda r: r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'articles': []})))

        a = watch(ctx.new_page(), 'robin')
        a.goto(BASE); a.wait_for_timeout(400)
        a.evaluate("() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('hh.xmas', '1'); localStorage.setItem('__fbrules', JSON.stringify(['robin@example.com', 'jules@example.com'])); }")
        a.reload(); a.wait_for_timeout(700)
        if DECEMBER:
            screen(a, 'signin')
        if a.locator('[data-act="aumode"][data-arg="create"]').count():
            act(a, 'aumode', 'create')
        a.fill('#auemail', 'robin@example.com'); a.fill('#aupw', 'correct horse 1')
        act(a, 'aucreate', wait=400)
        if DECEMBER:
            screen(a, 'verify')
        a.evaluate("(e) => window.__fbVerify(e)", 'robin@example.com'); act(a, 'auverified'); a.wait_for_load_state('load'); a.wait_for_timeout(700)
        if DECEMBER:
            screen(a, 'setup-names')
        a.fill('#sna', 'Robin'); a.fill('#snb', 'Jules'); a.locator('[data-act="sme"][data-arg="a"]').click(); act(a, 'snext')
        if DECEMBER:
            screen(a, 'setup-money')
        if a.locator('#sbudget').count():
            a.fill('#sbudget', '2000')
        act(a, 'snext')
        if DECEMBER:
            screen(a, 'setup-card')
        act(a, 'sfinish', wait=600)
        if DECEMBER:
            # two spends today, so Insights has a pace line, a month column and a day of the week to draw
            for amount in ['84.20', '127']:
                act(a, 'add')
                for k in amount:
                    act(a, 'key', k, wait=60)
                act(a, 'saveadd', wait=350)

        if DECEMBER:
            screen(a, 'home', 'hero')
            look = a.evaluate("""() => ({ page: getComputedStyle(document.documentElement).backgroundColor,
              snow: (() => { const f = document.querySelector('.snowfall'), app = document.getElementById('app');
                return !!f && getComputedStyle(f, '::before').backgroundImage.includes('radial-gradient') && getComputedStyle(f).position === 'fixed' && Number(getComputedStyle(f).zIndex) === 0
                  && getComputedStyle(app).position === 'relative' && Number(getComputedStyle(app).zIndex) === 1 && f.compareDocumentPosition(app) & Node.DOCUMENT_POSITION_FOLLOWING; })(),
              cardsClear: [...document.querySelectorAll('#app .hero .snow, #app .stage .snow, #app .out-strip .snow')].every((e) => getComputedStyle(e).display === 'none' || getComputedStyle(e).animationName === 'none'),
              fall: getComputedStyle(document.body, '::before').animationName, glow: document.querySelectorAll('#app .lights .h[filter]').length > 0 && !!document.getElementById('hhGlow'),
              theme: document.querySelector('meta[name=theme-color]').content, bar: (() => { const r = document.querySelector('.nav').getBoundingClientRect(); return [Math.round(r.left), Math.round(innerWidth - r.right), Math.round(innerHeight - r.bottom)]; })() })""")
            check(look['page'] == 'rgb(92, 19, 34)' and look['theme'].upper() == '#5C1322', 'a maroon page, and a maroon status bar: ' + json.dumps(look))
            check(look['snow'] and look['cardsClear'] and look['glow'], 'snow on its own layer behind the app, none falling on the cards (Home\'s card has still stars), and lights that glow: ' + json.dumps(look))
            check(look['bar'] == [0, 0, 0], 'the tab bar runs edge to edge along the bottom: ' + str(look['bar']))
            # every page in the app
            for view, want in [('cal', 'garland'), ('deals', 'garland'), ('tcn', 'garland'), ('out', 'hero'), ('insights', 'hero'), ('settings', 'garland'),
                               ('custom', 'garland'), ('profile', 'garland'), ('help', 'garland'), ('newsedit', 'garland'), ('upload', 'garland'), ('tab', 'garland')]:
                go(a, view); a.wait_for_timeout(450)
                screen(a, view, want)
            # Insights by year, and the Calendar with another day picked so today shows its ring and its dots
            go(a, 'insights'); a.wait_for_timeout(300); run(a, 'insmode', 'year'); a.wait_for_timeout(450)
            screen(a, 'insights-year', 'hero')
            run(a, 'insmode', 'month'); a.wait_for_timeout(200)
            go(a, 'cal'); a.wait_for_timeout(300); run(a, 'selday', TODAY.replace(day=1).isoformat()); a.wait_for_timeout(300)
            screen(a, 'cal-day1')
            go(a, 'search'); a.wait_for_timeout(300); a.fill('#searchQ', '1'); a.wait_for_timeout(250)
            screen(a, 'search')
            go(a, 'home'); a.wait_for_timeout(300)
            run(a, 'add'); a.wait_for_timeout(400)
            screen(a, 'add')
            act(a, 'closeadd', wait=300)
            # a dialog, and a toast
            # the snowy copy of a heading isn't read out a second time
            go(a, 'insights'); a.wait_for_timeout(300)
            check(a.get_by_role('heading', name='Pace', exact=True).count() == 1 and a.get_by_role('heading', name='PacePace').count() == 0,
                  'a snowy heading is read out once ("Pace", not "PacePace")')
            check(a.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--cobalt-soft').trim().toUpperCase()") == '#22406F',
                  'the soft blue behind tags like Near home is dark in December, so its cream words read')
            go(a, 'home'); a.wait_for_timeout(300)
            act(a, 'billsopen', wait=300)
            d = dressed(a)
            check(d['dialog'] == 12, 'a dialog has lights along its top: ' + json.dumps(d))
            check(a.evaluate("document.querySelector('main.main').inert && document.querySelector('[data-live=nav]').inert"),
                  'with a sheet open, the page and tab bar behind it are out of reach (Tab stays in the sheet)')
            a.screenshot(path=str(SHOTS / 'xmas-dialog.png'))
            a.fill('#billName', 'Strata'); a.fill('#billAmt', '650') if a.locator('#billAmt').count() else None
            act(a, 'billadd', wait=150)
            bg = a.evaluate("getComputedStyle(document.querySelector('.toast')).backgroundColor")
            check(bg == 'rgb(30, 90, 61)', 'toasts are pine green: ' + bg)
            run(a, 'dlgclose'); a.wait_for_timeout(200)
            check(not a.evaluate("document.querySelector('main.main').inert"), 'and back in reach once it closes')
            # starting a day tab: its total is green with lights, like Home's
            go(a, 'tab'); a.wait_for_timeout(300)
            if a.locator('[data-act="tabstart"]').count():
                act(a, 'tabstart', wait=400)
                screen(a, 'tab-open', 'hero')

            # Jules's first open: the welcome
            b = watch(ctx.new_page(), 'jules')
            b.goto(BASE); b.wait_for_timeout(600)
            if b.locator('[data-act="aumode"][data-arg="create"]').count():
                act(b, 'aumode', 'create')
            b.fill('#auemail', 'jules@example.com'); b.fill('#aupw', 'correct horse 1'); act(b, 'aucreate', wait=300)
            b.evaluate("(e) => window.__fbVerify(e)", 'jules@example.com'); act(b, 'auverified'); b.wait_for_load_state('load'); b.wait_for_timeout(900)
            if b.locator('.welcome').count():
                screen(b, 'welcome')
            elif b.locator('.setup').count():
                screen(b, 'who')
            b.close()

        # ---------- January: all of it gone ----------
        ctx.clock.set_fixed_time(datetime(TODAY.year + (1 if TODAY.month == 12 else 0), 1, 2, 10, 0, tzinfo=ZoneInfo('Australia/Sydney')))
        a.reload(); a.wait_for_timeout(900)
        plain(a, 'home')
        check(a.evaluate("getComputedStyle(document.documentElement).backgroundColor") != 'rgb(92, 19, 34)' and a.evaluate("getComputedStyle(document.querySelector('.snowfall')).display") == 'none', 'no maroon or snow in January')
        for view in ['cal', 'deals', 'insights', 'settings', 'help', 'out']:
            go(a, view); a.wait_for_timeout(350)
            plain(a, view)
        go(a, 'home'); a.wait_for_timeout(300)
        act(a, 'billsopen', wait=300)
        plain(a, 'dialog')
        run(a, 'dlgclose'); a.wait_for_timeout(200)
        bg = a.evaluate("getComputedStyle(document.querySelector('.toast')).backgroundColor")
        check(bg != 'rgb(30, 90, 61)', 'and toasts are back to their usual colour: ' + bg)
        a.screenshot(path=str(SHOTS / 'xmas-january-home.png'))
        browser.close()
finally:
    server.terminate()

for x in problems:
    print('PROBLEM', x)
print(f'\n{len(failures)} failed' if failures or problems else '\nall passed')
sys.exit(1 if failures or problems else 0)
