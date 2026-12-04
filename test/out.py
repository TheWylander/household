"""Out and about: the month's picks from picks.json and the latest finds from events.json, grouped by when they're on,
with filters, We're going shared between the two phones and shown in the Calendar, Add to calendar (Apple and
Google), maps, the Home card, the Christmas dress in December, the copy kept for offline, and nothing from the files
run as code."""
import json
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
PORT = 8797 + int(__import__('os').environ.get('HH_PORT_SHIFT', '0'))
BASE = f'http://127.0.0.1:{PORT}/pwa/site/index.html'
TEST_CONFIG = "window.HH_FIREBASE = { apiKey: 'test-key', authDomain: 'test-project.firebaseapp.com', projectId: 'test-project', appId: '1:1:web:1' };"
FONT_CSS = (
    "@font-face{font-family:'Figtree';font-style:normal;font-weight:300 900;src:url(http://127.0.0.1:%d/test/fonts/figtree.woff2) format('woff2')}"
    "@font-face{font-family:'Bricolage Grotesque';font-style:normal;font-weight:200 800;src:url(http://127.0.0.1:%d/test/fonts/bricolage.woff2) format('woff2')}" % (PORT, PORT)
)
PICKS_URL, EVENTS_URL = 'https://picks.test/picks.json', 'https://events.test/events.json'
TODAY = datetime.now(ZoneInfo('Australia/Sydney')).date()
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


def create_login(page, email):
    if page.locator('[data-act="aumode"][data-arg="create"]').count():
        act(page, 'aumode', 'create')
    page.fill('#auemail', email); page.fill('#aupw', 'correct horse 1')
    act(page, 'aucreate', wait=300)
    page.evaluate('(e) => window.__fbVerify(e)', email)
    act(page, 'auverified')
    page.wait_for_load_state('load'); page.wait_for_timeout(700)


def day(n):
    return (TODAY + timedelta(days=n)).isoformat()


def fmt(d):
    d = date.fromisoformat(d) if isinstance(d, str) else d
    return f"{d.strftime('%a')} {d.day} {d.strftime('%b')}"


def countdown(t):
    if t.month == 12 and t.day < 25:
        n = (date(t.year, 12, 25) - t).days
        return 'One sleep till Christmas' if n == 1 else f'{n} sleeps till Christmas'
    if t.month == 12 and t.day == 25:
        return 'Merry Christmas'
    if t.month == 12:
        n = (date(t.year + 1, 1, 1) - t).days
        return "New Year's Eve!" if n == 1 else f'{n} days till New Year'
    return ''


