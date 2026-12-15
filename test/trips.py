"""Trips: spends kept apart from day to day. A goal becomes a trip (or the offer is put away), new trips are made and checked, the + starts on a trip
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
                const cs = getComputedStyle(el), px = parseFloat(cs.fontSize), large = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700);
                const a = lum(cs.color), b = lum(bgOf(el)), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
                if (ratio < (large ? 3 : 4.5)) out.push(el.tagName + ' "' + el.textContent.trim().slice(0, 20) + '" ' + ratio.toFixed(2));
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
        offer = a.locator('.trip-offer')
        check(offer.count() == 1 and a.locator('.trip-form').count() == 0 and 'Saving for Seaside?' in offer.inner_text() and '$1,500 target as the budget' in offer.inner_text(),
              'the goal is offered as a trip in one line, not a form: ' + (offer.inner_text().replace('\n', ' | ') if offer.count() else ''))
        act(a, 'tripgoal', wait=300)
        form = a.locator('.trip-form')
        check(form.count() == 1 and 'Make Seaside a trip' in form.inner_text() and '$1,500 target becomes the trip budget' in form.inner_text(), 'Make it a trip opens the form: ' + (form.inner_text().replace('\n\n', '\n').replace('\n', ' | ') if form.count() else ''))
        looks = [x.inner_text().strip() for x in a.locator('.trip-looks .chip').all()]
        check(looks == ['None', 'Coast and vines', 'Beach', 'City', 'Snow'] and a.locator('.trip-looks [aria-pressed="true"]').inner_text().strip() == 'None', 'it offers a look for the trip\'s days, None to start: ' + json.dumps(looks))
        act(a, 'triplook', 'coast', wait=250)
        check(a.input_value('#tripName') == 'Seaside' and a.input_value('#tripBudget') == '1500', 'with its name and budget filled in')
        a.screenshot(path=str(SHOTS / 'trips-01-goal.png'))
        act(a, 'tripsave', wait=300)
        check('Pick the first and last day' in a.locator('.trip-form .err-text').inner_text(), 'it asks for the dates first')
        a.fill('#tripStart', ADL[1]); a.fill('#tripEnd', ADL[0]); act(a, 'tripsave', wait=300)
        check('The last day is before the first' in a.locator('.trip-form .err-text').inner_text(), 'and catches dates the wrong way round')
        a.fill('#tripStart', ADL[0]); a.fill('#tripEnd', ADL[1]); act(a, 'tripsave', wait=600)
        _, st = ents()
        adl = [x for x in st.get('trips', []) if x['name'] == 'Seaside']
        check(len(adl) == 1 and adl[0]['budget'] == 150000 and adl[0]['saved'] == 20000 and adl[0]['start'] == ADL[0] and adl[0]['end'] == ADL[1] and adl[0].get('look') == 'coast', 'the trip is saved with the goal\'s budget and savings, and its look: ' + json.dumps(adl))
        check(st['goal']['name'] == '' and not st['goal'].get('target'), 'and the goal is gone: ' + json.dumps(st['goal']))
        ADL_ID = adl[0]['id'] if adl else ''
        heroT = a.locator('.trip-hero').inner_text().replace('\n\n', '\n').replace('\n', ' | ')
        check(a.locator('h1.title').inner_text() == 'Seaside' and 'To spend there | $1,500' in heroT and 'Nothing booked yet' in heroT and 'About $250 a day' in heroT and 'Starts in 17 days' in heroT,
              'the trip page before it starts: what there is to spend there, about how much a day, and when: ' + heroT)
        check('Coast and vines look' in a.locator('.trip-dates-line').inner_text() and a.evaluate("document.documentElement.classList.contains('trip-look')") is False, 'it names its look, which waits for the trip\'s days')
        check('You saved $200 towards it' in a.locator('.trip-paid').inner_text(), 'and what was saved towards it')
        check(a.locator('.trip-strip').count() == 0, 'no day strip before the trip starts')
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
        check('Spent on the trip | $37' in heroT and 'Day 2 of 3' in heroT and 'Set a budget' in heroT, 'the trip adds up its spends, says which day, and offers a budget: ' + heroT)
        chips = a.evaluate("() => [...document.querySelectorAll('.trip-strip .day-chip')].map((b) => [b.querySelector('.dc-k').textContent, b.classList.contains('now'), b.classList.contains('fut')])")
        check(chips == [['Day 1', False, False], ['Day 2', True, False], ['Day 3', False, True]], 'a strip of the trip\'s days, today marked and tomorrow still to come: ' + json.dumps(chips))
        check(not big('.trip-strip .day-chip'), 'the day chips are 44px to tap')
        owes = a.locator('.trip-owes').inner_text()
        check(owes == 'On this trip alone, you owe Jules $18.50', 'what the trip did to who owes who, on its own: ' + owes)
        paid = a.locator('.trip-paid p').first.inner_text().replace('\n', ' ')
        check('Robin paid $0.00' in paid and 'Jules paid $37.00' in paid, 'who paid what on the trip: ' + paid)
        heads = [x.inner_text().replace('\n', ' ') for x in a.locator('.trip-day-h > span:first-child').all()]
        check(heads[:2] == ['Day 3 · ' + datetime.strptime(BOW[1], '%Y-%m-%d').strftime('%a %-d %b'), 'Day 2 · ' + TODAY.strftime('%a %-d %b')] and a.locator('.trip-day .tag.trip').count() == 0,
              'spends grouped by trip day, newest first, without the trip tag on its own page: ' + json.dumps(heads))
        a.screenshot(path=str(SHOTS / 'trips-05-page.png'), full_page=True)
        run(a, 'tripopen', ADL_ID, wait=300)
        act(a, 'tripadd', wait=300)
        check(pressed() == ['Seaside'] and a.locator('.trip-hint').count() == 0, 'Add a spend on a trip\'s page puts it in that trip, ahead of its days')
        keys('300'); a.fill('#addTitle', 'Hotel deposit'); act(a, 'saveadd', wait=500)
        heroT = a.locator('.trip-hero').inner_text().replace('\n\n', '\n').replace('\n', ' | ')
        check(a.locator('h1.title').inner_text() == 'Seaside' and 'To spend there | $1,200' in heroT and 'Booked $300 of $1,500' in heroT and 'About $200 a day' in heroT,
              'and you land back on the trip: a booking, counted but kept to one side: ' + heroT)
        check([x.inner_text().split('\n')[0] for x in a.locator('.trip-day-h > span:first-child').all()] == ['Before you left'], 'spends from before the trip sit under Before you left')
        aria = a.locator('.trip-meter').get_attribute('aria-label')
        check(aria == '20 percent of the trip budget spent', 'the meter says how much of the budget has gone: ' + str(aria))

        # ---------- edit and delete a trip ----------
        run(a, 'tripopen', BOW_ID, wait=300); act(a, 'tripedit', wait=300)
        check(a.input_value('#tripName') == 'Bowral' and a.input_value('#tripStart') == BOW[0], 'Edit the trip starts with what it has')
        a.fill('#tripName', 'Bowral weekend'); a.fill('#tripBudget', '20'); act(a, 'tripsave', wait=500)
        heroT = a.locator('.trip-hero').inner_text().replace('\n\n', '\n').replace('\n', ' | ')
        check(a.locator('h1.title').inner_text() == 'Bowral weekend' and 'Over the trip budget by | $17' in heroT and 'Over budget' in heroT, 'it saves the change, and over budget says so: ' + heroT)
        aria = a.locator('.trip-meter').get_attribute('aria-label')
        check(aria == '185 percent of the trip budget spent, $17 over' and a.locator('.trip-meter .bud').count() == 1, 'the meter goes past the budget, with the budget marked: ' + str(aria))
        run(a, 'go', 'trips', wait=300)
        check(a.locator('.trip-row.on .trip-of.over').inner_text() == '$17 over', 'and the Trips list says it\'s over')
        run(a, 'tripopen', BOW_ID, wait=300); act(a, 'tripedit', wait=300); a.fill('#tripBudget', '500'); act(a, 'tripsave', wait=500)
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
        act(a, 'tabclose', wait=300)
        dl = a.locator('.dialog')
        check([b.inner_text().strip() for b in dl.locator('.trip-pick [aria-pressed="true"]').all()] == ['Bowral weekend'] and dl.locator('#dlgBudget').count() == 0 and 'out of the monthly budget' in dl.locator('.trip-note').inner_text(),
              'closing a tab during a trip says where it goes, with no budget box')
        act(a, 'dlgtabclose', wait=600)
        check('to Bowral weekend' in a.locator('#toast').inner_text(), 'and the note says so: ' + a.locator('#toast').inner_text())
        E, _ = ents()
        tb = [e for e in E.values() if e.get('source') == 'tab']
        check(len(tb) == 1 and tb[0].get('trip') == BOW_ID, 'a day tab closed during a trip lands in the trip')


        # ---------- the trip shows up where you look ----------
        run(a, 'go', 'cal', wait=300)
        pill = a.locator('header.top .trip-pill')
        check(pill.count() == 1 and pill.inner_text().strip() == 'Bowral weekend · Day 2' and not big('header.top .trip-pill'), 'during a trip the Calendar heading has a pill for it: ' + (pill.inner_text() if pill.count() else ''))
        check(a.locator('header.top [data-arg="trips"]').count() == 1, 'and the suitcase for all trips stays')
        band = a.evaluate("() => [...document.querySelectorAll('.cal-day.trip')].map((b) => b.dataset.arg)")
        check(band == [BOW[0], T, BOW[1]] and all(('in Bowral weekend' in (a.locator('.cal-day[data-arg="%s"]' % d).get_attribute('aria-label') or '')) for d in band),
              'its days are marked on the Calendar, and say so: ' + json.dumps(band))
        legend = a.locator('.legend').inner_text()
        check('Bowral weekend, ' in legend, 'with a key line for it: ' + legend.replace('\n', ' | '))
        foot = a.evaluate("() => [...document.querySelectorAll('.cal-foot')].map((f) => f.innerText.replace(/\\n/g, ' '))")
        check(len(foot) >= 2 and foot[0].startswith('Day to day in ') and foot[1].startswith('Bowral weekend'), 'the month splits day to day from the trip: ' + json.dumps(foot))
        run(a, 'pickday', T, wait=300)
        check(a.locator('#dayCard .day-trip').inner_text().strip() == 'In Bowral weekend · Day 2', 'the day says it was a trip day')
        a.locator('#dayCard .tag.trip').first.click(); a.wait_for_timeout(300)
        check(a.locator('h1.title').inner_text() == 'Bowral weekend', 'tapping a trip tag opens the trip')
        act(a, 'go', 'trips', wait=200); run(a, 'go', 'home', wait=300)
        check('Includes Bowral weekend' in a.locator('.card.bal').inner_text(), 'the balance says it includes the trip')
        act(a, 'addpick', wait=300)
        check('Goes to Bowral weekend · Day 2' in a.locator('.pick-trip').inner_text(), 'the + says where a spend will go')
        run(a, 'dlgclose', wait=200)
        run(a, 'edit', pie[0]['id'], wait=300)
        check('Bowral weekend: ' in a.locator('.trip-hint').inner_text() and 'Seaside: ' in a.locator('.trip-hint').inner_text(), 'Edit shows each trip\'s dates: ' + a.locator('.trip-hint').inner_text())
        run(a, 'closeadd', wait=200)

        # ---------- a trip's look dresses the app on its days, ahead of December ----------
        db = json.loads(a.evaluate("localStorage.getItem('__fbdb')")); db['hh/settings']['festive'] = True
        a.evaluate("(d) => localStorage.setItem('__fbdb', JSON.stringify(d))", db); a.reload(); a.wait_for_timeout(900); no_news(a)
        check(a.evaluate("document.documentElement.classList.contains('xmas')"), 'December first, with no look on the trip')
        run(a, 'tripopen', BOW_ID, wait=300); act(a, 'tripedit', wait=300); act(a, 'triplook', 'city', wait=200); act(a, 'tripsave', wait=600)
        cls = a.evaluate("document.documentElement.className")
        check('trip-look' in cls and 'look-city' in cls and 'xmas' not in cls, 'a look on today\'s trip dresses the whole app, ahead of December: ' + cls)
        run(a, 'go', 'home', wait=300)
        mo = a.evaluate("getComputedStyle(document.querySelector('header.top'), '::after').maskImage || getComputedStyle(document.querySelector('header.top'), '::after').webkitMaskImage")
        check('svg' in (mo or ''), 'with its line under each heading')
        a.screenshot(path=str(SHOTS / 'trips-08-home-city.png'))
        run(a, 'go', 'settings', wait=300)
        tg = a.locator('#setTripLooks')
        check(tg.count() == 1 and tg.is_checked(), 'Settings has Dress the app for trips, on')
        tg.click(); a.wait_for_timeout(500)
        cls = a.evaluate("document.documentElement.className")
        _, st = ents()
        check(st.get('tripLooks') is False and 'trip-look' not in cls and 'xmas' in cls, 'turning it off takes the look away and December comes back: ' + cls)
        tg.click(); a.wait_for_timeout(500)
        check('look-city' in a.evaluate("document.documentElement.className"), 'and on again brings it back')

        # ---------- card lines from a trip's days: offered, never moved without a tap ----------
        db = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))
        for eid, d, title, cents, status in (('imp1', BOW[0], 'Pie shop card', 2890, 'check'), ('imp2', T, 'Fuel', 6000, 'shared'), ('imp3', iso(TODAY - timedelta(days=6)), 'Coles', 4000, 'shared')):
            e = dict(tpl, id=eid, date=d, title=title, amount=cents, category='Other', payer='b', key='k' + eid, createdAt=5000, source='import', status=status, raw=title.upper(),
                     paid={'a': 0, 'b': cents}, owed={'a': cents // 2, 'b': cents - cents // 2})
            e.pop('notes', None); e.pop('items', None)
            db.setdefault('months/' + d[:7], {'month': d[:7], 'entries': {}})['entries'][eid] = e
        a.evaluate("(d) => localStorage.setItem('__fbdb', JSON.stringify(d))", db); a.reload(); a.wait_for_timeout(900); no_news(a)
        sub_before = home_sub()
        run(a, 'go', 'upload', wait=400)
        card = a.locator('.trip-lines')
        check(card.count() == 1 and '2 card lines are from your Bowral weekend days' in card.inner_text() and 'Move all 2' in card.inner_text(), 'Upload offers the 2 card lines from the trip\'s days, not the Coles from before: ' + (card.inner_text().replace('\n', ' | ') if card.count() else ''))
        check(a.evaluate("document.querySelector('.trip-lines').getBoundingClientRect().top < document.querySelector('.file-btn').getBoundingClientRect().top"), 'at the top of Upload')
        row = a.locator('[data-act="tripline"][data-arg="imp1|%s"]' % BOW_ID)
        check(row.count() >= 1, 'a to-check line from the trip has a one-tap Bowral weekend button')
        row.first.click(); a.wait_for_timeout(500)
        E, _ = ents()
        check(E['imp1'].get('trip') == BOW_ID and E['imp1']['status'] == 'shared', 'one tap moves it into the trip, as shared')
        a.locator('#toast').get_by_role('button').first.click(); a.wait_for_timeout(600)
        E, _ = ents()
        check(not E['imp1'].get('trip') and E['imp1']['status'] == 'check', 'and Undo puts it back as it was')
        act(a, 'tripreview', BOW_ID, wait=300)
        check(a.locator('.trip-lines-list .entry').count() == 2, 'One by one lists them')
        a.locator('.trip-lines-list [data-act="tripnot"][data-arg="imp1"]').click(); a.wait_for_timeout(500)
        E, _ = ents()
        check(E['imp1'].get('tripNo') is True and not E['imp1'].get('trip') and '1 card line is from your Bowral weekend days' in a.locator('.trip-lines').inner_text(),
              'Day to day keeps one out, and it isn\'t offered again')
        check(a.locator('[data-act="tripline"][data-arg="imp1|%s"]' % BOW_ID).count() == 0, 'not even on its to-check row')
        act(a, 'tripmoveall', BOW_ID, wait=600)
        E, _ = ents()
        check(E['imp2'].get('trip') == BOW_ID and a.locator('.trip-lines').count() == 0 and 'Moved Fuel to Bowral weekend' in a.locator('#toast').inner_text(), 'Move all moves the rest, and the offer goes')
        sub_after = home_sub()
        check(sub_before != sub_after and 'Spent $170.00 of $3,000' in sub_after, 'so the monthly budget leaves it out: ' + sub_before + ' -> ' + sub_after)

        # ---------- a trip that's done: past tense, a wrap-up, Day 1 first ----------
        db = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))
        PAST = (iso(TODAY - timedelta(days=50)), iso(TODAY - timedelta(days=47)))
        db['hh/settings']['trips'].append({'id': 'trip-past', 'name': 'Byron', 'start': PAST[0], 'end': PAST[1], 'budget': 90000, 'saved': 0, 'look': ''})
        for eid, d, title, cents, cat in (('p0', iso(TODAY - timedelta(days=80)), 'Beach house', 60000, 'Travel'), ('p1', PAST[0], 'Fish and chips', 3800, 'Eating out'),
                                          ('p2', PAST[1], 'Gelato', 1200, 'Eating out'), ('p3', PAST[0], 'Surf lesson', 9000, 'Fun')):
            e = dict(tpl, id=eid, date=d, title=title, amount=cents, category=cat, payer='a', key=None, raw=None, createdAt=6000, source='manual', status='shared', trip='trip-past',
                     paid={'a': cents, 'b': 0}, owed={'a': cents // 2, 'b': cents - cents // 2})
            e.pop('notes', None); e.pop('items', None)
            db.setdefault('months/' + d[:7], {'month': d[:7], 'entries': {}})['entries'][eid] = e
        a.evaluate("(d) => localStorage.setItem('__fbdb', JSON.stringify(d))", db); a.reload(); a.wait_for_timeout(900); no_news(a)
        run(a, 'tripopen', 'trip-past', wait=400)
        heroT = a.locator('.trip-hero').inner_text().replace('\n\n', '\n').replace('\n', ' | ')
        check('Came in under by | $160' in heroT and 'Done · 4 days' in heroT, 'a finished trip talks in the past: ' + heroT)
        wrap = a.locator('.trip-wrap').inner_text().replace('\n', ' | ')
        check('How Byron went' in wrap and '3 nights · about $35 a day there' in wrap and 'Most on travel, then fun' in wrap and 'Biggest day: ' in wrap and 'Jules owes you $370.00' in wrap,
              'with a wrap-up of how it went: ' + wrap)
        heads = [x.inner_text().split('\n')[0].split(' · ')[0] for x in a.locator('.trip-day-h > span:first-child').all()]
        check(heads == ['Before you left', 'Day 1', 'Day 4'], 'and its days in order, Day 1 first, bookings before: ' + json.dumps(heads))
        check(a.locator('.trip-add').count() == 0 and a.locator('.after-card [data-act="tripadd"]').inner_text() == 'Add a late spend', 'Add a spend becomes Add a late spend')
        a.screenshot(path=str(SHOTS / 'trips-09-done.png'), full_page=True)
        run(a, 'go', 'trips', wait=300)
        check(a.locator('.trip-row[data-arg="trip-past"] .trip-of.under').inner_text() == '$160 under', 'the Trips list says it came in under')

        # ---------- the goal offer can be put away for good ----------
        db = json.loads(a.evaluate("localStorage.getItem('__fbdb')")); db['hh/settings']['goal'] = {'name': 'New couch', 'target': 120000, 'saved': 0}
        a.evaluate("(d) => localStorage.setItem('__fbdb', JSON.stringify(d))", db); a.reload(); a.wait_for_timeout(900); no_news(a)
        run(a, 'go', 'trips', wait=300)
        check('Saving for New couch?' in a.locator('.trip-offer').inner_text(), 'a new goal is offered')
        act(a, 'tripgoalno', wait=500)
        a.reload(); a.wait_for_timeout(900); no_news(a); run(a, 'go', 'trips', wait=300)
        _, st = ents()
        check(a.locator('.trip-offer').count() == 0 and st.get('goalTripSkip') is True, 'Not now keeps it away, even after a reload')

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
        LOOKS = (('normal', False, False, ''), ('December', True, False, ''), ('Coast and vines', True, True, 'coast'), ('Beach', False, True, 'beach'), ('City', False, True, 'city'), ('Snow', True, True, 'snow'))
        for look, fest, on, key in LOOKS:
            db = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))
            db['hh/settings']['festive'] = fest; db['hh/settings']['tripLooks'] = on
            for x in db['hh/settings']['trips']:
                if x['id'] == BOW_ID:
                    x['look'] = key
            a.evaluate("(d) => localStorage.setItem('__fbdb', JSON.stringify(d))", db); a.reload(); a.wait_for_timeout(900); no_news(a)
            cls = a.evaluate("document.documentElement.className")
            want = ('look-' + key) if key else ('xmas' if fest else '')
            check((want in cls) if want else ('trip-look' not in cls and 'xmas' not in cls), look + ': the app wears it (' + cls + ')')
            screens = (('Home', lambda: run(a, 'go', 'home', wait=400), '#app'),
                       ('Calendar', lambda: (run(a, 'go', 'cal', wait=300), run(a, 'pickday', T, wait=300)), '#app'),
                       ('Trips', lambda: run(a, 'go', 'trips', wait=300), '#app'),
                       ('the trip page', lambda: run(a, 'tripopen', BOW_ID, wait=300), '#app'),
                       ('the done trip', lambda: run(a, 'tripopen', 'trip-past', wait=300), '#app'),
                       ('Upload', lambda: run(a, 'go', 'upload', wait=400), '#app'),
                       ('the + sheet', lambda: open_add(), '#app'))
            for name, go_to, sel in screens:
                go_to()
                c = contrast(sel)
                check(c['n'] > 10 and not c['low'], look + ': every word on ' + name + ' reads at 4.5:1: ' + json.dumps(c['low'][:6]) + ' of ' + str(c['n']))
                if name == 'the trip page':
                    a.screenshot(path=str(SHOTS / ('trips-look-%s.png' % (key or ('xmas' if fest else 'normal')))), full_page=True)
                if name == 'the + sheet':
                    run(a, 'closeadd')

        check(not problems, 'no page errors: ' + json.dumps(problems))
        browser.close()
finally:
    server.terminate()

print('FAILURES:', len(failures))
sys.exit(1 if failures else 0)
