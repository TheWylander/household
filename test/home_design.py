"""Home and the opening screen as drawn on the Christmas design canvas: the greeting with the countdown, the green
budget card with lights, the one-line balance, the cranberry Out and about card, the short Insights section with its
link up top and coloured bars, and the opening screen's star and photo. The same layout without the Christmas dress
in January."""
import base64
import io
import json
import pathlib
import subprocess
import sys
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'shots'
SHOTS.mkdir(exist_ok=True)
PORT = 8700 + int(__import__('os').environ.get('HH_PORT_SHIFT', '0'))
BASE = f'http://127.0.0.1:{PORT}/pwa/site/index.html'
TEST_CONFIG = "window.HH_FIREBASE = { apiKey: 'test-key', authDomain: 'test-project.firebaseapp.com', projectId: 'test-project', appId: '1:1:web:1' };"
FONT_CSS = (
    "@font-face{font-family:'Figtree';font-style:normal;font-weight:300 900;src:url(http://127.0.0.1:%d/test/fonts/figtree.woff2) format('woff2')}"
    "@font-face{font-family:'Bricolage Grotesque';font-style:normal;font-weight:200 800;src:url(http://127.0.0.1:%d/test/fonts/bricolage.woff2) format('woff2')}" % (PORT, PORT)
)
TODAY = datetime.now(ZoneInfo('Australia/Sydney')).date()
XMAS = TODAY.month == 12
PICKS_URL = 'https://picks.test/picks.json'
STUB = """
  window.HH_PICKS_URL = '%s'; window.HH_EVENTS_URL = 'https://events.test/events.json'; window.HH_CUTOUT = () => null; window.HH_FACE = () => [];
  (() => {
    if (localStorage.getItem('__holdAuth') !== '1' || !window.firebase) return;
    const a = window.firebase.auth(), on = a.onAuthStateChanged;
    a.onAuthStateChanged = (cb) => on.call(a, (u) => { window.__release = () => cb(u); });
  })();
""" % PICKS_URL
PICKS = {'v': 1, 'updated': TODAY.isoformat(), 'next': (TODAY + timedelta(days=16)).isoformat(), 'months': [
    {'month': TODAY.strftime('%Y-%m'), 'lede': 'Festive picks.', 'plans': [], 'notes': [],
     'items': [{'id': 'film', 'title': 'Film in the park', 'kind': 'film', 'date': (TODAY + timedelta(days=1)).isoformat(), 'start': '18:00', 'where': 'The Park',
                'cost': 'Free', 'free': True, 'near': True, 'top': True, 'url': 'https://example.org/film'}]}]}
failures, problems = [], []


def check(cond, msg):
    print(('ok   ' if cond else 'FAIL ') + msg)
    if not cond:
        failures.append(msg)


def act(page, a, arg=None, wait=200):
    page.locator(f'[data-act="{a}"]' + (f'[data-arg="{arg}"]' if arg is not None else '')).first.click()
    page.wait_for_timeout(wait)


def photo():
    im = Image.new('RGB', (192, 192), (238, 214, 190))
    d = ImageDraw.Draw(im)
    d.ellipse([22, 128, 170, 250], fill=(60, 128, 90)); d.ellipse([58, 22, 134, 112], fill=(30, 26, 22)); d.ellipse([64, 34, 128, 116], fill=(232, 190, 158))
    b = io.BytesIO(); im.save(b, 'JPEG', quality=80)
    return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()


def style(page, sel, prop):
    return page.evaluate("([s, p]) => { const e = document.querySelector(s); return e ? getComputedStyle(e)[p] : null; }", [sel, prop])


