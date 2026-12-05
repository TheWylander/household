"""Out and about: the picks from picks.json and the latest finds from events.json. A slim strip, a month switch, a
strip of days and the filters, then one row per pick grouped by day, with the ones on for a while after. A row opens the
pick in a bottom sheet with Let's go (shared between the two phones and shown in the Calendar), Add to calendar (Apple
and Google), Map, Details, and Previous and Next through the list. Also the Home card, the Christmas dress in December,
the copy kept for offline, and nothing from the files run as code."""
import calendar
import json
import re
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


def hm(s):
    h, m = int(s[:2]), s[3:]
    return f"{h % 12 or 12}{'' if m == '00' else ':' + m}{'am' if h < 12 else 'pm'}"


def short_day(d):
    d = date.fromisoformat(d)
    return f"{d.day} {d.strftime('%b')}"


def month_name(m):
    return date(int(m[:4]), int(m[5:]), 1).strftime('%B')


def month_last(m):
    return f"{m}-{calendar.monthrange(int(m[:4]), int(m[5:]))[1]:02d}"


def live():
    """What the app keeps from the file: next month's copy first, one of each, nothing finished or malformed."""
    t, seen, out = TODAY.isoformat(), set(), []
    for m, items in [(M2, NEXT_ITEMS), (M, ITEMS)]:
        for x in items:
            if not re.match(r'^[a-z0-9-]{1,40}$', x['id']) or not (x.get('date') or (x.get('from') and x.get('to'))):
                continue
            name = re.sub('[^a-z0-9]+', '', x['title'].lower())
            if 'i' + x['id'] in seen or 'n' + name in seen or (x.get('date') or x['to']) < t:
                continue
            seen |= {'i' + x['id'], 'n' + name}
            out.append(dict(x, key=f"{m}:{x['id']}"))
    return out


def months():
    t = TODAY.isoformat()
    return sorted({(x.get('date') or (x['from'] if x['from'] > t else t))[:7] for x in live()})


def scope(month, day_='all', f='all', going=()):
    """The picks the page shows for a month, a day and a filter: (all for the day, nights in order, spans in order)."""
    t = TODAY.isoformat()
    first, last = (t if month == M else month + '-01'), month_last(month)
    in_month = lambda x: first <= x['date'] <= last if x.get('date') else x['from'] <= last and x['to'] >= first
    on_day = lambda x: day_ == 'all' or (x['date'] == day_ if x.get('date') else x['from'] <= day_ <= x['to'])
    match = lambda x: f == 'all' or (x['key'] in going if f == 'going' else bool(x.get(f)))
    sc = [x for x in live() if in_month(x) and on_day(x)]
    ls = [x for x in sc if match(x)]
    nights = sorted([x for x in ls if x.get('date')], key=lambda x: (x['date'], x.get('start') or '', x['title']))
    spans = sorted([x for x in ls if not x.get('date')], key=lambda x: (x['from'] > t, x['to'] if x['from'] <= t else x['from']))
    return sc, nights, spans


def heads(nights, spans):
    t, tm, out = TODAY.isoformat(), day(1), []
    for x in nights:
        h = ('Today · ' if x['date'] == t else 'Tomorrow · ' if x['date'] == tm else '') + fmt(x['date'])
        if h not in out:
            out.append(h)
    return out + (['On for a while'] if spans else [])


def titles(page):
    return page.locator('.out-row .out-t').all_inner_texts()


def close(page, wait=200):
    page.locator('.dialog [data-act="dlgclose"]').first.click()
    page.wait_for_timeout(wait)