M = TODAY.strftime('%Y-%m')
M2 = (TODAY.replace(day=1) + timedelta(days=32)).strftime('%Y-%m')
ITEMS = [
    {'id': 'tonight', 'title': 'Carols by the river', 'kind': 'carols', 'date': day(0), 'start': '18:00', 'end': '21:30', 'when': 'Tonight, 6pm to 9.30pm',
     'where': 'Riverside Park', 'place': 'Riverside Park NSW', 'cost': 'Free', 'travel': 'Close to home', 'near': True, 'free': True, 'top': True,
     'why': 'Carols, a sausage sizzle and fireworks at 9pm.', 'tip': 'Bring a rug.', 'url': 'https://example.org/carols'},
    {'id': 'market', 'title': 'Twilight market', 'kind': 'market', 'date': day(3), 'start': '16:00', 'end': '21:00', 'where': 'The Works, Eveleigh',
     'place': 'The Works Eveleigh NSW', 'cost': '$5 entry', 'travel': 'About 40 min by public transport', 'top': True, 'why': 'Fifty stalls under the lights.',
     'buzz': 'Secret Sydney called it the market of the summer, 2 Dec.', 'buzzUrl': 'https://secretsydney.com/twilight-market', 'url': 'https://example.org/market'},
    {'id': 'film', 'title': 'Film by the harbour', 'kind': 'film', 'date': day(9), 'start': '19:30', 'where': 'The Domain', 'cost': '$22',
     'travel': 'About 35 min by public transport', 'why': 'A Christmas classic outdoors.', 'url': 'https://example.org/film'},
    {'id': 'gala', 'title': 'Harbour gala', 'kind': 'music', 'date': day(20), 'where': 'Opera House', 'cost': 'From $80', 'tbc': True,
     'why': 'Last year it sold out in a week.', 'url': 'https://example.org/gala'},
    {'id': 'gone', 'title': 'Market that already happened', 'kind': 'market', 'date': day(-1), 'where': 'Somewhere', 'url': 'https://example.org/gone'},
    {'id': 'expo', 'title': 'Lights in the park', 'kind': 'lights', 'from': day(-10), 'to': day(2), 'where': 'The Park', 'cost': 'Free', 'free': True,
     'why': 'A walk of lights.', 'url': 'https://example.org/lights'},
    {'id': 'show', 'title': 'Summer art show', 'kind': 'art', 'from': day(5), 'to': day(40), 'where': 'The Gallery', 'cost': '$30', 'url': 'https://example.org/art'},
    {'id': 'xss', 'title': '<img src=x onerror="window.__xss=1">Bad title', 'kind': 'nope', 'date': day(4), 'where': '<b>Where</b>', 'url': 'javascript:window.__xss=1',
     'buzzUrl': 'javascript:window.__xss=2', 'buzz': 'Trending'},
    {'id': 'BAD ID', 'title': 'Dropped', 'date': day(2)},
    {'id': 'nodate', 'title': 'No date'},
]
NEXT_ITEMS = [
    {'id': 'expo', 'title': 'Lights in the park', 'kind': 'lights', 'from': day(-10), 'to': day(2), 'where': 'The Park', 'cost': 'Free', 'free': True,
     'why': 'Newer copy from next month.', 'url': 'https://example.org/lights'},
    {'id': 'newyear', 'title': 'Fireworks night', 'kind': 'nye', 'date': day(27), 'start': '21:00', 'end': '23:59', 'where': 'The Point', 'cost': 'Free', 'free': True,
     'top': True, 'url': 'https://example.org/nye'},
]
PICKS = {'v': 1, 'updated': day(-1), 'next': day(16), 'months': [
    {'month': M, 'lede': 'Festive picks for the two of us, with travel times from home.', 'items': ITEMS,
     'plans': [{'title': 'Market then film', 'text': 'The market from 4pm, then the film.'}, {'title': '<script>x</script>', 'text': 'Kept as text.'}],
     'notes': ['Weeknights are quieter.', 'The counter case: each city outing is an hour of travel.']},
    {'month': M2, 'lede': 'Next month.', 'items': NEXT_ITEMS, 'plans': [], 'notes': []}]}
ARTICLES = [
    {'src': 'Secret Sydney', 'title': 'A free twilight food fair returns', 'link': 'https://secretsydney.com/food-fair', 'date': day(-1), 'festive': False, 'blurb': 'Food trucks.'},
    {'src': 'Concrete Playground', 'title': 'Christmas markets to visit', 'link': 'https://concreteplayground.com/sydney/xmas', 'date': day(-3), 'festive': True, 'blurb': 'Markets.'},
    {'src': 'Evil', 'title': 'Not from the two sites', 'link': 'https://evil.example/x', 'date': day(-1)},
    {'src': 'Secret Sydney', 'title': 'Too old to show', 'link': 'https://secretsydney.com/old', 'date': day(-30)},
] + [{'src': 'Secret Sydney', 'title': f'Find number {i}', 'link': f'https://secretsydney.com/f{i}', 'date': day(-2), 'festive': False} for i in range(6)]
EVENTS = {'v': 1, 'updated': TODAY.isoformat() + 'T05:00:00Z', 'articles': ARTICLES}
state = {'picks': 200, 'opened': []}


def serve_picks(route):
    if state['picks'] != 200:
        return route.abort()
    route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(PICKS))


