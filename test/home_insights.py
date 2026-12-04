"""Insights off the bar: with Out and about on, the bar is Home and Calendar, the +, then Out and Deals, with the + in the
middle. Home has a short Insights section (this month so far against the same stretch of last month, the top three
categories, links to the full page and last month), Settings has a row for it, and the page has a way back to Home."""
import json
import pathlib
import re
import subprocess
import sys
import time
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'shots'
SHOTS.mkdir(exist_ok=True)
PORT = 8799 + int(__import__('os').environ.get('HH_PORT_SHIFT', '0'))
BASE = f'http://127.0.0.1:{PORT}/pwa/site/index.html'
TEST_CONFIG = "window.HH_FIREBASE = { apiKey: 'test-key', authDomain: 'test-project.firebaseapp.com', projectId: 'test-project', appId: '1:1:web:1' };"
FONT_CSS = (
    "@font-face{font-family:'Figtree';font-style:normal;font-weight:300 900;src:url(http://127.0.0.1:%d/test/fonts/figtree.woff2) format('woff2')}"
    "@font-face{font-family:'Bricolage Grotesque';font-style:normal;font-weight:200 800;src:url(http://127.0.0.1:%d/test/fonts/bricolage.woff2) format('woff2')}" % (PORT, PORT)
)
TODAY = datetime.now(ZoneInfo('Australia/Sydney')).date()
PREV_START = (TODAY.replace(day=1) - timedelta(days=1)).replace(day=1)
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
    return page


