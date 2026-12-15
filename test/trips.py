"""Trips: spends kept apart from day to day. A goal becomes a trip, new trips are made and checked, the + starts on a trip
during its days (and keeps a hand-picked choice), trip spends stay out of the budget, Insights and Home but count in who
owes who, Edit moves spends in and out, a deleted trip gives its spends back (with Undo), and it holds up at 320 wide and
in December colours. Screenshots go to shots/trips-*.png."""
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
        T = TODAY.isoformat()
        iso = lambda d: d.isoformat()
        ADL = (iso(TODAY + timedelta(days=17)), iso(TODAY + timedelta(days=22)))
        BOW = (iso(TODAY - timedelta(days=1)), iso(TODAY + timedelta(days=1)))
        rows = [('d1', T, 'Groceries', 10000, 'Groceries', 'a', {}),
                ('ghost', T, 'Old trip dinner', 3000, 'Eating out', 'b', {'trip': 'trip-gone'})]
        for n, (eid, d, title, cents, cat, payer, extra) in enumerate(rows):
            e = dict(tpl, id=eid, date=d, title=title, amount=cents, category=cat, payer=payer, raw=None, key=None, createdAt=1000 + n, source='manual', status='shared',
                     paid={'a': cents if payer == 'a' else 0, 'b': cents if payer == 'b' else 0}, owed={'a': cents // 2, 'b': cents - cents // 2})
            e.pop('notes', None); e.pop('items', None)
            e.update(extra)
            db.setdefault('months/' + d[:7], {'month': d[:7], 'entries': {}})['entries'][eid] = e
        db['hh/settings'].update({'goal': {'name': 'Seaside', 'target': 150000, 'saved': 20000}, 'budget': 300000, 'festive': False})
        a.evaluate("(d) => localStorage.setItem('__fbdb', JSON.stringify(d))", db)
        a.reload(); a.wait_for_timeout(900); no_news(a)

        def ents():
            d = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))
            out = {}
            for k, v in d.items():
                if k.startswith('months/'):
                    out.update({i: e for i, e in (v.get('entries') or {}).items() if e})
            return out, d['hh/settings']

        def home_sub():
            act(a, 'go', 'home', wait=300)
            return a.locator('#homeHero .hero-sub').first.inner_text().replace('\n\n', '\n').replace('\n', ' | ')

        def bal():
            act(a, 'go', 'home', wait=300)
            return a.locator('.card.bal').first.inner_text().replace('\n\n', '\n').replace('\n', ' | ')

        def open_add():
            act(a, 'go', 'home', wait=200)
            if a.locator('[data-act="addpick"]').count():
                act(a, 'addpick'); act(a, 'pickadd')
            else:
                act(a, 'add')
            a.wait_for_timeout(200)

        def keys(s):
            for k in s:
                act(a, 'key', '.' if k == '.' else k, wait=60)

        def pressed():
            return [b.inner_text().strip() for b in a.locator('.trip-pick [aria-pressed="true"]').all()]

        def big(sel):
            out = []
            for el in a.locator(sel).all():
                bb = el.bounding_box()
                if bb and bb['height'] < 44:
                    out.append((el.inner_text().strip()[:20], round(bb['height'])))
            return out

        def fits():
            return a.evaluate("""() => { const W = innerWidth, out = []; if (document.documentElement.scrollWidth > W) out.push('page ' + document.documentElement.scrollWidth);
              document.querySelectorAll('#app *').forEach((el) => { const r = el.getBoundingClientRect(); if (!r.width || el.closest('.sr, .nav, .hscroll, [aria-hidden="true"]')) return;
                if (r.left < -0.5 || r.right > W + 0.5) out.push(el.tagName + '.' + String(el.className).split(' ')[0] + ' ' + Math.round(r.left) + '..' + Math.round(r.right)); }); return out.slice(0, 6); }""")

        def contrast(sel):
            return a.evaluate("""(sel) => {
              const rgb = (c) => (c.match(/[\\d.]+/g) || []).map(Number);
              const lum = (c) => { const [r, g, b] = rgb(c).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
              const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const x = rgb(getComputedStyle(e).backgroundColor); if (x.length && (x.length < 4 || x[3] > 0.5)) return getComputedStyle(e).backgroundColor; } return getComputedStyle(document.body).backgroundColor; };
              const out = []; let n = 0;
              document.querySelectorAll(sel).forEach((root) => [root, ...root.querySelectorAll('*')].forEach((el) => {
                if (![...el.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim()) || el.closest('.sr, svg')) return;
                const r = el.getBoundingClientRect(); if (!r.width || !r.height) return; n++;
                const a = lum(getComputedStyle(el).color), b = lum(bgOf(el)), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
                if (ratio < 4.5) out.push(el.tagName + ' "' + el.textContent.trim().slice(0, 20) + '" ' + ratio.toFixed(2));
              }));
              return { n, low: out };
            }""", sel)

        sub0, bal0 = home_sub(), bal()
        check('Spent $130.00 of $3,000' in sub0, 'a spend tagged with a trip that no longer exists counts as day to day: ' + sub0)

        # ---------- the way in ----------
        act(a, 'go', 'cal', wait=300)
        btn = a.locator('header.top [data-act="go"][data-arg="trips"]')
        bb = btn.bounding_box() if btn.count() else None
        check(btn.count() == 1 and btn.get_attribute('aria-label') == 'Trips' and bb and bb['width'] >= 44 and bb['height'] >= 44, 'the Calendar has a Trips button, 44px: ' + json.dumps(bb))
        btn.click(); a.wait_for_timeout(300)
        check(a.locator('h1.title').inner_text() == 'Trips' and a.locator('.nav-i.on').inner_text().strip() == 'Calendar', 'it opens Trips, with the Calendar tab still lit')

        # ---------- the goal becomes a trip ----------
        form = a.locator('.trip-form')
        check(form.count() == 1 and 'Turn your goal into a trip' in form.inner_text() and '$1,500 target as the trip budget' in form.inner_text(), 'the goal is offered as a trip, its target as the budget: ' + (form.inner_text().replace('\n\n', '\n').replace('\n', ' | ') if form.count() else ''))
        check(a.input_value('#tripName') == 'Seaside' and a.input_value('#tripBudget') == '1500', 'with its name and budget filled in')
        a.screenshot(path=str(SHOTS / 'trips-01-goal.png'))
        act(a, 'tripsave', wait=300)
        check('Pick the first and last day' in a.locator('.trip-form .err-text').inner_text(), 'it asks for the dates first')
        a.fill('#tripStart', ADL[1]); a.fill('#tripEnd', ADL[0]); act(a, 'tripsave', wait=300)
        check('The last day is before the first' in a.locator('.trip-form .err-text').inner_text(), 'and catches dates the wrong way round')
        a.fill('#tripStart', ADL[0]); a.fill('#tripEnd', ADL[1]); act(a, 'tripsave', wait=600)
        _, st = ents()
        adl = [x for x in st.get('trips', []) if x['name'] == 'Seaside']
        check(len(adl) == 1 and adl[0]['budget'] == 150000 and adl[0]['saved'] == 20000 and adl[0]['start'] == ADL[0] and adl[0]['end'] == ADL[1], 'the trip is saved with the goal\'s budget and savings: ' + json.dumps(adl))
        check(st['goal']['name'] == '' and not st['goal'].get('target'), 'and the goal is gone: ' + json.dumps(st['goal']))
        ADL_ID = adl[0]['id'] if adl else ''
        heroT = a.locator('.trip-hero').inner_text().replace('\n\n', '\n').replace('\n', ' | ')
        check(a.locator('h1.title').inner_text() == 'Seaside' and 'Left to spend | $1,500' in heroT and 'Starts in 17 days' in heroT, 'the trip page: budget left and when it starts: ' + heroT)
        check("put aside $200" in a.locator('.trip-paid').inner_text(), 'and what was put aside for it')
        check(a.locator('.trip-empty').count() == 1 and 'land here by themselves' in a.locator('.trip-empty').inner_text(), 'no spends yet, and how they get there')
        a.screenshot(path=str(SHOTS / 'trips-02-page-empty.png'), full_page=True)

        # ---------- a new trip, made by hand ----------
        run(a, 'go', 'trips', wait=300)
        check(a.locator('.trip-form').count() == 0 and a.locator('.trip-row').count() == 1, 'the goal offer is gone and the trip is listed')
        act(a, 'tripnew', wait=300)
        check(a.evaluate("document.activeElement && document.activeElement.id") == 'tripName', 'New trip puts you in the name')
        act(a, 'tripsave', wait=300)
        check('Give the trip a name' in a.locator('.trip-form .err-text').inner_text(), 'it asks for a name')
        a.fill('#tripName', 'Bowral'); a.fill('#tripStart', BOW[0]); a.fill('#tripEnd', BOW[1]); a.fill('#tripBudget', 'lots'); act(a, 'tripsave', wait=300)
        check('needs to be a number' in a.locator('.trip-form .err-text').inner_text(), 'and a budget it can read')
        a.fill('#tripBudget', ''); act(a, 'tripsave', wait=600)
        _, st = ents()
        bow = [x for x in st.get('trips', []) if x['name'] == 'Bowral']
        check(len(bow) == 1 and bow[0]['budget'] is None, 'a trip without a budget is fine')
        BOW_ID = bow[0]['id'] if bow else ''
        check('Spent on the trip' in a.locator('.trip-hero').inner_text() and 'Day 2 of 3' in a.locator('.trip-hero').inner_text(), 'it shows what was spent and which day it is: ' + a.locator('.trip-hero').inner_text().replace('\n\n', '\n').replace('\n', ' | '))
        run(a, 'go', 'trips', wait=300)
        names = [x.inner_text() for x in a.locator('.trip-row .trip-n').all()]
        check(names == ['Bowral', 'Seaside'], 'the trip on now comes first: ' + json.dumps(names))
        check(not big('.trip-row') and not big('header .back-link'), 'trip rows and Back are 44px to tap')
        a.screenshot(path=str(SHOTS / 'trips-03-list.png'))

        # ---------- the + starts on the trip during its days ----------
        open_add()
        check(pressed() == ['Bowral'] and 'Picked for you' in a.locator('.trip-hint').inner_text(), 'today the + starts on Bowral, and says why: ' + json.dumps(pressed()))
        opts = [b.inner_text().strip() for b in a.locator('.trip-pick button').all()]
        check(opts == ['Day to day', 'Bowral'], 'a trip 17 days away isn\'t offered yet: ' + json.dumps(opts))
        check(a.locator('#addBudget').count() == 0 and 'out of the monthly budget' in a.locator('.trip-note').inner_text(), 'no budget box, and a note on what a trip spend does')
        check(not big('.trip-pick button'), 'the switch is 44px to tap')
        keys('25'); a.fill('#addTitle', 'Pie shop')
        check(a.locator('#saveBtn').inner_text() == 'Save $25.00 to Bowral', 'the button says where it goes: ' + a.locator('#saveBtn').inner_text())
        a.screenshot(path=str(SHOTS / 'trips-04-add.png'))
        act(a, 'saveadd', wait=500)
        E, _ = ents()
        pie = [e for e in E.values() if e['title'] == 'Pie shop']
        check(len(pie) == 1 and pie[0].get('trip') == BOW_ID, 'it is saved in the trip')
        check('Spent $130.00 of $3,000' in home_sub(), 'the monthly budget leaves it out: ' + home_sub())
        b1 = bal()
        check(b1 != bal0, 'but who owes who moves: ' + bal0 + ' -> ' + b1)

        # a hand-picked choice stays when the date changes; an automatic one follows the date
        open_add()
        a.fill('#addDate', iso(TODAY - timedelta(days=5))); a.dispatch_event('#addDate', 'change'); a.wait_for_timeout(250)
        check(pressed() == ['Day to day'], 'moving the date out of the trip moves the spend to day to day: ' + json.dumps(pressed()))
        a.fill('#addDate', T); a.dispatch_event('#addDate', 'change'); a.wait_for_timeout(250)
        check(pressed() == ['Bowral'], 'and back in, back to the trip')
        act(a, 'addtrip', 'none', wait=250)
        check(pressed() == ['Day to day'] and a.locator('.trip-hint').count() == 0 and a.locator('#addBudget').count() == 1, 'Day to day keeps it out, with the budget box back')
        a.fill('#addDate', BOW[1]); a.dispatch_event('#addDate', 'change'); a.wait_for_timeout(250)
        check(pressed() == ['Day to day'], 'a choice made by hand stays when the date changes')
        keys('12'); a.fill('#addTitle', 'Chemist'); act(a, 'saveadd', wait=500)
        E, _ = ents()
        chem = [e for e in E.values() if e['title'] == 'Chemist']
        check(len(chem) == 1 and not chem[0].get('trip'), 'saved as day to day')
        check('Spent $142.00 of $3,000' in home_sub(), 'and it counts in the budget: ' + home_sub())

        # ---------- Insights leaves trip spends out ----------
        run(a, 'go', 'insights', wait=500)
        txt = a.locator('#app').first.inner_text()
        check('$142' in txt and '$167' not in txt, 'Insights counts day to day only (100 + 30 + 12, not the 25 pie)')

        # ---------- Edit moves a spend in and out; the Calendar and Search show it ----------
        did = chem[0]['id'] if chem else ''
        run(a, 'edit', did, wait=300)
        check([b.inner_text().strip() for b in a.locator('.trip-pick button').all()] == ['Day to day', 'Bowral', 'Seaside'], 'Edit offers trips further either side, for bookings')
        act(a, 'addtrip', BOW_ID, wait=250); act(a, 'saveadd', wait=500)
        E, _ = ents()
        check(E[did].get('trip') == BOW_ID, 'and moves the spend into it')
        run(a, 'edit', 'd1', wait=300); a.fill('#addDate', ADL[0]); a.dispatch_event('#addDate', 'change'); a.wait_for_timeout(200)
        check('Seaside' in [b.inner_text().strip() for b in a.locator('.trip-pick button').all()], 'a spend dated before a trip (a booking) can go into it from Edit')
        run(a, 'closeadd', wait=300)
        run(a, 'go', 'cal', wait=300); run(a, 'pickday', T, wait=300)
        tags = [x.inner_text().strip() for x in a.locator('.tag.trip').all()]
        check(tags == ['Bowral'], 'the Calendar tags the trip spend with the trip, and nothing else: ' + json.dumps(tags))
        run(a, 'go', 'search', wait=300); a.locator('#searchQ').type('bowral', delay=15); a.wait_for_timeout(250)
        found = sorted(x.inner_text() for x in a.locator('#searchRes .e-title').all())
        check(found == ['Chemist', 'Pie shop'], 'Search finds spends by their trip: ' + json.dumps(found))

        # ---------- the trip page ----------
        run(a, 'tripopen', BOW_ID, wait=300)
        heroT = a.locator('.trip-hero').inner_text().replace('\n\n', '\n').replace('\n', ' | ')
        check('$37' in heroT and '2 spends' in heroT, 'the trip adds up its spends: ' + heroT)
        paid = a.locator('.trip-paid').inner_text().replace('\n', ' ')
        check('Robin paid $0.00' in paid and 'Jules paid $37.00' in paid, 'who paid what on the trip: ' + paid)
        check(a.locator('.trip-day').count() == 2 and a.locator('.trip-day .tag.trip').count() == 0, 'spends grouped by day, without the trip tag on its own page')
        a.screenshot(path=str(SHOTS / 'trips-05-page.png'), full_page=True)
        run(a, 'tripopen', ADL_ID, wait=300)
        act(a, 'tripadd', wait=300)
        check(pressed() == ['Seaside'] and a.locator('.trip-hint').count() == 0, 'Add a spend on a trip\'s page puts it in that trip, ahead of its days')
        keys('300'); a.fill('#addTitle', 'Hotel deposit'); act(a, 'saveadd', wait=500)
        check(a.locator('h1.title').inner_text() == 'Seaside' and 'Left to spend | $1,200' in a.locator('.trip-hero').inner_text().replace('\n\n', '\n').replace('\n', ' | '), 'and you land back on the trip, $300 less to spend')

        # ---------- edit and delete a trip ----------
        run(a, 'tripopen', BOW_ID, wait=300); act(a, 'tripedit', wait=300)
        check(a.input_value('#tripName') == 'Bowral' and a.input_value('#tripStart') == BOW[0], 'Edit the trip starts with what it has')
        a.fill('#tripName', 'Bowral weekend'); a.fill('#tripBudget', '500'); act(a, 'tripsave', wait=500)
        check(a.locator('h1.title').inner_text() == 'Bowral weekend' and 'of $500' in a.locator('.trip-hero').inner_text(), 'and saves the change')
        act(a, 'tripdelask', wait=300)
        dl = a.locator('.dialog').inner_text().replace('\n', ' ')
        check('Its 2 spends go back to day to day' in dl and 'undo' in dl, 'deleting says where its spends go: ' + dl)
        act(a, 'dlgtripdel', wait=700)
        E, st = ents()
        check(not [x for x in st['trips'] if x['id'] == BOW_ID] and not E[did].get('trip') and not E[pie[0]['id']].get('trip'), 'the trip is gone and its spends are day to day')
        check(a.locator('h1.title').inner_text() == 'Trips', 'and you are back on Trips')
        a.locator('#toast').get_by_role('button').first.click(); a.wait_for_timeout(900)
        E, st = ents()
        check([x for x in st['trips'] if x['id'] == BOW_ID] and E[did].get('trip') == BOW_ID and E[pie[0]['id']].get('trip') == BOW_ID, 'Undo puts the trip and its spends back')
        check('Spent $130.00 of $3,000' in home_sub(), 'so the budget leaves them out again: ' + home_sub())

        # ---------- a day tab closed during a trip goes to it ----------
        run(a, 'go', 'tab', wait=300); act(a, 'tabstart', wait=400)
        a.fill('#tabAmt', '18'); a.fill('#tabLabel', 'Lunch'); act(a, 'tabadd', wait=400)
        act(a, 'tabclose', wait=300); act(a, 'dlgtabclose', wait=600)
        E, _ = ents()
        tb = [e for e in E.values() if e.get('source') == 'tab']
        check(len(tb) == 1 and tb[0].get('trip') == BOW_ID, 'a day tab closed during a trip lands in the trip')

        # ---------- fits at 320, in both looks ----------
        a.set_viewport_size({'width': 320, 'height': 700})
        for view, arg in (('trips', None), ('trip', BOW_ID)):
            if view == 'trip':
                run(a, 'tripopen', arg, wait=300)
            else:
                run(a, 'go', 'trips', wait=300)
            check(not fits(), view + ' fits at 320 wide: ' + json.dumps(fits()))
        open_add(); check(not fits(), 'the + with the switch fits at 320 wide: ' + json.dumps(fits())); run(a, 'closeadd')
        a.set_viewport_size({'width': 390, 'height': 844})
        for look in ('normal', 'December'):
            if look == 'December':
                db = json.loads(a.evaluate("localStorage.getItem('__fbdb')")); db['hh/settings']['festive'] = True
                a.evaluate("(d) => localStorage.setItem('__fbdb', JSON.stringify(d))", db); a.reload(); a.wait_for_timeout(900); no_news(a)
            run(a, 'go', 'trips', wait=300)
            c = contrast('.trip-row, .trip-empty')
            check(c['n'] > 4 and not c['low'], look + ': every word on Trips reads at 4.5:1: ' + json.dumps(c))
            run(a, 'tripopen', BOW_ID, wait=300)
            c = contrast('.trip-hero, .trip-paid, .trip-day-h, .trip-add')
            check(c['n'] > 4 and not c['low'], look + ': and on the trip page: ' + json.dumps(c))
            if look == 'December':
                a.screenshot(path=str(SHOTS / 'trips-06-page-xmas.png'), full_page=True)
            run(a, 'go', 'cal', wait=300); run(a, 'pickday', T, wait=300)
            c = contrast('.tag.trip')
            check(c['n'] >= 2 and not c['low'], look + ': the trip tag reads at 4.5:1: ' + json.dumps(c))
            open_add()
            c = contrast('.trip-pick, .trip-note')
            check(c['n'] >= 3 and not c['low'], look + ': and so does the switch: ' + json.dumps(c))
            if look == 'December':
                a.screenshot(path=str(SHOTS / 'trips-07-add-xmas.png'))
            run(a, 'closeadd')

        check(not problems, 'no page errors: ' + json.dumps(problems))
        browser.close()
finally:
    server.terminate()

print('FAILURES:', len(failures))
sys.exit(1 if failures else 0)