def home_checks(a, xmas, tag):
    act(a, 'go', 'home', wait=500)
    eb = a.locator('.home-top .eyebrow')
    check(eb.locator('.hi').inner_text().startswith('Hi Robin') and style(a, '.home-top .eyebrow .hi', 'color') == ('rgb(243, 215, 182)' if xmas else style(a, '.k', 'color')),
          tag + (': the greeting in soft cream on the maroon' if xmas else ': the greeting in the quiet ink colour'))
    if xmas:
        check(eb.locator('.xmas-cd svg').count() == 1 and 'till Christmas' in eb.inner_text() or 'Merry Christmas' in eb.inner_text() or 'New Year' in eb.inner_text(),
              tag + ': then a star and the countdown in cranberry: ' + eb.inner_text())
    else:
        check(eb.locator('.xmas-cd').count() == 0 and '·' not in eb.inner_text(), tag + ': no countdown')
    hero = a.locator('#homeHero')
    check(hero.count() == 1 and style(a, '#homeHero .hero-v', 'fontSize') == '52px', tag + ': the budget card, its figure at 52px')
    check((hero.locator('.lights').count() == 1) == xmas and (hero.locator('.blob').count() == 0) == xmas, tag + ': lights in December, the blob otherwise')
    bal = a.locator('.card.bal.slim')
    print('   bal text:', repr(bal.inner_text()))
    check(bal.count() == 1 and ' '.join(bal.inner_text().split()) == 'Between you two All square' and style(a, '.card.bal.slim', 'display') == 'flex'
          and abs(bal.bounding_box()['height'] - 50) < 12, tag + ': all square on one slim line: ' + str(bal.bounding_box()['height'] if bal.count() else ''))
    out = a.locator('.out-home')
    check(out.count() == 1 and 'Film in the park' in out.inner_text() and out.locator('.out-home-ic svg').count() == 1
          and (('xmas' in (out.get_attribute('class') or '')) == xmas), tag + ': the Out and about card with its icon tile')
    ins = a.locator('#homeIns')
    check(ins.locator('.card-head h2').inner_text() == 'This month' and ins.locator('.home-soon').count() == 1 and ins.locator('.card-head [data-arg="insights"]').inner_text() == 'See all insights'
          and 'bold' in (ins.get_attribute('class') or ''), tag + ': This month (Insights and Coming up) with See all insights up top, in an outlined card')
    bars = a.evaluate("() => [...document.querySelectorAll('#homeIns .hi-bar i')].map((i) => getComputedStyle(i).backgroundColor)")
    want = [style(a, '.sticker', 'backgroundColor')]
    check(len(bars) >= 3 and len(set(bars[:3])) == 3, tag + ': three bars in three colours: ' + str(bars))
    order = a.evaluate("() => [...document.querySelectorAll('main > *')].map((x) => x.id || x.className.split(' ').slice(0, 3).join('.'))")
    idx = lambda f: next((i for i, x in enumerate(order) if f(x)), -1)
    check(-1 < idx(lambda x: x == 'homeHero') < idx(lambda x: 'bal' in x) < idx(lambda x: 'out-home' in x) < idx(lambda x: x == 'homeIns') and idx(lambda x: 'soon' in x) == -1,
          tag + ': in the design\'s order, budget, balance, Out and about, then This month with Coming up inside it: ' + str(order)[:200])
    over = a.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth")
    check(over, tag + ': nothing pokes out sideways')


