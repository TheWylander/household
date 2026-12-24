"""Our year: a look back at a finished year, told a slide at a time. All January, Home has a card for last year's story
under its main card (gone in February); after that, Insights' Year view has a way in for any finished year. The story
fills the screen, one colour from the scheme per slide (never Christmas), and goes on with a tap on the right two-thirds,
back with the left third, by swiping, or with the arrow keys. The X and Escape close it. A slide with nothing to say
is left out. Screenshots of every slide at 390 x 844 go to shots/story-NN.png."""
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
PORT = 8830 + int(__import__('os').environ.get('HH_PORT_SHIFT', '0'))
BASE = f'http://127.0.0.1:{PORT}/pwa/site/index.html'
TEST_CONFIG = "window.HH_FIREBASE = { apiKey: 'test-key', authDomain: 'test-project.firebaseapp.com', projectId: 'test-project', appId: '1:1:web:1' };"
FONT_CSS = (
    "@font-face{font-family:'Figtree';font-style:normal;font-weight:300 900;src:url(http://127.0.0.1:%d/test/fonts/figtree.woff2) format('woff2')}"
    "@font-face{font-family:'Bricolage Grotesque';font-style:normal;font-weight:200 800;src:url(http://127.0.0.1:%d/test/fonts/bricolage.woff2) format('woff2')}" % (PORT, PORT)
)
SYD = ZoneInfo('Australia/Sydney')
TODAY = datetime.now(SYD).date()
failures, problems = [], []

# 2026, by month, category, place, day and who paid (a is Robin, b is Jules; the card is Jules's and earns Qantas Points)
Y26 = [  # date, title, cents, category, payer, on the card
    ('2026-01-10', 'Woolworths', 12000, 'Groceries', 'a', False),
    ('2026-02-07', 'Woolworths', 8000, 'Groceries', 'b', True),
    ('2026-03-14', 'Woolworths', 15000, 'Groceries', 'b', True),
    ('2026-03-20', 'Ito', 21000, 'Eating out', 'a', False),
    ('2026-03-28', 'Harris Farm', 6000, 'Groceries', 'a', False),
    ('2026-06-06', 'Woolworths', 9500, 'Groceries', 'a', False),
    ('2026-08-12', 'Bunnings', 4500, 'Home', 'b', True),
    ('2026-10-03', 'Ito', 18000, 'Eating out', 'b', True),
    ('2026-11-18', 'Opal top up', 5000, 'Transport', 'a', False),
]
# 2025: no place twice and nothing on the card, so no place or points slide
Y25 = [('2025-05-03', 'Bakery', 2000, 'Eating out', 'a', False), ('2025-09-10', 'Petrol', 6000, 'Transport', 'b', False)]


def jround(x):
    return math.floor(x + 0.5)


def money(c):
    return '$' + f'{jround(c / 100):,}'


def expected(rows, year):
    """The same sums as Insights' Year view, done again here from the seeded spends."""
    total = sum(r[2] for r in rows)
    months = [0] * 12
    counts = [0] * 12
    for r in rows:
        m = int(r[0][5:7]) - 1
        months[m] += r[2]
        counts[m] += 1
    bm = max(range(12), key=lambda i: (months[i], -i))
    cats = {}
    for r in rows:
        cats[r[3]] = cats.get(r[3], 0) + r[2]
    topc = sorted(cats, key=lambda c: -cats[c])[0]
    first = min(date.fromisoformat(r[0]) for r in rows)
    end = date(year, 12, 31)
    occ, tot = [0] * 7, [0] * 7
    d = first
    while d <= end:
        occ[d.weekday()] += 1
        d += timedelta(days=1)
    for r in rows:
        tot[date.fromisoformat(r[0]).weekday()] += r[2]
    avg = [jround(t / o) if o else 0 for t, o in zip(tot, occ)]
    top = avg.index(max(avg))
    days = sum(occ)
    x = jround(avg[top] / (total / days) * 10) / 10
    paid = {'a': sum(r[2] for r in rows if r[4] == 'a'), 'b': sum(r[2] for r in rows if r[4] == 'b')}
    return {'total': total, 'n': len(rows), 'bm': bm, 'bmTotal': months[bm], 'bmN': counts[bm], 'cat': topc, 'catPc': jround(cats[topc] / total * 100), 'catAmt': cats[topc],
            'day': top, 'dayAvg': avg[top], 'dayX': x, 'paid': paid, 'pc': {k: jround(v / total * 100) for k, v in paid.items()}}