server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = browser.new_context(reduced_motion='reduce', viewport={'width': 402, 'height': 874}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                  locale='en-AU', timezone_id='Australia/Sydney', service_workers='block')
        ctx.add_init_script(path=str(ROOT / 'test' / 'firebase-mock.js'))
        ctx.add_init_script("window.HH_PICKS_URL = 'https://picks.test/picks.json'; window.HH_EVENTS_URL = 'https://events.test/events.json'; window.HH_CUTOUT = () => null;")
        ctx.route('**/firebase-config.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body=TEST_CONFIG))
        ctx.route('**/firebase-*-compat.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body='/* test double */'))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=FONT_CSS))
        ctx.route('https://fonts.gstatic.com/**', lambda r: r.abort())
        ctx.route('https://raw.githubusercontent.com/**', lambda r: r.abort())
        ctx.route('https://picks.test/**', lambda r: r.abort())
        ctx.route('https://events.test/**', lambda r: r.abort())

        a = watch(ctx.new_page(), 'robin')
        a.goto(BASE); a.wait_for_timeout(400)
        a.evaluate("() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('__fbrules', JSON.stringify(['robin@example.com', 'jules@example.com'])); }")
        a.reload(); a.wait_for_timeout(600)
        act(a, 'aumode', 'create'); a.fill('#auemail', 'robin@example.com'); a.fill('#aupw', 'correct horse 1'); act(a, 'aucreate', wait=300)
        a.evaluate("(e) => window.__fbVerify(e)", 'robin@example.com'); act(a, 'auverified'); a.wait_for_load_state('load'); a.wait_for_timeout(700)
        a.fill('#sna', 'Robin'); a.fill('#snb', 'Jules'); act(a, 'sme', 'a'); act(a, 'snext')
        if a.locator('#sbudget').count():
            a.fill('#sbudget', '2000')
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
        mk = [k for k in db if k.startswith('months/')][0]
        tpl = list(db[mk]['entries'].values())[0]

        def spend(i, d, cents, cat):
            e = dict(tpl, id='t' + str(i), date=d.isoformat(), title=cat + ' ' + str(i), amount=cents, category=cat, createdAt=1000 + i)
            e['owed'] = round(cents / 2)
            return e

        cur = [spend(1, TODAY, 30000, 'Groceries'), spend(2, TODAY, 12000, 'Eating out'), spend(3, TODAY, 8000, 'Home'), spend(4, TODAY, 2000, 'Transport')]
        prev = [spend(5, PREV_START, 20000, 'Groceries'), spend(6, PREV_START + timedelta(days=27), 50000, 'Travel')]
        for list_, when in [(cur, TODAY), (prev, PREV_START)]:
            key = 'months/' + when.strftime('%Y-%m')
            db.setdefault(key, {'month': when.strftime('%Y-%m'), 'entries': {}})
            if key == mk:
                db[key]['entries'] = {}
            for e in list_:
                db[key]['entries'][e['id']] = e
        a.evaluate("(d) => localStorage.setItem('__fbdb', JSON.stringify(d))", db)
        a.reload(); a.wait_for_timeout(900)

        # ---------- the bar ----------
        labels = [x.split('\n')[0].strip() for x in a.locator('.nav .nav-i').all_inner_texts()]
        check(labels == ['Home', 'Calendar', 'Out', 'Deals'], 'two tabs each side of the +: ' + str(labels))
        mid = a.evaluate("() => { const n = document.querySelector('.nav').getBoundingClientRect(), p = document.querySelector('.nav-add').getBoundingClientRect(); return [p.left + p.width / 2, n.left + n.width / 2]; }")
        check(abs(mid[0] - mid[1]) <= 2, 'the + is in the middle of the bar: ' + str(mid))
        check(a.locator('.nav [data-arg="insights"]').count() == 0, 'Insights is off the bar')

        # ---------- the section on Home ----------
        sec = a.locator('#homeIns')
        t = sec.inner_text() if sec.count() else ''
        check(sec.count() == 1 and t.startswith('This month') and sec.locator('.home-soon .home-soon-h').inner_text() == 'Coming up' and a.locator('main > section.soon').count() == 1,
              'Home has one This month card, with Insights and Coming up together')
        line = sec.locator('.home-ins-line')
        check(line.inner_text() == '$520 so far · $320 more than this time in ' + PREV_START.strftime('%B') and line.locator('strong.more').inner_text() == '$320 more'
              and sec.locator('.card-head [data-act="go"][data-arg="insights"]').inner_text() == 'See all insights',
              "this month so far against the same stretch of last month (a spend later last month doesn't count): " + t.replace('\n', ' | ')[:200])
        rows = [r.replace('\n', ' | ').replace('\t', ' | ') for r in sec.locator('.home-ins-cats li').all_inner_texts()]
        check(len(rows) in (3, 4) and (len(rows) == 3 or rows[3].startswith('Bills to come')) and rows[0].startswith('Groceries') and '$300' in rows[0] and rows[1].startswith('Eating out') and '$120' in rows[1]
              and rows[2].startswith('Home') and '$80' in rows[2], 'the top three categories with their amounts: ' + str(rows))
        bars = a.evaluate("() => [...document.querySelectorAll('#homeIns .hi-bar i')].map((i) => [i.className, parseInt(i.style.width, 10)])")
        vals = [300, 120, 80] + ([None] if len(bars) == 4 else [])
        top = max(b[1] for b in bars)
        check(top == 100 and abs(bars[1][1] / bars[0][1] - 0.4) < 0.03 and abs(bars[2][1] / bars[0][1] - 80 / 300) < 0.03 and (len(bars) == 3 or bars[3][0] == 'tocome'),
              'bars in proportion, on one scale with the bills to come: ' + str(bars))
        order = a.evaluate("() => [...document.querySelectorAll('main > section, main > button, main > div')].map((x) => x.id || x.className.split(' ').slice(0, 3).join('.'))")
        check(order.index('homeIns') > next(i for i, x in enumerate(order) if 'bal' in x) and order.index('homeIns') < next((i for i, x in enumerate(order) if 'soon' in x), 99),
              'tucked under the main cards, before Coming up: ' + str(order))
        a.screenshot(path=str(SHOTS / 'nav-home-402.png'))
        sec.screenshot(path=str(SHOTS / 'nav-home-insights.png'))

        prev_name = PREV_START.strftime('%B')
        check('How ' + prev_name + ' went' in t, 'and a link to how last month went')
        act(a, 'go', 'recap', wait=400)
        check(prev_name in a.locator('.period-nav h2').inner_text(), 'which opens last month in Insights')
        act(a, 'go', 'home', wait=300)

        # ---------- the full page, and back ----------
        a.locator('#homeIns [data-act="go"][data-arg="insights"]').click(); a.wait_for_timeout(400)
        check('Insights' in a.locator('h1.title').inner_text() and a.locator('.back-link[data-arg="home"]').count() == 1 and a.locator('.nav-i.on').count() == 0,
              'See all insights opens the full page, with a way back to Home')
        check('so far' in a.locator('.period-nav h2').inner_text(), 'on this month')
        act(a, 'go', 'home', wait=300)
        act(a, 'go', 'settings', wait=300)
        row = a.locator('main [data-act="go"][data-arg="insights"]')
        check(row.count() == 1 and 'How the month is going, and where it goes' in row.inner_text(), 'Settings has an Insights row')
        row.click(); a.wait_for_timeout(400)
        check('Insights' in a.locator('h1.title').inner_text(), 'which opens the full page')

        # ---------- switched off on Home in Customise ----------
        db = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))
        db['hh/settings']['home']['recap'] = False
        a.evaluate("(d) => localStorage.setItem('__fbdb', JSON.stringify(d))", db)
        a.reload(); a.wait_for_timeout(800)
        act(a, 'go', 'home', wait=300)
        check(a.locator('#homeIns').count() == 0, "with Insights switched off for Home, the section isn't there")
        db['hh/settings']['home']['recap'] = True
        # a bill due before the month ends: hatched on the same chart, and listed under Coming up
        due = min(TODAY + timedelta(days=3), (TODAY.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1))
        db['hh/settings']['bills'] = [{'id': 'b1', 'name': 'Strata', 'amount': 65000, 'every': 'quarter', 'from': due.isoformat()}]
        a.evaluate("(d) => localStorage.setItem('__fbdb', JSON.stringify(d))", db)
        a.reload(); a.wait_for_timeout(800)
        act(a, 'go', 'home', wait=300)
        sec = a.locator('#homeIns')
        rows = [r.replace('\n', ' | ') for r in sec.locator('.home-ins-cats li').all_inner_texts()]
        tocome = sec.locator('.hi-bar i.tocome')
        check(len(rows) == 4 and rows[3].startswith('Bills to come') and '$650' in rows[3] and tocome.count() == 1 and tocome.evaluate('(i) => i.style.width') == '100%'
              and 'Strata' in sec.locator('.home-soon').inner_text(), 'a bill due this month joins the chart, hatched on the same scale, and shows under Coming up: ' + str(rows))
        sec.screenshot(path=str(SHOTS / 'home-this-month.png'))

        a.set_viewport_size({'width': 375, 'height': 812}); a.wait_for_timeout(300)
        fits = a.evaluate("() => [...document.querySelectorAll('.nav-i span')].every((s) => s.scrollWidth <= s.parentElement.clientWidth)")
        mid = a.evaluate("() => { const n = document.querySelector('.nav').getBoundingClientRect(), p = document.querySelector('.nav-add').getBoundingClientRect(); return [p.left + p.width / 2, n.left + n.width / 2]; }")
        check(fits and abs(mid[0] - mid[1]) <= 2 and a.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), 'a smaller phone: labels fit, + centred, nothing pokes out')
        a.screenshot(path=str(SHOTS / 'nav-home-375.png'))
        browser.close()
finally:
    server.terminate()

for x in problems:
    print('PROBLEM', x)
print(f'\n{len(failures)} failed' if failures or problems else '\nall passed')
sys.exit(1 if failures or problems else 0)
