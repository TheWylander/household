"""Search: every spend found by what you remember of it (name, lines, category, bank words, who paid, month or amount), all
words matching, chips to narrow it, a count and shared total, grouped by month, the match marked, a way to the day,
and it holds up at 320 wide, in December colours and with lots of results. Screenshots go to shots/search-*.png."""
import json
import math
import pathlib
import subprocess
import sys
import time
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'shots'
SHOTS.mkdir(exist_ok=True)
PORT = 8834 + int(__import__('os').environ.get('HH_PORT_SHIFT', '0'))
BASE = f'http://127.0.0.1:{PORT}/pwa/site/index.html'
TEST_CONFIG = "window.HH_FIREBASE = { apiKey: 'test-key', authDomain: 'test-project.firebaseapp.com', projectId: 'test-project', appId: '1:1:web:1' };"
FONT_CSS = (
    "@font-face{font-family:'Figtree';font-style:normal;font-weight:300 900;src:url(http://127.0.0.1:%d/test/fonts/figtree.woff2) format('woff2')}"
    "@font-face{font-family:'Bricolage Grotesque';font-style:normal;font-weight:200 800;src:url(http://127.0.0.1:%d/test/fonts/bricolage.woff2) format('woff2')}" % (PORT, PORT)
)
SYD = ZoneInfo('Australia/Sydney')
TODAY = datetime.now(SYD).date()
failures, problems = [], []


def check(cond, msg):
    print(('ok   ' if cond else 'FAIL ') + msg)
    if not cond:
        failures.append(msg)


def act(page, a, arg=None, wait=200):
    page.locator(f'[data-act="{a}"]' + (f'[data-arg="{arg}"]' if arg is not None else '')).first.click()
    page.wait_for_timeout(wait)


def run(page, a, arg=None, wait=250):
    """Does what one of the app's buttons does, even one not on the current screen."""
    page.evaluate("([a, v]) => { const b = document.createElement('button'); b.setAttribute('data-act', a); if (v !== null) b.setAttribute('data-arg', v); document.getElementById('app').appendChild(b); b.click(); }", [a, arg])
    page.wait_for_timeout(wait)


def watch(page, name):
    page.on('pageerror', lambda e: problems.append(f'{name}: pageerror {e}'))
    page.on('console', lambda m: problems.append(f'{name}: console {m.type}: {m.text}') if m.type == 'error' and 'net::ERR' not in m.text and 'Failed to load resource' not in m.text else None)
    return page


def no_news(page):
    for _ in range(3):
        if page.locator('.dialog [data-act="newsok"]').count():
            act(page, 'newsok', wait=250)


# Every word on the slide against what's behind it, at 4.5 to 1 or more whatever its size (from xmas_pages.py).
CONTRAST = """() => {
  const rgb = (c) => (c.match(/[\\d.]+/g) || []).map(Number);
  const lum = (c) => { const [r, g, b] = rgb(c).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const a = rgb(getComputedStyle(e).backgroundColor); if (a.length && (a.length < 4 || a[3] > 0.5)) return getComputedStyle(e).backgroundColor; }
    return getComputedStyle(document.documentElement).backgroundColor; };
  const out = [];
  let n = 0;
  document.querySelectorAll('.ystory *').forEach((el) => {
    if (![...el.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim()) || el.closest('.sr, svg, [aria-hidden="true"]')) return;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (!r.width || !r.height || s.visibility === 'hidden') return;
    let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); if (o < 0.5) return;
    n++;
    const bg = bgOf(el), a = lum(s.color), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 4.5) out.push(el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0] + ' "' + el.textContent.trim().slice(0, 24) + '" ' + ratio.toFixed(2));
  });
  return { n, low: out };
}"""

# Nothing wider than the screen, nothing cut off top or bottom, and no words under the X.
FIT = """() => {
  const W = innerWidth, H = innerHeight, x = document.querySelector('.ys-close').getBoundingClientRect(), out = [];
  if (document.documentElement.scrollWidth > W) out.push('page scrolls sideways ' + document.documentElement.scrollWidth);
  document.querySelectorAll('.ys-in *').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || el.closest('.sr')) return;
    const name = el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0];
    if (r.left < -0.5 || r.right > W + 0.5) out.push(name + ' wider than the screen ' + Math.round(r.left) + '..' + Math.round(r.right));
    if (r.top < -0.5 || r.bottom > H + 0.5) out.push(name + ' cut off ' + Math.round(r.top) + '..' + Math.round(r.bottom));
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow === 'visible' && el.clientWidth) out.push(name + ' text spills ' + el.scrollWidth + '>' + el.clientWidth);
    const words = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()), over = (b) => r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom;
    if (el.closest('.ys-slide') && words && over(x)) out.push(name + ' under the X');
    // the words sit on the plain colour, never on the blob or the confetti, so the contrast check holds
    if (words) document.querySelectorAll('.ys-blob, .ys-confetti i, .ys-cue').forEach((d) => { const b = d.getBoundingClientRect(); if (b.width && over(b)) out.push(name + ' "' + el.textContent.trim().slice(0, 16) + '" over ' + d.className); });
  });
  return out;
}"""