def sheet(page, key, wait=300):
    page.locator(f'.out-row[data-arg="{key}"]').click()
    page.wait_for_timeout(wait)
    return page.locator('.dialog')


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
    {'id': 'jazz', 'title': 'Summer jazz', 'kind': 'music', 'date': M2 + '-06', 'start': '19:00', 'where': 'The Lawn, Somewhere', 'cost': '$25, cash only',
     'travel': 'About 30 min drive', 'url': 'https://example.org/jazz'},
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
        cd = countdown(TODAY)
        xmas = TODAY.month == 12
        eb = a.locator('.top .eyebrow').inner_text().strip()
        check((cd in eb and a.locator('.top .eyebrow .ic').count() == 1) if xmas else eb == "What's on in Sydney", 'the eyebrow: a star and the countdown in December, else what\'s on: ' + eb)
        strip = a.locator('.out-strip')
        sc, nights, spans = scope(M)
        st = strip.inner_text().strip()
        check(strip.count() == 1 and ('xmas' in (strip.get_attribute('class') or '')) == xmas and st == f'{len(sc)} picks in {month_name(M)}'
              and 'Festive picks' not in st and strip.bounding_box()['height'] < 90, 'a slim strip with one line, no lede: ' + st + ' ' + str(round(strip.bounding_box()['height'])))
        check(a.locator('.out-strip .lights .b').count() == (12 if xmas else 0) and a.locator('.lights').count() == (1 if xmas else 0), 'fairy lights on the strip in December, one string only')
        segs = a.locator('.out-months button')
        check(segs.all_inner_texts() == [month_name(m) for m in months()] and segs.first.get_attribute('aria-pressed') == 'true', 'a month switch with only months that have picks: ' + str(segs.all_inner_texts()))
        chips = a.locator('.out-dchip')
        last = date.fromisoformat(month_last(M))
        check(chips.count() == (last - TODAY).days + 2 and chips.first.inner_text().strip() == 'All' and chips.first.get_attribute('aria-pressed') == 'true',
              'the day strip: All, then every day from today to the end of the month: ' + str(chips.count()))
        tchip = a.locator(f'.out-dchip[data-arg="{day(0)}"]')
        check('today' in tchip.get_attribute('class') and tchip.inner_text().split() == [TODAY.strftime('%a'), str(TODAY.day)] and tchip.locator('.dots i').count() == 1
              and (tchip.get_attribute('aria-label') or '').startswith('Today, '), 'today is ringed, with its weekday, date and a dot per pick')
        dots = {d: n for d, n in [(x['date'], 0) for x in nights]}
        for x in nights:
            dots[x['date']] += 1
        empty_ok = a.evaluate("() => [...document.querySelectorAll('.out-dchip:not(.all)')].every((c) => c.disabled === (c.querySelectorAll('.dots i').length === 0))")
        check(empty_ok and all(a.locator(f'.out-dchip[data-arg="{d}"] .dots i').count() == min(3, n) for d, n in dots.items()), 'days with nothing on are dimmed and can\'t be tapped')
        sizes = a.evaluate("() => [...document.querySelectorAll('.out-dchip, .out-filters .chip, .out-months button')].map((c) => { const r = c.getBoundingClientRect(); return Math.min(r.width, r.height); })")
        check(min(sizes) >= 44, 'every chip is at least 44px to tap: ' + str(min(sizes)))
        check(a.evaluate("getComputedStyle(document.querySelector('.out-days')).scrollbarWidth") == 'none', 'no scrollbar showing on the day strip')
        fl = {o: a.locator(f'[data-act="outf"][data-arg="{o}"] .n').inner_text() for o in ['all', 'top', 'near', 'free', 'going']}
        check(fl == {'all': str(len(sc)), 'top': str(sum(1 for x in sc if x.get('top'))), 'near': str(sum(1 for x in sc if x.get('near'))),
                     'free': str(sum(1 for x in sc if x.get('free'))), 'going': '0'}, 'the filters count what this month has: ' + str(fl))
        hs = a.locator('.out-dh').all_inner_texts()
        check(hs == heads(nights, spans) and hs[0] == 'Today · ' + fmt(day(0)), 'grouped by day, then on for a while: ' + str(hs))
        tt = titles(a)
        check(tt == [x['title'] for x in nights + spans] and 'Market that already happened' not in tt and 'Dropped' not in tt and 'No date' not in tt,
              'in date and time order, without what already happened or anything malformed: ' + str(tt))
        check(tt.count('Lights in the park') == 1 and a.locator(f'.out-row[data-arg="{M2}:expo"]').count() == 1, 'a pick in both months shows once, as next month has it')
        if day(27)[:7] == M:
            check('Fireworks night' in tt, "next month's picks join the list when they fall in this month")
        r0 = a.locator(f'.out-row[data-arg="{M}:tonight"]')
        rt = r0.inner_text().split('\n')
        box = r0.bounding_box()
        check(r0.evaluate('(e) => e.tagName') == 'BUTTON' and box['height'] >= 64 and box['width'] > 330 and rt[:3] == ['6pm', 'Carols by the river', 'Riverside Park · Free · Close to home']
              and r0.locator('.out-star .ic').count() == 1 and r0.locator('.out-chev').count() == 1 and r0.locator('.out-going').count() == 0,
              'a row: the time, the title, one line of place, price and travel, a star for a top pick and a chevron: ' + str(rt) + ' ' + str(round(box['height'])))
        mk = a.locator(f'.out-row[data-arg="{M}:market"]').inner_text().split('\n')
        check(mk[:3] == ['4pm', 'Twilight market', 'The Works · $5 entry · 40 min by public transport'], 'the place is cut to its first part: ' + str(mk))
        ex = a.locator(f'.out-row[data-arg="{M2}:expo"] .out-time').inner_text().split()
        check(ex == ['Till'] + short_day(day(2)).split(), 'on for a while says when it ends: ' + str(ex))
        if day(5)[:7] == M:
            sh = a.locator(f'.out-row[data-arg="{M}:show"] .out-time').inner_text().split()
            check(sh == ['From'] + short_day(day(5)).split(), 'one that starts later says From: ' + str(sh))
        if day(20)[:7] == M:
            check('Time TBC' in a.locator(f'.out-row[data-arg="{M}:gala"] .out-time').inner_text(), 'no start time and not confirmed says Time TBC')
        bad = a.locator(f'.out-row[data-arg="{M}:xss"]')
        check(a.evaluate('window.__xss') is None and bad.locator('img').count() == 0 and '<img src=x' in bad.inner_text() and '<b>Where</b>' in bad.inner_text(),
              'nothing from the file runs: tags show as text')
        more = a.locator('.out-more-h')
        check(more.all_inner_texts() and [m.split('\n')[0] for m in more.all_inner_texts()] == ['Make a night of it', 'Before you go', 'Fresh from Sydney']
              and all(m.get_attribute('aria-expanded') == 'false' for m in more.all()) and a.locator('.out-more-b:not([hidden])').count() == 0,
              'Make a night of it, Before you go and Fresh from Sydney start closed')
        foot = a.locator('.out-foot').inner_text()
        check('Picks checked ' + fmt(day(-1)) in foot and 'around ' + fmt(day(16)) in foot, 'it says when the picks were checked and when the next lot comes: ' + foot)
        check(a.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth"), 'nothing pokes out sideways')
        a.evaluate("() => document.querySelectorAll('.toast').forEach((t) => t.remove())")
        a.screenshot(path=str(SHOTS / 'out2-all.png'))
        a.screenshot(path=str(SHOTS / 'out2-all-full.png'), full_page=True)

        # ---------- the sheet ----------
        dlg = sheet(a, M + ':tonight')
        order = [x['key'] for x in nights + spans]
        dt = dlg.inner_text()
        check(dlg.count() == 1 and dlg.get_attribute('role') == 'dialog' and dlg.locator('h2#dlgT').inner_text() == 'Carols by the river'
              and dlg.locator('.op-when').inner_text() == 'Today · ' + fmt(day(0)) and dlg.locator('.op-sub').inner_text() == 'Tonight, 6pm to 9.30pm',
              'a row opens the pick in a sheet, the date and time big at the top: ' + dlg.locator('.op-when').inner_text())
        check(dlg.locator('.op-tag').all_inner_texts() == ['Top pick', 'Free', 'Near home', 'Carols'] and 'Riverside Park' in dt and 'Close to home' in dt
              and 'Carols, a sausage sizzle' in dt and 'Tip: Bring a rug.' in dt, 'the sheet has the tags, where, travel, why and tip')
        check(a.evaluate("document.activeElement && document.activeElement.closest('.dialog') !== null && document.activeElement.getAttribute('data-act') === 'outgo'"),
              "focus moves into the sheet, on Let's go")
        maps = dlg.locator('a', has_text='Map').get_attribute('href')
        check(maps == 'https://www.google.com/maps/search/?api=1&query=Riverside%20Park%20NSW', 'Map opens Google Maps: ' + str(maps))
        check(dlg.locator('a', has_text='Details').get_attribute('href') == 'https://example.org/carols', "Details opens the organiser's page")
        check(dlg.locator('.op-pos').inner_text() == f'1 of {len(order)}' and dlg.locator('[data-act="outstep"][data-arg="-1"]').is_disabled(), 'it says where you are in the list: 1 of ' + str(len(order)))
        a.screenshot(path=str(SHOTS / 'out2-sheet.png'))
        act(a, 'outstep', '1', wait=250)
        dlg = a.locator('.dialog')
        nk = order[1]
        check(dlg.locator('h2').inner_text() == next(x['title'] for x in live() if x['key'] == nk) and dlg.locator('.op-pos').inner_text() == f'2 of {len(order)}'
              and a.evaluate("document.activeElement && document.activeElement.getAttribute('data-act') === 'outstep'"), 'Next steps to the next pick in the list, focus stays on Next')
        while dlg.locator('h2').inner_text() != 'Twilight market':
            act(a, 'outstep', '1', wait=150)
        mt = dlg.inner_text()
        check(dlg.locator('.op-when').inner_text() == fmt(day(3)) and dlg.locator('.op-sub').inner_text() == '4pm to 9pm' and '$5 entry' in mt and 'About 40 min by public transport' in mt
              and 'Secret Sydney called it' in mt and dlg.locator('.op-buzz a').get_attribute('href') == 'https://secretsydney.com/twilight-market', 'the buzz and its source, the price and travel')
        act(a, 'outstep', '-1', wait=200)
        check(dlg.locator('h2').inner_text() != 'Twilight market', 'Previous steps back')
        a.keyboard.press('Escape'); a.wait_for_timeout(200)
        check(a.locator('.dialog').count() == 0, 'Escape closes the sheet')
        dlg = sheet(a, M2 + ':expo')
        check('Newer copy from next month.' in dlg.inner_text() and dlg.locator('.op-when').inner_text() == 'Till ' + fmt(day(2))
              and dlg.locator('.op-sub').inner_text() == fmt(day(-10)) + ' to ' + fmt(day(2)), "the sheet has next month's copy, and says when it ends")
        close(a)
        dlg = sheet(a, M + ':xss')
        check(a.evaluate('window.__xss') is None and dlg.locator('img').count() == 0 and dlg.locator('a[href^="javascript"]').count() == 0
              and dlg.locator('a', has_text='Details').count() == 0 and '<b>Where</b>' in dlg.inner_text() and dlg.locator('.op-tag').count() == 0,
              'nothing from the file runs in the sheet: a bad link is dropped, an unknown kind left off')
        close(a)
        if day(20)[:7] == M:
            dlg = sheet(a, M + ':gala')
            check('Date to be confirmed' in dlg.inner_text(), 'an unconfirmed date says so')
            close(a)

        # ---------- the closed sections ----------
        act(a, 'outmore', 'plans')
        plans = a.locator('#outMoreB-plans').inner_text()
        check(a.locator('[data-act="outmore"][data-arg="plans"]').get_attribute('aria-expanded') == 'true' and 'Market then film' in plans and '<script>x</script>' in plans, 'plans for a night out open, as text')
        act(a, 'outmore', 'notes')
        check('The counter case' in a.locator('#outMoreB-notes').inner_text(), 'notes before you go')
        act(a, 'outmore', 'finds')
        finds = a.locator('#outFinds li').all_inner_texts()
        check(len(finds) == 5 and 'Christmas markets to visit' in finds[0] and not any('Not from the two sites' in f or 'Too old' in f for f in finds),
              'fresh finds: five, the festive one first, only from the two sites, only the last fortnight: ' + str([f.split('\n')[1] if '\n' in f else f for f in finds]))
        act(a, 'outfinds')
        check(a.locator('#outFinds li').count() == 8, 'and the rest on request')
        act(a, 'outmore', 'plans'); act(a, 'outmore', 'notes'); act(a, 'outmore', 'finds')
        check(a.locator('.out-more-b:not([hidden])').count() == 0, 'and they close again')

        # ---------- filters and days ----------
        for f in ['top', 'free', 'near']:
            act(a, 'outf', f)
            _, n2, s2 = scope(M, f=f)
            check(titles(a) == [x['title'] for x in n2 + s2], f'filter {f}: ' + str(titles(a)))
        act(a, 'outf', 'going')
        check('Nothing picked yet' in a.locator('#app').inner_text(), 'Going, before anyone has picked')
        act(a, 'outf', 'all')
        act(a, 'outday', day(3), wait=300)
        sc3, n3, s3 = scope(M, day(3))
        check(titles(a) == [x['title'] for x in n3 + s3] and a.locator('.out-dh').all_inner_texts() == heads(n3, s3)
              and a.locator(f'.out-dchip[data-arg="{day(3)}"]').get_attribute('aria-pressed') == 'true'
              and a.locator('[data-act="outf"][data-arg="all"] .n').inner_text() == str(len(sc3)), 'tapping a day shows just that day: ' + str(titles(a)))
        check(a.evaluate(f"() => {{ const s = document.querySelector('.out-days'), c = s.querySelector('[data-arg=\"{day(3)}\"]'); return c.offsetLeft >= s.scrollLeft && c.offsetLeft + c.offsetWidth <= s.scrollLeft + s.clientWidth; }}"),
              'the chosen day stays in view')
        a.screenshot(path=str(SHOTS / 'out2-day.png'))
        dlg = sheet(a, M + ':market')
        check(dlg.locator('.op-pos').inner_text() == f'1 of {len(n3) + len(s3)}', 'the sheet steps through the day as it shows')
        close(a)
        act(a, 'outf', 'near')
        check('Nothing on ' + fmt(day(3)) + ' in near home' in a.locator('.out-none').inner_text() and a.locator('.out-none [data-act="outday"][data-arg="all"]').count() == 1
              and a.locator('.out-none [data-act="outf"][data-arg="all"]').count() == 1, 'a day and a filter together, with a way back when there\'s nothing')
        act(a, 'outf', 'all')
        last_chip = a.locator('.out-dchip').last
        last_chip.scroll_into_view_if_needed()
        act(a, 'outday', 'all', wait=300)
        check(len(titles(a)) == len(nights + spans), 'All shows every day again')
        act(a, 'outmonth', M2, wait=300)
        scj, nj, sj = scope(M2)
        first_day = a.locator('.out-dchip').nth(1)
        check(a.locator('.out-strip').inner_text().strip() == f'{len(scj)} picks in {month_name(M2)}' and first_day.get_attribute('data-arg') == M2 + '-01'
              and 'Summer jazz' in titles(a) and titles(a) == [x['title'] for x in nj + sj], 'next month starts from the 1st, with its own picks: ' + str(titles(a)))
        jz = a.locator(f'.out-row[data-arg="{M2}:jazz"]').inner_text().split('\n')
        check(jz[:3] == ['7pm', 'Summer jazz', 'The Lawn · $25 · 30 min drive'], 'a priced pick shows its price: ' + str(jz))
        act(a, 'go', 'home', wait=200); act(a, 'go', 'out', wait=400)
        check(a.locator(f'.out-months [data-arg="{M2}"]').get_attribute('aria-pressed') == 'true', 'the month you picked is remembered')
        act(a, 'outmonth', M, wait=300)

        # ---------- going, shared, from the sheet ----------
        dlg = sheet(a, M + ':tonight')
        act(a, 'outgo', M + ':tonight', wait=400)
        g = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))['hh/settings'].get('going') or {}
        check(g.get(M + ':tonight', {}).get('who') == ['a'] and g[M + ':tonight'].get('date') == day(0) and g[M + ':tonight'].get('title') == 'Carols by the river',
              'Let\'s go saves who, the night and the title: ' + json.dumps(g)[:200])
        go_btn = dlg.locator('[data-act="outgo"]')
        check(go_btn.get_attribute('aria-pressed') == 'true' and go_btn.inner_text().strip() == 'Going' and "You're going" in dlg.inner_text()
              and a.evaluate("document.activeElement && document.activeElement.getAttribute('data-act') === 'outgo'"), 'the sheet says Going, and keeps focus on the button')
        close(a)
        row = a.locator(f'.out-row[data-arg="{M}:tonight"]')
        check('is-going' in row.get_attribute('class') and row.locator('.out-going .ic').count() == 1 and row.locator('.out-going .av').count() == 1
              and a.locator('.out-strip').inner_text().strip().endswith('· 1 going'), 'the row gets a heart and your face, the strip counts it')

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
        check('1' in b.locator('[data-act="outf"][data-arg="going"]').inner_text(), 'Going counts it')
        bd = sheet(b, M + ':tonight')
        check("Robin's keen" in bd.inner_text() and bd.locator('[data-act="outgo"]').get_attribute('aria-pressed') == 'false', "and Jules sees Robin's keen")
        act(b, 'outgo', M + ':tonight', wait=500)
        check("You're both going" in bd.inner_text(), 'Jules is going too')
        close(b)
        check(b.locator(f'.out-row[data-arg="{M}:tonight"] .out-going .av').count() == 2, 'two faces on the row')
        a.wait_for_timeout(500)
        ad = sheet(a, M + ':tonight')
        check("You're both going" in ad.inner_text(), "and Robin's phone shows you're both going")
        close(a)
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
        sheet(a, M + ':tonight')
        act(a, 'outgo', M + ':tonight', wait=400)
        close(a)
        g = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))['hh/settings']['going']
        check(g[M + ':tonight']['who'] == ['b'], 'tapping again takes you off: ' + json.dumps(g[M + ':tonight']))
        b.wait_for_timeout(500)
        sheet(b, M + ':tonight')
        act(b, 'outgo', M + ':tonight', wait=500)
        close(b)
        g = json.loads(b.evaluate("localStorage.getItem('__fbdb')"))['hh/settings']['going']
        check(g[M + ':tonight'] is None, 'with neither going, it is cleared')
        check(b.locator('.out-row.is-going').count() == 0, 'and the row is back to normal')

        # ---------- add to calendar, from the sheet ----------
        sheet(a, M + ':tonight')
        act(a, 'outcal', M + ':tonight', wait=300)
        check('Add to calendar' in a.locator('.dialog').inner_text() and 'Carols by the river' in a.locator('.dialog').inner_text(), 'Calendar in the sheet asks which calendar')
        close(a, wait=250)
        check(a.locator('.dialog .op h2').inner_text() == 'Carols by the river', 'Not now goes back to the sheet')
        act(a, 'outcal', M + ':tonight', wait=300)
        with a.expect_download() as dl:
            act(a, 'outics', M + ':tonight', wait=300)
        ics = a.evaluate('window.__lastIcs')
        ymd = TODAY.strftime('%Y%m%d')
        check(dl.value.suggested_filename == 'Carols-by-the-river.ics' and 'DTSTART:%sT180000' % ymd in ics and 'DTEND:%sT213000' % ymd in ics
              and 'SUMMARY:Carols by the river' in ics and 'LOCATION:Riverside Park' in ics and 'URL:https://example.org/carols' in ics and ics.count('\r\n') > 8,
              'Apple Calendar gets a calendar file for the night, 6pm to 9.30pm: ' + dl.value.suggested_filename)
        check(a.locator('.dialog .op h2').count() == 1, 'and you\'re back on the pick')
        close(a)
        check(a.locator('.dialog').count() == 0, 'Close closes it')
        sheet(a, M2 + ':expo')
        act(a, 'outcal', M2 + ':expo', wait=300)
        with a.expect_download():
            act(a, 'outics', M2 + ':expo', wait=300)
        ics = a.evaluate('window.__lastIcs')
        check('DTSTART;VALUE=DATE:%s' % day(-10).replace('-', '') in ics and 'DTEND;VALUE=DATE:%s' % day(3).replace('-', '') in ics, 'something on for weeks is all-day, to the day after it ends')
        close(a)
        sheet(a, M + ':market')
        act(a, 'outcal', M + ':market', wait=300)
        act(a, 'outgcal', M + ':market', wait=300)
        opened = a.evaluate('window.__opened || []')
        d3 = day(3).replace('-', '')
        check(len(opened) == 1 and opened[0].startswith('https://calendar.google.com/calendar/render?action=TEMPLATE&text=Twilight%20market')
              and ('dates=%sT160000/%sT210000' % (d3, d3)) in opened[0] and 'ctz=Australia%2FSydney' in opened[0], 'Google Calendar opens with the time: ' + (opened[0][:140] if opened else 'none'))
        close(a)

        # ---------- offline: the last copy ----------
        n_all = len(nights + spans)
        state['picks'] = 0
        a.reload(); a.wait_for_timeout(800)
        act(a, 'go', 'out', wait=600)
        check(a.locator('.out-row').count() == n_all, "offline, it shows the last picks it had")
        a.evaluate("() => { localStorage.removeItem('hh.picks'); }")
        a.reload(); a.wait_for_timeout(800)
        act(a, 'go', 'out', wait=900)
        check('couldn' in a.locator('#outEmpty').inner_text() and a.locator('[data-act="outreload"]').count() == 1, 'with nothing kept and no connection, it says so with Try again')
        state['picks'] = 200
        act(a, 'outreload', wait=900)
        check(a.locator('.out-row').count() == n_all, 'Try again brings them in')

        # ---------- members get Let's go ----------
        sheet(a, M + ':film' if day(9)[:7] == M else M + ':tonight')
        check(a.locator('.dialog [data-act="outgo"]').count() == 1, "Let's go in the sheet for a member")
        close(a)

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
            card = a.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--card').trim()")
            check(ground.upper() == '#102C1F' and card.upper() == '#173D2B' and add == 'rgb(210, 71, 58)', 'Christmas colours: pine cards on a dark pine ground, a cranberry + (' + ground + ', ' + card + ', ' + add + ')')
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