E26 = expected(Y26, 2026)
WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']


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


def state(page):
    return page.evaluate(STATE)


def tap(page, side):
    vw = page.viewport_size
    page.touchscreen.tap(vw['width'] * (0.15 if side == 'left' else 0.8), vw['height'] * 0.55)
    page.wait_for_timeout(200)


def swipe(page, dx):
    page.evaluate("""(dx) => { const z = document.querySelector('.ys-next'), y = 420, x0 = 220;
      const ev = (type, x) => z.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true }));
      ev('pointerdown', x0); ev('pointerup', x0 + dx); }""", dx)
    page.wait_for_timeout(200)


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
            act(a, 'add')
        else:
            act(a, 'add')
        for k in ['4', '2']:
            act(a, 'key', k, wait=80)
        a.fill('#addTitle', 'Pattern'); act(a, 'saveadd', wait=500)
        db = json.loads(a.evaluate("localStorage.getItem('__fbdb')"))
        tpl = list(db[[k for k in db if k.startswith('months/')][0]]['entries'].values())[0]
        for k in [k for k in db if k.startswith('months/')]:
            del db[k]
        n = 0
        for row in Y26 + Y25:
            d, title, cents, cat, payer, on_card = row
            n += 1
            e = dict(tpl, id='s' + str(n), date=d, title=title, amount=cents, category=cat, payer=payer, onCard=on_card, raw=None, key=None, createdAt=1000 + n,
                     paid={'a': cents if payer == 'a' else 0, 'b': cents if payer == 'b' else 0}, owed={'a': cents // 2, 'b': cents - cents // 2})
            key = 'months/' + d[:7]
            db.setdefault(key, {'month': d[:7], 'entries': {}})['entries'][e['id']] = e
        db['hh/settings']['card'] = dict(db['hh/settings'].get('card') or {}, holder='b', earns='qantas', none=False, bank='Westpac')
        a.evaluate("(d) => localStorage.setItem('__fbdb', JSON.stringify(d))", db)
        a.reload(); a.wait_for_timeout(900); no_news(a)

        # ---------- December: this year's story so far, on Home and in Insights ----------
        hd = a.locator('.hl-story')
        check(hd.count() == 1 and hd.get_attribute('data-arg') == '2026' and 'Our 2026 so far' in hd.inner_text(), 'in December, Home has "Our 2026 so far": ' + (hd.inner_text().replace('\n', ' | ') if hd.count() else 'none'))
        act(a, 'go', 'insights', wait=300); run(a, 'insmode', 'year', wait=400)
        cy = a.locator('.ys-card[data-act="yearstory"][data-arg="2026"]')
        check(cy.count() == 1 and 'Our 2026 so far' in cy.inner_text(), "and Insights' Year view has it for 2026 so far")
        run(a, 'insyear', '-1', wait=400)
        card25 = a.locator('.ys-card[data-act="yearstory"][data-arg="2025"]')
        check(card25.count() == 1 and 'Our 2025' in card25.inner_text(), 'a finished year (2025) has its way in: ' + (card25.inner_text().replace('\n', ' | ') if card25.count() else ''))
        run(a, 'yearstory', '2026', wait=400)
        s = state(a)
        check(s is not None and s['slide'] == 'cover' and s['title'] == 'Our 2026' and a.evaluate("document.documentElement.classList.contains('xmas')") and s['bg'] == 'rgb(47, 87, 164)',
              'the yearstory action opens it now, in the normal Warm colours even in December: ' + json.dumps(s and {k: s[k] for k in ('slide', 'title', 'bg')}))
        a.keyboard.press('Escape'); a.wait_for_timeout(200)
        run(a, 'yearstory', '2024', wait=300)
        check(a.locator('.ystory').count() == 0, 'a year with no spends has no story')

        # ---------- a year with less to say: 2025 has no place twice and nothing on the card ----------
        act(a, 'yearstory', '2025', wait=400)
        seen = []
        for _ in range(10):
            s = state(a)
            seen.append(s['slide'])
            if s['slide'] == 'end':
                break
            a.keyboard.press('ArrowRight'); a.wait_for_timeout(120)
        check(seen == ['cover', 'month', 'cat', 'day', 'who', 'end'] and s['bars'] == 6, 'slides with nothing to say are left out (no place, no points): ' + str(seen))
        a.keyboard.press('Escape'); a.wait_for_timeout(200)
        check(a.locator('.ystory').count() == 0 and a.evaluate("document.activeElement && document.activeElement.dataset.act === 'yearstory'"),
              'Escape closes it, back on the card it was opened from')

        # ---------- January ----------
        ctx.clock.set_fixed_time(datetime(2027, 1, 2, 10, 0, tzinfo=SYD))
        a.reload(); a.wait_for_timeout(900); no_news(a)
        act(a, 'go', 'home', wait=400)
        home = a.locator('.hl-story')
        order = a.evaluate("() => [...document.querySelectorAll('main > *')].map((x) => x.id || x.className.split(' ').slice(0, 4).join('.'))")
        check(not a.evaluate("document.documentElement.classList.contains('xmas')") and home.count() == 1 and home.locator('.row-t').inner_text() == 'Our 2026 is ready',
              'on 2 January, Home has "Our 2026 is ready": ' + (home.inner_text().replace('\n', ' | ') if home.count() else 'none'))
        hi = order.index('homeHero') if 'homeHero' in order else -9
        check(hi >= 0 and 'owe' in order[hi + 1] and 'home-list' in order[hi + 2] and a.locator('.home-list .hl-story').count() == 1, 'in the list under who owes who: ' + str(order[:6]))
        low = a.evaluate(CONTRAST.replace('.ystory *', '.hl-story *'))
        check(low['n'] >= 2 and not low['low'], 'the Home card reads: ' + '; '.join(low['low']))
        home.screenshot(path=str(SHOTS / 'story-home-card.png'))
        a.screenshot(path=str(SHOTS / 'story-home.png'))

        home.click(); a.wait_for_timeout(400)
        s = state(a)
        check(s is not None and s['slide'] == 'cover' and a.evaluate("document.activeElement && document.activeElement.classList.contains('ys-next')"),
              'the card opens the story, with Next ready for the keyboard')
        check(a.evaluate("document.querySelector('main.main').inert") and a.locator('.ystory[role="dialog"][aria-modal="true"]').count() == 1,
              'it is a modal dialog with the page behind out of reach')

        # every slide in turn, by tapping the right of the screen
        want = ['cover', 'month', 'cat', 'place', 'day', 'who', 'points', 'end']
        slides, colours = [], []
        for i in range(len(want)):
            s = state(a)
            slides.append(s)
            colours.append(s['bg'])
            a.wait_for_timeout(100)
            a.screenshot(path=str(SHOTS / f'story-{i + 1:02d}.png'))
            c = a.evaluate(CONTRAST)
            check(c['n'] >= 2 and not c['low'], f'slide {i + 1} ({s["slide"]}): every word at 4.5:1 or more ({c["n"]} checked): ' + '; '.join(c['low']))
            fit = a.evaluate(FIT)
            check(not fit, f'slide {i + 1} ({s["slide"]}) fits 390 x 844: ' + '; '.join(fit[:4]))
            check(s['bars'] == len(want) and s['lit'] == i + 1 and s['label'] == s['title'], f'slide {i + 1}: progress shows {i + 1} of {len(want)}, and it is named by its heading')
            if i < len(want) - 1:
                tap(a, 'right')
        check([x['slide'] for x in slides] == want, 'all eight slides, in order: ' + str([x['slide'] for x in slides]))
        check(all(colours[i] != colours[i + 1] for i in range(len(colours) - 1)) and len(set(colours)) == 4, 'each slide a different colour from the one before, all four used: ' + str(colours))
        text = ' '.join(x['text'] for x in slides)
        check('\u2014' not in text and '\u2013' not in text, 'no long dashes in the words')

        by = {x['slide']: x for x in slides}
        c = by['cover']
        check(c['title'] == 'Our 2026' and c['kick'] == 'Robin and Jules' and c['big'] == money(E26['total']) and c['sub'] == f'shared across {E26["n"]} spends',
              'cover: the year, the two of you, the total and the count: ' + ' | '.join([c['kick'], c['title'], c['big'], c['sub']]))
        m = by['month']
        check(m['title'] == MONTHS[E26['bm']] and m['big'] == money(E26['bmTotal']) and m['sub'] == f'across {E26["bmN"]} spends' and len(m['strip']) == 12 and m['strip'].index(True) == E26['bm'] and m['strip'].count(True) == 1,
              'biggest month, picked out in a strip of twelve: ' + ' | '.join([m['title'], m['big'], m['sub']]))
        k = by['cat']
        check(k['title'] == E26['cat'] and k['big'] == f'{E26["catPc"]}%' and k['sub'] == money(E26['catAmt']) + ' of everything you shared',
              'top category and its share: ' + ' | '.join([k['title'], k['big'], k['sub']]))
        pl = by['place']
        check(pl['title'] == 'Woolworths' and pl['big'] == '4 times' and pl['sub'] == money(12000 + 8000 + 15000 + 9500) + ' all up', 'the place you went most: ' + ' | '.join([pl['title'], pl['big'], pl['sub']]))
        dy = by['day']
        check(dy['title'] == WEEK[E26['day']] + 's' and dy['big'] == f'{E26["dayX"]:g}×' and dy['sub'] == f"a usual day's spending, about {money(E26['dayAvg'])} on an average {WEEK[E26['day']]}",
              'busiest day of the week: ' + ' | '.join([dy['title'], dy['big'], dy['sub']]))
        w = by['who']
        check(w['who'] == [f'Robin {money(E26["paid"]["a"])} {E26["pc"]["a"]}%', f'Jules {money(E26["paid"]["b"])} {E26["pc"]["b"]}%'] and w['title'] == 'A team effort',
              'who paid, each with their share: ' + str(w['who']))
        pt = by['points']
        check(pt['kick'] == "On Jules's card" and pt['title'] == 'Qantas points' and pt['big'] == '274' and pt['sub'].startswith('earned on ' + money(8000 + 15000 + 4500 + 18000)),
              'points on the card: ' + ' | '.join([pt['kick'], pt['title'], pt['big'], pt['sub']]))
        en = by['end']
        check(en['title'] == "Here's to 2027" and en['sub'] and a.locator('.ystory .ys-done').count() == 1, 'the closing slide: ' + en['title'] + ' | ' + en['sub'])

        # back and forth: the left third, the keys, and swipes
        tap(a, 'left'); s1 = state(a)['slide']
        a.keyboard.press('ArrowLeft'); a.wait_for_timeout(150); s2 = state(a)['slide']
        a.keyboard.press('ArrowRight'); a.wait_for_timeout(150); s3 = state(a)['slide']
        check([s1, s2, s3] == ['points', 'who', 'points'], 'the left third and the left arrow go back, the right arrow goes on: ' + str([s1, s2, s3]))
        swipe(a, 140); s4 = state(a)['slide']
        swipe(a, -140); s5 = state(a)['slide']
        check([s4, s5] == ['who', 'points'], 'a swipe right goes back, a swipe left goes on: ' + str([s4, s5]))
        a.evaluate("""() => { const z = document.querySelector('.ys-next'), ev = (t, x) => z.dispatchEvent(new PointerEvent(t, { pointerType: 'touch', isPrimary: true, clientX: x, clientY: 420, bubbles: true }));
          ev('pointerdown', 300); ev('pointerup', 120); document.querySelector('.ys-next').click(); }"""); a.wait_for_timeout(200)
        check(state(a)['slide'] == 'end', 'the tap that ends a swipe is not counted as a second step')
        a.keyboard.press('ArrowRight'); a.wait_for_timeout(400)
        check(state(a) and state(a)['slide'] == 'end', 'the right arrow stops at the last slide')
        tap(a, 'right')
        check(a.locator('.ystory').count() == 0, 'a tap past the last slide closes it')
        home.click(); a.wait_for_timeout(300)
        tap(a, 'left')
        check(state(a)['slide'] == 'cover', 'back on the first slide stays there')
        a.locator('.ys-close').click(); a.wait_for_timeout(250)
        check(a.locator('.ystory').count() == 0 and a.locator('.hl-story').count() == 1, 'the X closes it')

        # motion: the words rise in, unless reduced motion is asked for
        home.click(); a.wait_for_timeout(100)
        check(a.evaluate("getComputedStyle(document.querySelector('.ys-slide .ys-t')).animationName") == 'none', 'no slide animation with reduced motion')
        a.keyboard.press('Escape'); a.wait_for_timeout(150)
        a.emulate_media(reduced_motion='no-preference')
        home.click(); a.wait_for_timeout(50)
        tap(a, 'right')
        check(a.evaluate("getComputedStyle(document.querySelector('.ys-slide .ys-t')).animationName") == 'ysUp', 'and a gentle rise without it')
        a.keyboard.press('Escape'); a.wait_for_timeout(150)
        a.emulate_media(reduced_motion='reduce')

        # 320 wide, on a short screen too
        for vw, vh in [(320, 568), (320, 700)]:
            a.set_viewport_size({'width': vw, 'height': vh}); a.wait_for_timeout(250)
            check(a.evaluate("document.documentElement.scrollWidth <= innerWidth"), f'Home with the card fits {vw} wide')
            home.click(); a.wait_for_timeout(300)
            for i in range(len(want)):
                fit = a.evaluate(FIT)
                check(not fit, f'{vw} x {vh}, slide {i + 1}: fits: ' + '; '.join(fit[:4]))
                c = a.evaluate(CONTRAST)
                if c['low']:
                    check(False, f'{vw} x {vh}, slide {i + 1}: contrast ' + '; '.join(c['low']))
                if vh == 568:
                    a.screenshot(path=str(SHOTS / f'story-320-{i + 1:02d}.png'))
                if i < len(want) - 1:
                    a.keyboard.press('ArrowRight'); a.wait_for_timeout(100)
            a.keyboard.press('Escape'); a.wait_for_timeout(150)
        a.set_viewport_size({'width': 390, 'height': 844}); a.wait_for_timeout(200)
        # with the keyboard, the focused zone shows a small arrow low in its corner
        home.click(); a.wait_for_timeout(200)
        a.keyboard.press('ArrowRight'); a.wait_for_timeout(150); a.keyboard.press('Tab'); a.keyboard.press('Shift+Tab'); a.wait_for_timeout(150)
        cue = a.evaluate("() => { const c = document.querySelector('.ys-next .ys-cue'); return c ? getComputedStyle(c).display : null; }")
        check(cue == 'grid' and not a.evaluate(FIT), 'keyboard focus shows a small arrow, clear of the words: ' + str(cue))
        a.screenshot(path=str(SHOTS / 'story-keyboard.png'))
        a.keyboard.press('Escape'); a.wait_for_timeout(150)

        # ---------- February: off Home, in Insights ----------
        ctx.clock.set_fixed_time(datetime(2027, 2, 2, 10, 0, tzinfo=SYD))
        a.reload(); a.wait_for_timeout(900); no_news(a)
        act(a, 'go', 'home', wait=300)
        check(a.locator('#homeHero').count() == 1 and a.locator('.hl-story').count() == 0, 'gone from Home in February')
        act(a, 'go', 'insights', wait=300); run(a, 'insmode', 'year', wait=400)
        check(a.locator('[data-act="yearstory"]').count() == 0, 'not on 2027, which has only just begun')
        run(a, 'insyear', '-1', wait=400)
        link = a.locator('.ys-card[data-act="yearstory"][data-arg="2026"]')
        check(link.count() == 1 and link.locator('.row-t').inner_text() == 'Our 2026', "Insights' Year view for 2026 has Our 2026")
        a.screenshot(path=str(SHOTS / 'story-insights.png'))
        link.click(); a.wait_for_timeout(300)
        check(state(a) and state(a)['title'] == 'Our 2026', 'which opens the story')
        a.keyboard.press('Escape'); a.wait_for_timeout(200)
        check(a.locator('.ystory').count() == 0 and a.evaluate("document.activeElement && document.activeElement.dataset.arg === '2026'"), 'and closes back to it')
        browser.close()
finally:
    server.terminate()

for x in problems:
    print('PROBLEM', x)
print(f'\n{len(failures)} failed' if failures or problems else '\nall passed')
sys.exit(1 if failures or problems else 0)