STATE = """() => { const s = document.querySelector('.ystory'); if (!s) return null;
  const t = (q) => { const e = s.querySelector(q); return e ? e.innerText.trim() : ''; };
  return { slide: s.dataset.slide, kick: t('.ys-k'), title: t('.ys-t'), big: t('.ys-big'), sub: t('.ys-sub'), bars: s.querySelectorAll('.ys-bars span').length,
    lit: s.querySelectorAll('.ys-bars span.done, .ys-bars span.on').length, bg: getComputedStyle(s).backgroundColor, text: s.innerText,
    who: [...s.querySelectorAll('.ys-who li')].map((li) => li.innerText.replace(/\\s+/g, ' ').trim()), strip: [...s.querySelectorAll('.ys-sb')].map((b) => b.classList.contains('on')),
    label: s.getAttribute('aria-labelledby') && document.getElementById(s.getAttribute('aria-labelledby')) ? document.getElementById(s.getAttribute('aria-labelledby')).innerText : '' }; }"""



server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = browser.new_context(reduced_motion='reduce', viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                  locale='en-AU', timezone_id='Australia/Sydney', service_workers='block')
        ctx.add_init_script(path=str(ROOT / 'test' / 'firebase-mock.js'))
        ctx.add_init_script("window.HH_PICKS_URL = 'https://picks.test/picks.json'; window.HH_EVENTS_URL = 'https://events.test/events.json'; window.HH_CUTOUT = () => null;")
        ctx.route('**/firebase-config.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body=TEST_CONFIG))
        ctx.route('**/firebase-*-compat.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body='/* test double */'))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=FONT_CSS))
        ctx.route('https://fonts.gstatic.com/**', lambda r: r.abort())
        ctx.route('https://raw.githubusercontent.com/**', lambda r: r.abort())
        ctx.route('https://api.github.com/**', lambda r: r.abort())
        ctx.route('https://picks.test/**', lambda r: r.abort())
        ctx.route('https://events.test/**', lambda r: r.abort())

        a = watch(ctx.new_page(), 'robin')
        a.goto(BASE); a.wait_for_timeout(400)
        a.evaluate("() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('__fbrules', JSON.stringify(['robin@example.com', 'jules@example.com'])); }")
        a.reload(); a.wait_for_timeout(600)
        act(a, 'aumode', 'create'); a.fill('#auemail', 'robin@example.com'); a.fill('#aupw', 'correct horse 1'); act(a, 'aucreate', wait=300)
        a.evaluate("(e) => window.__fbVerify(e)", 'robin@example.com'); act(a, 'auverified'); a.wait_for_load_state('load'); a.wait_for_timeout(700)
        a.fill('#sna', 'Robin'); a.fill('#snb', 'Jules'); act(a, 'sme', 'a'); act(a, 'snext')
        act(a, 'snext'); act(a, 'sfinish', wait=500)


        # one spend through the app, as the pattern for the rest
        if a.locator('[data-act="addpick"]').count():
            act(a, 'addpick'); act(a, 'pickadd')
        else:
            act(a, 'add')
        for k in ['4', '2']:
            act(a, 'key', k, wait=80)
        a.fill('#addTitle', 'Pattern'); act(a, 'saveadd', wait=500)
        db = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))
        tpl = list(db[[k for k in db if k.startswith('months/')][0]]['entries'].values())[0]
        for k in [k for k in db if k.startswith('months/')]:
            del db[k]
        ty, tm = TODAY.year, TODAY.month
        this_m = f'{ty}-{tm:02d}'
        rows = [  # id, date, title, cents, category, payer, extra
            ('c1', this_m + '-02', 'Café Sydney', 4250, 'Eating out', 'a', {}),
            ('c2', this_m + '-03', 'Coffee', 550, 'Eating out', 'b', {}),
            ('c3', f'{ty}-01-15', 'Coffee beans', 2200, 'Groceries', 'a', {}),
            ('w1', this_m + '-04', 'Woolworths', 8730, 'Groceries', 'b', {'source': 'import', 'raw': 'WOOLWORTHS 1234 SURRY HILLS'}),
            ('w2', f'{ty - 1}-11-20', 'Groceries', 4590, 'Groceries', 'a', {'raw': 'WOOLWORTHS METRO 88'}),
            ('l1', this_m + '-05', 'Market day', 3600, 'Eating out', 'a', {'notes': ['Dumplings', 'Coffee'], 'items': [2800, 800]}),
            ('p1', this_m + '-01', 'Haircut', 4200, 'Personal care', 'b', {'status': 'personal'}),
            ('b1', f'{ty}-03-09', 'Bunnings', 12999, 'Home', 'a', {}),
        ]
        for i in range(70):  # lots of rides, for "Show more"
            d = date(ty, 1, 1) + timedelta(days=i * 4)
            if d > TODAY:
                d = TODAY
            rows.append(('r%02d' % i, d.isoformat(), 'Uber', 1500 + i, 'Transport', 'a' if i % 2 else 'b', {}))
        for n, (eid, d, title, cents, cat, payer, extra) in enumerate(rows):
            e = dict(tpl, id=eid, date=d, title=title, amount=cents, category=cat, payer=payer, raw=None, key=None, createdAt=1000 + n, source='manual', status='shared',
                     paid={'a': cents if payer == 'a' else 0, 'b': cents if payer == 'b' else 0}, owed={'a': cents // 2, 'b': cents - cents // 2})
            e.pop('notes', None); e.pop('items', None)
            e.update(extra)
            db.setdefault('months/' + d[:7], {'month': d[:7], 'entries': {}})['entries'][eid] = e
        a.evaluate("(d) => localStorage.setItem('__fbdb', JSON.stringify(d))", db)
        a.reload(); a.wait_for_timeout(900); no_news(a)

        def res():
            return a.evaluate("""() => ({ sum: (document.querySelector('.search-sum') || {}).textContent || '',
              titles: [...document.querySelectorAll('#searchRes .e-title')].map((x) => x.textContent),
              months: [...document.querySelectorAll('#searchRes .card-head h2')].map((x) => x.textContent),
              marks: [...document.querySelectorAll('#searchRes .e-title mark')].map((x) => x.textContent) })""")

        def typeq(s):
            a.fill('#searchQ', ''); a.locator('#searchQ').type(s, delay=15); a.wait_for_timeout(150)

        # the way in: a 44px search button on the Calendar
        act(a, 'go', 'cal', wait=300)
        btn = a.locator('header.top [data-act="go"][data-arg="search"]')
        bb = btn.bounding_box() if btn.count() else None
        check(btn.count() == 1 and btn.get_attribute('aria-label') == 'Search spends' and bb and bb['width'] >= 44 and bb['height'] >= 44, 'the Calendar has a Search spends button, 44px: ' + json.dumps(bb))
        btn.click(); a.wait_for_timeout(300)
        check(a.locator('h1.title').inner_text() == 'Search' and a.locator('.nav-i.on').inner_text().strip() == 'Calendar', 'it opens Search, with the Calendar tab still lit')
        r = res()
        check('to search' in r['sum'] and r['months'] == ['Latest'] and len(r['titles']) == 8, 'before typing: how many spends there are, and the latest 8: ' + json.dumps(r))
        a.screenshot(path=str(SHOTS / 'search-01-start.png'))

        # words: names, lines, accents, all words must match
        typeq('coffee')
        r = res()
        check(sorted(r['titles']) == sorted(['Coffee', 'Coffee beans', 'Market day']) and r['sum'].startswith('3 spends'),
              '"coffee" finds both coffees and the market day with a Coffee line: ' + json.dumps(r))
        check(a.evaluate("document.activeElement && document.activeElement.id") == 'searchQ', 'the box keeps its focus while you type')
        check('Coffee' in r['marks'], 'and the match is marked in the name: ' + json.dumps(r['marks']))
        check('$63.50 shared' in r['sum'], 'the total of what it found (5.50 + 22 + 36): ' + r['sum'])
        typeq('cafe')
        check(res()['titles'] == ['Café Sydney'], '"cafe" finds Café, accent or not')
        typeq('coffee ' + 'jules')
        check(res()['titles'] == ['Coffee'], 'every word has to match: "coffee jules" is the one Jules paid')
        typeq('woolworths')
        check(sorted(res()['titles']) == ['Groceries', 'Woolworths'], "the bank's words count too: " + json.dumps(res()['titles']))
        a.screenshot(path=str(SHOTS / 'search-02-words.png'))

        # amounts
        typeq('42')
        check(sorted(res()['titles']) == ['Café Sydney', 'Haircut'], '"42" finds $42.00 to $42.99: ' + json.dumps(res()['titles']))
        typeq('$42.5')
        check(res()['titles'] == ['Café Sydney'], '"$42.5" finds $42.50')
        typeq('8')
        check('Market day' in res()['titles'] and 'Woolworths' in res()['titles'], 'a line\'s amount counts ($8 Coffee), and so does the spend\'s ($87.30)')
        r = res()
        check('Haircut' not in r['titles'], 'not $42.00 for 8')

        # a personal spend is found but not in the total
        typeq('haircut')
        r = res()
        check(r['titles'] == ['Haircut'] and 'shared' not in r['sum'], 'a personal spend is found, but not counted as shared: ' + r['sum'])

        # month names
        typeq(f'november {ty - 1}')
        check(res()['titles'] == ['Groceries'], 'a month and year find that month')

        # chips
        typeq('')
        act(a, 'searchchip', 'when:month', wait=300)
        r = res()
        mine = ['Café Sydney', 'Coffee', 'Woolworths', 'Market day', 'Haircut']
        check(set(mine) <= set(r['titles']) and 'Coffee beans' not in r['titles'] and a.locator('[data-act="searchchip"][data-arg="when:month"]').get_attribute('aria-pressed') == 'true',
              'This month alone lists this month: ' + json.dumps(r['titles'][:8]))
        act(a, 'searchchip', 'who:a', wait=300)
        r = res()
        check('Coffee' not in r['titles'] and 'Café Sydney' in r['titles'], 'Robin paid narrows it to Robin\'s')
        cats = a.evaluate("[...document.querySelectorAll('[data-act=searchchip][data-arg^=\"cat:\"]')].map((b) => b.textContent)")
        check(cats[:2] == ['Transport', 'Eating out'] and len(cats) <= 5, 'the most-used categories get chips: ' + json.dumps(cats))
        typeq('zzzz')
        check(a.locator('.search-none').count() == 1 and a.locator('[data-act="searchreset"]').count() == 1, 'nothing found says so, and offers to clear the chips')
        a.screenshot(path=str(SHOTS / 'search-03-none.png'))
        act(a, 'searchreset', wait=300)
        check(a.locator('[data-act="searchchip"][aria-pressed="true"]').count() == 0 and a.input_value('#searchQ') == 'zzzz', 'clearing the chips keeps your words')
        act(a, 'searchclear', wait=200)
        check(a.input_value('#searchQ') == '' and 'to search' in res()['sum'] and a.locator('.search-x').is_hidden(), 'the X clears the words')

        # lots of results: 60 at a time, grouped by month, newest first
        typeq('uber')
        r = res()
        check(len(r['titles']) == 60 and r['sum'].startswith('70 spends') and a.locator('[data-act="searchmore"]').inner_text() == 'Show 10 more', '70 rides show 60 and Show 10 more')
        check(r['months'] == sorted(r['months'], key=lambda m: (int(m.split()[1]), ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].index(m.split()[0])), reverse=True),
              'grouped by month, newest first: ' + json.dumps(r['months'][:4]))
        act(a, 'searchmore', wait=300)
        check(len(res()['titles']) == 70 and a.locator('[data-act="searchmore"]').count() == 0, 'then all 70')

        # to the day, and back with the words still there
        typeq('market')
        a.locator('#searchRes .e-day').first.click(); a.wait_for_timeout(400)
        check(a.locator('h1.title').inner_text() == 'Calendar' and a.evaluate("document.querySelector('.cal-day.sel') && document.querySelector('.cal-day.sel').dataset.arg") == this_m + '-05',
              'tapping the date opens that day on the Calendar')
        act(a, 'go', 'search', wait=300)
        check(a.input_value('#searchQ') == 'market' and res()['titles'] == ['Market day'], 'and Search still has your words when you come back')
        a.locator('#searchRes [data-act="edit"]').first.click(); a.wait_for_timeout(400)
        check(a.locator('#addTitle').count() == 1 and a.input_value('#addTitle') == 'Market day', 'Edit opens the spend to change')
        run(a, 'closeadd', wait=300)
        check(a.locator('h1.title').inner_text() == 'Search' and a.input_value('#searchQ') == 'market', 'and closing it goes back to Search, words and all')

        # holds up at 320 wide
        for w in (320, 390):
            a.set_viewport_size({'width': w, 'height': 760}); a.wait_for_timeout(250)
            typeq('coffee')
            ov = a.evaluate("document.documentElement.scrollWidth - innerWidth")
            chipsfit = a.evaluate("(() => { const c = document.querySelector('.search-chips'); return c.scrollWidth > c.clientWidth ? 'scrolls' : 'fits'; })()")
            check(ov <= 0, f'{w}px: nothing runs off the side ({ov}px), chips {chipsfit}')
            a.screenshot(path=str(SHOTS / f'search-04-{w}.png'))
        check(not problems, 'no page errors: ' + str(problems))
        browser.close()
finally:
    server.terminate()

for x in problems:
    print('PROBLEM', x)
print(f'\n{len(failures)} failed' if failures or problems else '\nall passed')
sys.exit(1 if failures or problems else 0)
