"""Calendar, Insights and Settings as the Christmas design canvas draws them: 44px days with today ringed and the chosen
day in ink, Christmas Day gold with a star, a night out with its time and place; Insights with the month in the hero, where
it went in four colours and the days of the week; Settings with who's in, icon rows, Insights picked out, the Christmas
switch and the pop-ups pill. (Old docstring follows.)
(was) Insights off the bar: with Out and about on, the bar is Home and Calendar, the +, then Out and Deals, with the + in the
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
PORT = 8801 + int(__import__('os').environ.get('HH_PORT_SHIFT', '0'))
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
        GO = (TODAY + timedelta(days=3)).isoformat()
        PICKS = {'v': 1, 'updated': TODAY.isoformat(), 'next': (TODAY + timedelta(days=16)).isoformat(), 'months': [{'month': TODAY.strftime('%Y-%m'), 'lede': 'Picks.', 'plans': [], 'notes': [],
                 'items': [{'id': 'carols', 'title': 'Carols by the river', 'kind': 'carols', 'date': GO, 'start': '17:00', 'end': '21:30', 'where': 'Riverside Park', 'cost': 'Free', 'free': True, 'url': 'https://example.org/c'}]}]}
        ctx.route('https://picks.test/**', lambda r: r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(PICKS)))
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

        XMAS = TODAY.month == 12
        # ---------- Calendar ----------
        act(a, 'go', 'out', wait=600)
        act(a, 'outpick', TODAY.strftime('%Y-%m') + ':carols', wait=300)
        act(a, 'outgo', TODAY.strftime('%Y-%m') + ':carols', wait=400)
        a.locator('.dialog .op-close').click()
        a.wait_for_timeout(200)
        act(a, 'go', 'cal', wait=400)
        h2 = a.locator('.cal-head h2')
        check(h2.inner_text().strip() == TODAY.strftime('%B %Y') and (h2.locator('.cal-star').count() == 1) == XMAS, 'the month, with a star in December')
        hts = a.evaluate("() => [...document.querySelectorAll('.cal-day:not(.pad)')].map((d) => Math.round(d.getBoundingClientRect().height))")
        check(min(hts) == 44 and max(hts) == 44, 'days are 44px tall: ' + str(sorted(set(hts))))
        td = a.locator('.cal-day.today')
        check(td.count() == 1 and a.evaluate("getComputedStyle(document.querySelector('.cal-day.today')).borderTopColor") != 'rgba(0, 0, 0, 0)', 'today is ringed')
        if XMAS:
            xd = a.locator('.cal-day.xday')
            check(xd.count() == 1 and xd.locator('.xstar').count() == 1 and 'Christmas Day' in (xd.get_attribute('aria-label') or '')
                  and a.locator('.cal .legend .lg-xday svg').count() == 1, 'Christmas Day: gold with a star, and in the key')
        act(a, 'selday', GO, wait=300)
        sel = a.locator('.cal-day.sel')
        check(sel.get_attribute('data-arg') == GO and a.evaluate("getComputedStyle(document.querySelector('.cal-day.sel')).backgroundColor") in ('rgb(28, 42, 32)', 'rgb(43, 27, 18)', 'rgb(255, 244, 226)' if XMAS else 'rgb(10, 26, 16)'), 'the chosen day is filled in (ink, or cream on December\'s pine)')
        dc = a.locator('#dayCard').inner_text()
        check("You're going to Carols by the river" in dc and '5pm to 9.30pm · Riverside Park' in dc and 'No spends on this day yet.' in dc
              and a.locator('#dayCard [data-act="addon"]').count() == 1, 'the night out with its time and place, and Add a spend on this day: ' + dc.replace('\n', ' | ')[:160])
        a.screenshot(path=str(SHOTS / 'impl-cal-calendar.png'))
        act(a, 'calmove', '1', wait=250); act(a, 'calmove', '-1', wait=250)
        check(TODAY.strftime('%B') in a.locator('.cal-head h2').inner_text(), 'months still move')

        # ---------- Insights ----------
        act(a, 'go', 'home', wait=300); act(a, 'go', 'settings', wait=300)
        act(a, 'go', 'insights', wait=500)
        hero = a.locator('.hero').first.inner_text().replace('\n', ' | ')
        left = (date(TODAY.year + (TODAY.month == 12), TODAY.month % 12 + 1, 1) - TODAY).days
        check('Spent so far' in hero and '$520' in hero and 'of a $2,000 budget · ' + (str(left) + ' days left' if left > 1 else 'last day') in hero
              and '$320 more than this time in ' + PREV_START.strftime('%B') in hero and a.locator('.hero .meter').count() == 1, 'the hero: so far, the budget, the meter, against last month: ' + hero)
        rows = a.locator('.ins-row').all_inner_texts()
        cols = a.evaluate("() => [...document.querySelectorAll('.ins-row .hbar-fill')].map((i) => i.style.background)")
        check(len(rows) == 4 and rows[0].startswith('Groceries') and '$300' in rows[0] and len(set(cols)) == 4, 'where it went, each in its own colour: ' + str(cols))
        wk = a.locator('.ins-week')
        wd = TODAY.strftime('%A')
        check(wk.count() == 1 and (wd + 's are your biggest day: $520 so far.') in wk.inner_text() and wk.locator('.wk-bar.top').count() == 1, 'the days of the week')
        check(a.locator('#paceRead').count() == 1 and a.locator('.kpis').count() == 1, 'the pace chart and the figures are still there')
        a.screenshot(path=str(SHOTS / 'impl-cal-insights.png'))
        act(a, 'insmode', 'year', wait=300)
        check(a.locator('.ins-row').count() >= 4, 'the year view uses the same bars')
        act(a, 'insmode', 'month', wait=300)

        # ---------- Settings ----------
        act(a, 'go', 'home', wait=300); act(a, 'go', 'settings', wait=400)
        check(a.locator('.top .eyebrow').inner_text().startswith('Two of Us') and a.locator('.top .duo .av').count() == 2, 'Settings: Two of Us, with both of you')
        check('Robin & Jules' in a.locator('#partnerCard').inner_text(), 'who is in the household, at the top')
        order = a.evaluate("() => [...document.querySelectorAll('main .set-row, main .set-group, main #pushCard, main .set-links')].map((x) => x.dataset.arg || x.dataset.act || x.id || x.className)")
        check(order[:5] == ['upload', 'insights', 'card set-group', 'custom', 'profile'], 'Upload, Insights, Customise and the Christmas switch, then Profiles: ' + str(order))
        check('hl' in (a.locator('.set-row[data-arg="insights"]').get_attribute('class') or ''), 'Insights is picked out')
        box = a.locator('#setFestive')
        check(box.count() == 1 and box.is_checked() == XMAS or not XMAS, 'the Christmas switch')
        if XMAS:
            box.uncheck(); a.wait_for_timeout(400)
            st = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))['hh/settings']
            check(st.get('festive') is False and not a.evaluate("document.documentElement.classList.contains('xmas')"), 'switching it off here saves it straight away')
            a.locator('#setFestive').check(); a.wait_for_timeout(400)
            check(a.evaluate("document.documentElement.classList.contains('xmas')"), 'and back on')
        ph = a.locator('#pushCard .set-push-head').inner_text()
        check('Pop-ups' in ph and 'Off' in ph, 'the pop-ups row with its pill: ' + ph.replace('\n', ' | '))
        check(a.locator('.set-links [data-act="gohelp"]').count() == 1, 'How it works as a link')
        a.screenshot(path=str(SHOTS / 'impl-cal-settings.png'))
        a.screenshot(path=str(SHOTS / 'impl-cal-settings-full.png'), full_page=True)
        browser.close()
finally:
    server.terminate()

for x in problems:
    print('PROBLEM', x)
print(f'\n{len(failures)} failed' if failures or problems else '\nall passed')
sys.exit(1 if failures or problems else 0)