server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = browser.new_context(reduced_motion='reduce', viewport={'width': 402, 'height': 874}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                  locale='en-AU', timezone_id='Australia/Sydney', service_workers='block', accept_downloads=True)
        ctx.add_init_script(path=str(ROOT / 'test' / 'firebase-mock.js'))
        ctx.add_init_script("window.HH_PICKS_URL = '%s'; window.HH_EVENTS_URL = '%s'; window.HH_CUTOUT = () => null;"
                            "window.open = (u) => { (window.__opened = window.__opened || []).push(u); return null; };" % (PICKS_URL, EVENTS_URL))
        ctx.route('**/firebase-config.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body=TEST_CONFIG))
        ctx.route('**/firebase-*-compat.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body='/* test double */'))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=FONT_CSS))
        ctx.route('https://fonts.gstatic.com/**', lambda r: r.abort())
        ctx.route('https://raw.githubusercontent.com/**', lambda r: r.abort())
        ctx.route(PICKS_URL, serve_picks)
        ctx.route(EVENTS_URL, lambda r: r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(EVENTS)))

        a = watch(ctx.new_page(), 'robin')
        a.goto(BASE); a.wait_for_timeout(400)
        a.evaluate("() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('__fbrules', JSON.stringify(['robin@example.com', 'jules@example.com'])); }")
        a.reload(); a.wait_for_timeout(600)
        create_login(a, 'robin@example.com')
        a.fill('#sna', 'Robin'); a.fill('#snb', 'Jules'); a.locator('[data-act="sme"][data-arg="a"]').click(); act(a, 'snext')
        if a.locator('#sbudget').count():
            a.fill('#sbudget', '2000')
        act(a, 'snext'); act(a, 'sfinish', wait=500)

        # ---------- the tab ----------
        nav = a.locator('.nav [data-arg="out"]')
        check(nav.count() == 1 and nav.inner_text().strip() == 'Out', 'Out is in the bottom bar')
        fits = a.evaluate("() => [...document.querySelectorAll('.nav-i span')].every((s) => s.scrollWidth <= s.parentElement.clientWidth)")
        labels = [x.split('\n')[0].strip() for x in a.locator('.nav .nav-i').all_inner_texts()]
        check(fits and labels == ['Home', 'Calendar', 'Out', 'Deals'], 'two tabs each side of the +, Insights off the bar: ' + str(labels))
        mid = a.evaluate("() => { const n = document.querySelector('.nav').getBoundingClientRect(), p = document.querySelector('.nav-add').getBoundingClientRect(); return [p.left + p.width / 2, n.left + n.width / 2]; }")
        check(abs(mid[0] - mid[1]) <= 2, 'the + sits in the middle of the bar: ' + str(mid))
        act(a, 'go', 'out', wait=700)
        hero = a.locator('.out-hero')
        cd = countdown(TODAY)
        xmas = TODAY.month == 12
        check(hero.count() == 1 and ('xmas' in (hero.get_attribute('class') or '')) == xmas and (not cd or cd in hero.inner_text())
              and 'Festive picks for the two of us' not in hero.inner_text(), 'the hero: in December a string of lights and the countdown (' + (cd or 'none') + '), and the counts')
        check(a.locator('.lights .b').count() == (12 if xmas else 0), 'twelve lights on the string in the festive season')
        stats = a.locator('.out-stats').inner_text()
        check('8 picks' in stats and '1 near home' in stats and '3 free' in stats, 'counts in the hero: ' + stats.replace('\n', ' '))
        secs = a.locator('.out-sec').all_inner_texts()
        check(secs == ['This week', 'Next week', 'Later', 'On for a while'], 'grouped by when: ' + str(secs))
        cards = a.locator('.out-card h3').all_inner_texts()
        check(cards[:3] == ['Carols by the river', 'Twilight market', '<img src=x onerror="window.__xss=1">Bad title'] and 'Market that already happened' not in cards
              and 'Dropped' not in cards and 'No date' not in cards, 'this week in date order, without what already happened or anything malformed: ' + str(cards))
        check(cards.count('Lights in the park') == 1 and 'Newer copy from next month.' in a.locator('.out-card[data-key="%s:expo"]' % M2).inner_text(),
              'a pick in both months shows once, as next month has it')
        check('Fireworks night' in cards, "next month's picks join the list")
        first = a.locator('.out-card').first
        ft = first.inner_text()
        check('Top pick' in ft and 'Free' in ft and 'Near home' in ft and 'Carols' in ft and 'Tonight, 6pm to 9.30pm' in ft and 'Riverside Park · Close to home' in ft and 'Riverside Park · Free' not in ft
              and 'Close to home' in ft and 'Tip: Bring a rug.' in ft, 'a card: tags, when, where, price, travel and tip: ' + ft.replace('\n', ' | ')[:240])
        badge = first.locator('.out-date').inner_text().split()
        check(badge == [TODAY.strftime('%b').upper() if False else TODAY.strftime('%b'), str(TODAY.day), TODAY.strftime('%a')] or [b.lower() for b in badge] == [TODAY.strftime('%b').lower(), str(TODAY.day), TODAY.strftime('%a').lower()],
              'a calendar date on the left: ' + str(badge))
        lights = a.locator('.out-card[data-key="%s:expo"]' % M2).inner_text()
        check('Ends in 2 days' in lights and 'Till' in lights, 'something on for a while says when it ends: ' + lights.replace('\n', ' | ')[:160])
        show = a.locator('.out-card[data-key="%s:show"] .out-date' % M).inner_text().split()
        check(show[0] == 'From', 'one that starts later says From: ' + str(show))
        mk = a.locator('.out-card[data-key="%s:market"]' % M)
        check(fmt(day(3)) + ', 4pm to 9pm · $5 entry' in mk.inner_text() and 'The Works, Eveleigh · About 40 min by public transport' in mk.inner_text(),
              'the price rides on the when line, and the place and travel share one line: ' + mk.inner_text().replace('\n', ' | ')[:200])
        check('Secret Sydney called it' in mk.inner_text() and mk.locator('.out-buzz a').get_attribute('href') == 'https://secretsydney.com/twilight-market', 'the buzz and its source')
        check('Date to be confirmed' in a.locator('.out-card[data-key="%s:gala"]' % M).inner_text(), 'an unconfirmed date says so')
        bad = a.locator('.out-card[data-key="%s:xss"]' % M)
        check(a.evaluate('window.__xss') is None and bad.locator('img').count() == 0 and bad.locator('a[href^="javascript"]').count() == 0
              and bad.locator('[data-arg]').count() > 0 and bad.locator('a', has_text='Details').count() == 0 and '<b>Where</b>' in bad.inner_text(),
              'nothing from the file runs: tags show as text, a bad link is dropped')
        maps = first.locator('a', has_text='Map').get_attribute('href')
        check(maps == 'https://maps.apple.com/?q=Riverside%20Park%20NSW', 'Map opens Apple Maps: ' + str(maps))
        check(first.locator('a', has_text='Details').get_attribute('href') == 'https://example.org/carols', "Details opens the organiser's page")
        plans = a.locator('.out-plans').inner_text()
        check('Market then film' in plans and '<script>x</script>' in plans, 'plans for a night out, as text')
        check('The counter case' in a.locator('.out-notes').inner_text(), 'notes before you go')
        finds = a.locator('#outFinds li').all_inner_texts()
        check(len(finds) == 5 and 'Christmas markets to visit' in finds[0] and not any('Not from the two sites' in f or 'Too old' in f for f in finds),
              'fresh finds: five, the festive one first, only from the two sites, only the last fortnight: ' + str([f.split('\n')[1] if '\n' in f else f for f in finds]))
        act(a, 'outfinds')
        check(a.locator('#outFinds li').count() == 8, 'and the rest on request')
        foot = a.locator('.out-foot').inner_text()
        check('Picks checked ' + fmt(day(-1)) in foot and 'around ' + fmt(day(16)) in foot, 'it says when the picks were checked and when the next lot comes: ' + foot)
        check(a.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth"), 'nothing pokes out sideways')
        a.screenshot(path=str(SHOTS / 'out-01-tab.png'), full_page=True)
        a.screenshot(path=str(SHOTS / 'out-01-top.png'))

        # ---------- filters ----------
        act(a, 'outf', 'top')
        check(a.locator('.out-card h3').all_inner_texts() == ['Carols by the river', 'Twilight market', 'Fireworks night'] and a.locator('.out-plans').count() == 0, 'Top picks')
        act(a, 'outf', 'free')
        check(len(a.locator('.out-card').all()) == 3, 'Free')
        act(a, 'outf', 'near')
        check(a.locator('.out-card h3').all_inner_texts() == ['Carols by the river'], 'Near home')
        act(a, 'outf', 'going')
        check('Nothing picked yet' in a.locator('#app').inner_text(), 'Going, before anyone has picked')
        act(a, 'outf', 'all')

        # ---------- going, shared ----------
        act(a, 'outgo', M + ':tonight', wait=400)
        g = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))['hh/settings'].get('going') or {}
        check(g.get(M + ':tonight', {}).get('who') == ['a'] and g[M + ':tonight'].get('date') == day(0) and g[M + ':tonight'].get('title') == 'Carols by the river',
              'We\'re going saves who, the night and the title: ' + json.dumps(g)[:200])
        card = a.locator('.out-card[data-key="%s:tonight"]' % M)
        check('is-going' in card.get_attribute('class') and card.locator('[data-act="outgo"]').get_attribute('aria-pressed') == 'true' and "You're going" in card.inner_text(), 'it shows on the card')

        b = watch(ctx.new_page(), 'jules')
        b.goto(BASE); b.wait_for_timeout(600)
        create_login(b, 'jules@example.com')
        if b.locator('[data-act="welcomein"]').count():
            act(b, 'welcomein', wait=400)
        home = b.locator('.out-home')
        check(home.count() == 1 and 'Going out' in home.inner_text() and 'Carols by the river' in home.inner_text() and 'Tonight' in home.inner_text(),
              "Jules's Home shows it: " + (home.inner_text().replace('\n', ' | ') if home.count() else 'none'))
        b.screenshot(path=str(SHOTS / 'out-04-home.png'))
        act(b, 'go', 'out', wait=600)
        bc = b.locator('.out-card[data-key="%s:tonight"]' % M)
        check("Robin's keen" in bc.inner_text() and bc.locator('[data-act="outgo"]').get_attribute('aria-pressed') == 'false', "and Jules sees Robin's keen")
        check('1' in b.locator('[data-act="outf"][data-arg="going"]').inner_text(), 'Going counts it')
        act(b, 'outgo', M + ':tonight', wait=500)
        check("You're both going" in bc.inner_text(), 'Jules is going too')
        a.wait_for_timeout(500)
        check("You're both going" in a.locator('.out-card[data-key="%s:tonight"]' % M).inner_text(), "and Robin's phone shows you're both going")
        b.screenshot(path=str(SHOTS / 'out-02-going.png'))

        # in the Calendar
        act(a, 'go', 'cal', wait=400)
        cell = a.locator('.cal-day[data-arg="%s"]' % day(0))
        check(cell.locator('.dot.out').count() == 1 and 'going to Carols by the river' in (cell.get_attribute('aria-label') or '') and 'Going out' in a.locator('.legend').inner_text(),
              'the night gets a dot in the Calendar')
        act(a, 'selday', day(0), wait=300)
        check("You're both going to Carols by the river" in a.locator('#dayCard').inner_text(), 'and the day says who is going')
        act(a, 'go', 'home', wait=300)
        check("You're both going" in a.locator('.out-home').inner_text(), 'Home says you\'re both going')

        # Robin changes their mind
        act(a, 'go', 'out', wait=300)
        act(a, 'outgo', M + ':tonight', wait=400)
        g = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))['hh/settings']['going']
        check(g[M + ':tonight']['who'] == ['b'], 'tapping again takes you off: ' + json.dumps(g[M + ':tonight']))
        b.wait_for_timeout(500)
        act(b, 'outgo', M + ':tonight', wait=500)
        g = json.loads(b.evaluate("localStorage.getItem('__fbdb')"))['hh/settings']['going']
        check(g[M + ':tonight'] is None, 'with neither going, it is cleared')
        check(b.locator('.out-card.is-going').count() == 0, 'and the card is back to normal')

        # ---------- add to calendar ----------
        act(a, 'outcal', M + ':tonight', wait=300)
        check('Add to calendar' in a.locator('.dialog').inner_text() and 'Carols by the river' in a.locator('.dialog').inner_text(), 'Add to calendar asks which calendar')
        with a.expect_download() as dl:
            act(a, 'outics', M + ':tonight', wait=300)
        ics = a.evaluate('window.__lastIcs')
        ymd = TODAY.strftime('%Y%m%d')
        check(dl.value.suggested_filename == 'Carols-by-the-river.ics' and 'DTSTART:%sT180000' % ymd in ics and 'DTEND:%sT213000' % ymd in ics
              and 'SUMMARY:Carols by the river' in ics and 'LOCATION:Riverside Park' in ics and 'URL:https://example.org/carols' in ics and ics.count('\r\n') > 8,
              'Apple Calendar gets a calendar file for the night, 6pm to 9.30pm: ' + dl.value.suggested_filename)
        check(a.locator('.dialog').count() == 0, 'and the dialog closes')
        act(a, 'outcal', M2 + ':expo', wait=300)
        with a.expect_download():
            act(a, 'outics', M2 + ':expo', wait=300)
        ics = a.evaluate('window.__lastIcs')
        check('DTSTART;VALUE=DATE:%s' % day(-10).replace('-', '') in ics and 'DTEND;VALUE=DATE:%s' % day(3).replace('-', '') in ics, 'something on for weeks is all-day, to the day after it ends')
        act(a, 'outcal', M + ':market', wait=300)
        act(a, 'outgcal', M + ':market', wait=300)
        opened = a.evaluate('window.__opened || []')
        d3 = day(3).replace('-', '')
        check(len(opened) == 1 and opened[0].startswith('https://calendar.google.com/calendar/render?action=TEMPLATE&text=Twilight%20market')
              and ('dates=%sT160000/%sT210000' % (d3, d3)) in opened[0] and 'ctz=Australia%2FSydney' in opened[0], 'Google Calendar opens with the time: ' + (opened[0][:140] if opened else 'none'))

        # ---------- offline: the last copy ----------
        state['picks'] = 0
        a.reload(); a.wait_for_timeout(800)
        act(a, 'go', 'out', wait=600)
        check(a.locator('.out-card').count() == 8, "offline, it shows the last picks it had")
        a.evaluate("() => { localStorage.removeItem('hh.picks'); }")
        a.reload(); a.wait_for_timeout(800)
        act(a, 'go', 'out', wait=900)
        check('couldn' in a.locator('#outEmpty').inner_text() and a.locator('[data-act="outreload"]').count() == 1, 'with nothing kept and no connection, it says so with Try again')
        state['picks'] = 200
        act(a, 'outreload', wait=900)
        check(a.locator('.out-card').count() == 8, 'Try again brings them in')

        # ---------- read-only logins can look ----------
        check(a.locator('.out-card [data-act="outgo"]').count() == 8, "We're going on every card for a member")

        # ---------- the Christmas look, December only ----------
        act(a, 'go', 'home', wait=400)
        on = a.evaluate("document.documentElement.classList.contains('xmas')")
        check(on == xmas, 'the whole app wears Christmas colours in December, and only then: ' + str(on))
        if xmas:
            hero = a.locator('.hero')
            check('xmas' in (hero.get_attribute('class') or '') and hero.locator('.lights .b').count() == 12 and hero.locator('.blob').count() == 0,
                  'Home: fairy lights and snow on the green hero in place of the blob')
            eb = a.locator('.top .eyebrow').inner_text()
            check(eb.startswith('Hi Robin') and countdown(TODAY) in eb, 'the greeting carries the countdown: ' + eb)
            ground = a.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ground').trim()")
            add = a.evaluate("getComputedStyle(document.querySelector('.nav-add')).backgroundColor")
            check(ground.upper() == '#FBF5EA' and add == 'rgb(210, 71, 58)', 'Christmas colours: snow cream ground, a cranberry + (' + ground + ', ' + add + ')')
            act(a, 'go', 'cal', wait=300)
            if TODAY.month == 12:
                xd = a.locator('.cal-day.xday')
                check(xd.count() == 1 and 'Christmas Day' in (xd.get_attribute('aria-label') or '') and 'Christmas Day' in a.locator('.legend').inner_text(), 'Christmas Day is gold in the Calendar')
            # switched off in Customise: back to their own colours, for both of them
            act(a, 'go', 'home', wait=200); act(a, 'go', 'settings', wait=200); act(a, 'go', 'custom', wait=300)
            box = a.locator('#dfestive')
            check(box.count() == 1 and box.is_checked() and 'Christmas look in December' in a.locator('label', has=box).inner_text(), 'Customise has the Christmas switch, on')
            box.uncheck(); a.wait_for_timeout(250)
            check(not a.evaluate("document.documentElement.classList.contains('xmas')"), 'switching it off previews the usual colours straight away')
            act(a, 'savecustom', wait=400)
            st = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))['hh/settings']
            check(st.get('festive') is False and st.get('scheme') == 'warm', 'saved for both of you, keeping your own scheme: ' + str(st.get('festive')))
            b.wait_for_timeout(500)
            check(not b.evaluate("document.documentElement.classList.contains('xmas')"), "and Jules's phone goes back too")
            act(a, 'go', 'home', wait=300)
            check(a.locator('.hero .lights').count() == 0 and a.locator('.hero .blob').count() == 1, 'Home is back to normal')
            act(a, 'go', 'settings', wait=200); act(a, 'go', 'custom', wait=300)
            a.locator('#dfestive').check(); a.wait_for_timeout(200); act(a, 'savecustom', wait=400)
            check(a.evaluate("document.documentElement.classList.contains('xmas')"), 'and on again')
            act(a, 'go', 'home', wait=300)
            a.screenshot(path=str(SHOTS / 'out-05-xmas-home.png'))

        a.set_viewport_size({'width': 375, 'height': 812})
        fits = a.evaluate("() => [...document.querySelectorAll('.nav-i span')].every((s) => s.scrollWidth <= s.parentElement.clientWidth)")
        over = a.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth")
        check(fits and over, 'a smaller phone fits the bar and the page')
        a.screenshot(path=str(SHOTS / 'out-03-375.png'))
        browser.close()
finally:
    server.terminate()

for x in problems:
    print('PROBLEM', x)
print(f'\n{len(failures)} failed' if failures or problems else '\nall passed')
sys.exit(1 if failures or problems else 0)