server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        def context(jan=False, width=402):
            ctx = browser.new_context(reduced_motion='reduce', viewport={'width': width, 'height': 874}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                      locale='en-AU', timezone_id='Australia/Sydney', service_workers='block')
            if jan:
                ctx.clock.set_fixed_time(datetime(TODAY.year + (1 if TODAY.month == 12 else 0), 1, 9, 10, 0, tzinfo=ZoneInfo('Australia/Sydney')))
            ctx.add_init_script(path=str(ROOT / 'test' / 'firebase-mock.js'))
            ctx.add_init_script(STUB)
            ctx.route('**/firebase-config.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body=TEST_CONFIG))
            ctx.route('**/firebase-*-compat.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body='/* test double */'))
            ctx.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=FONT_CSS))
            ctx.route('https://fonts.gstatic.com/**', lambda r: r.abort())
            ctx.route('https://raw.githubusercontent.com/**', lambda r: r.abort())
            ctx.route('https://events.test/**', lambda r: r.abort())
            ctx.route(PICKS_URL, lambda r: r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(PICKS)))
            return ctx

        def setup(ctx, day=TODAY):
            a = ctx.new_page()
            a.on('pageerror', lambda e: problems.append(f'pageerror {e}'))
            a.goto(BASE); a.wait_for_timeout(400)
            a.evaluate("() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('__fbrules', JSON.stringify(['robin@example.com', 'jules@example.com'])); }")
            a.reload(); a.wait_for_timeout(600)
            if a.locator('[data-act="aumode"][data-arg="create"]').count():
                act(a, 'aumode', 'create')
            a.fill('#auemail', 'robin@example.com'); a.fill('#aupw', 'correct horse 1'); act(a, 'aucreate', wait=300)
            a.evaluate("(e) => window.__fbVerify(e)", 'robin@example.com'); act(a, 'auverified'); a.wait_for_load_state('load'); a.wait_for_timeout(700)
            a.fill('#sna', 'Robin'); a.fill('#snb', 'Jules'); a.locator('[data-act="sme"][data-arg="a"]').click(); act(a, 'snext')
            if a.locator('#sbudget').count():
                a.fill('#sbudget', '2000')
            act(a, 'snext'); act(a, 'sfinish', wait=500)
            # three categories this month, so the Insights section has bars
            a.evaluate("""(t) => { const d = JSON.parse(localStorage.getItem('__fbdb')), ym = t.slice(0, 7), key = 'months/' + ym;
              const e = (id, amt, cat) => ({ id, kind: 'expense', status: 'shared', date: t, title: cat, amount: amt, category: cat, payer: 'a', by: 'a', source: 'manual', split: { a: 50, b: 50 }, createdAt: Date.now() });
              d[key] = { month: ym, entries: { e1: e('e1', 31000, 'Groceries'), e2: e('e2', 19000, 'Eating out'), e3: e('e3', 14000, 'Gifts') } };
              localStorage.setItem('__fbdb', JSON.stringify(d)); }""", day.isoformat())
            a.reload(); a.wait_for_timeout(900)
            return a

        # ---------- December (today) ----------
        ctx = context()
        a = setup(ctx)
        home_checks(a, XMAS, 'now')
        a.screenshot(path=str(SHOTS / 'impl-home-402.png'))
        a.screenshot(path=str(SHOTS / 'impl-home-402-full.png'), full_page=True)
        a.set_viewport_size({'width': 375, 'height': 812}); a.wait_for_timeout(300)
        check(a.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth")
              and a.locator('.home-top .icon-btn').bounding_box()['x'] + 44 <= 375, 'at 375px the header and cards fit')
        a.screenshot(path=str(SHOTS / 'impl-home-375.png'))
        a.set_viewport_size({'width': 402, 'height': 874})

        # the opening screen, held while the photo of Jules shows
        a.evaluate("(src) => { const d = JSON.parse(localStorage.getItem('__fbdb')); d['hh/photos'] = { a: null, b: src }; localStorage.setItem('__fbdb', JSON.stringify(d)); }", photo())
        a.reload(); a.wait_for_timeout(1500)
        a.evaluate("localStorage.setItem('__holdAuth', '1')"); a.reload(); a.wait_for_timeout(700)
        ld = a.locator('.loading')
        check(ld.count() == 1 and 'Opening your household' in ld.inner_text(), 'the opening screen shows while the app opens')
        if XMAS:
            check('xmas' in (ld.get_attribute('class') or '') and ld.locator('.xmas-star').count() == 1 and ld.locator('.lights').count() == 1
                  and 'Merry Christmas, you two' in ld.inner_text(), 'in December: green, the lights, a gold star and Merry Christmas')
            tw = a.locator('.loading .twirl')
            if tw.count():
                check(style(a, '.loading .twirl:not(.cut) .twirl-pic', 'width') == '172px' and a.evaluate("getComputedStyle(document.querySelector('.loading .twirl'), '::before').content") != 'none',
                      "the other one's photo, larger, with its shadow")
            check(style(a, '.loading .title', 'fontSize') == '26px', 'and the heading at 26px')
        a.screenshot(path=str(SHOTS / 'impl-home-loading.png'))
        a.evaluate("localStorage.removeItem('__holdAuth'); window.__release && window.__release()")
        ctx.close()

        # ---------- January: the same layout in the usual colours ----------
        JAN = TODAY.replace(year=TODAY.year + (1 if TODAY.month == 12 else 0), month=1, day=9)
        PICKS['months'][0]['month'] = JAN.strftime('%Y-%m'); PICKS['months'][0]['items'][0]['date'] = (JAN + timedelta(days=1)).isoformat(); PICKS['updated'] = JAN.isoformat()
        ctx = context(jan=True)
        a = setup(ctx, JAN)
        home_checks(a, False, 'January')
        a.screenshot(path=str(SHOTS / 'impl-home-january.png'))
        ctx.close()
        browser.close()
finally:
    server.terminate()

for x in problems:
    print('PROBLEM', x)
print(f'\n{len(failures)} failed' if failures or problems else '\nall passed')
sys.exit(1 if failures or problems else 0)
