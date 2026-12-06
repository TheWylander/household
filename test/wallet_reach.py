"""Loyalty cards quick to reach at the checkout: they're the first thing on Deals, the card at the front of the stack
is this phone's own, and the home screen's My cards shortcut opens Deals with that card ready to scan (or just Deals,
with the cards at the top, when none are saved). The shortcut is in the manifest and opens offline too."""
import json
import pathlib
import subprocess
import sys
import time
from urllib.parse import urljoin

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ai_fake  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'shots'
SHOTS.mkdir(exist_ok=True)
PORT = 8814 + int(__import__('os').environ.get('HH_PORT_SHIFT', '0'))
SITE = f'http://127.0.0.1:{PORT}/pwa/site/'
BASE = SITE + 'index.html'
SHORTCUT = SITE + '?open=cards'
TEST_CONFIG = "window.HH_FIREBASE = { apiKey: 'test-key', authDomain: 'test-project.firebaseapp.com', projectId: 'test-project', appId: '1:1:web:1' };"
failures, problems = [], []


def check(cond, msg):
    print(('ok   ' if cond else 'FAIL ') + msg)
    if not cond:
        failures.append(msg)


def act(page, a, arg=None):
    page.locator(f'[data-act="{a}"]' + (f'[data-arg="{arg}"]' if arg is not None else '')).first.click()
    page.wait_for_timeout(200)


def run(page, a, arg=None):
    """An action by its name, wherever its button lives."""
    page.evaluate("([a, v]) => { const b = document.createElement('button'); b.setAttribute('data-act', a); if (v !== null) b.setAttribute('data-arg', v); document.getElementById('app').appendChild(b); b.click(); }", [a, arg])
    page.wait_for_timeout(300)


def sections(page):
    return page.evaluate("[...document.querySelectorAll('#app .main > section')].map((e) => e.id || e.className)")


def stack(page):
    return page.evaluate("[...document.querySelectorAll('#walletCard .lc-stack .lc-face')].map((e) => e.getAttribute('aria-label'))")


def front(page):
    """The card in front: the one whose whole face shows, at the bottom of the stack."""
    return page.evaluate("""() => { const f = [...document.querySelectorAll('#walletCard .lc-stack .lc-face')];
      const r = f.map((e) => { const b = e.getBoundingClientRect(); return { l: e.getAttribute('aria-label'), top: b.top, h: b.height,
        hit: document.elementFromPoint(b.left + b.width / 2, b.bottom - 20) }; });
      const x = r.filter((c) => c.hit && f.some((e) => e === c.hit.closest('.lc-face') && e.getAttribute('aria-label') === c.l));
      return x.length ? x[x.length - 1].l : null; }""")


def shortcut(page):
    page.goto(SHORTCUT); page.wait_for_timeout(1500)


def sheet(page):
    d = page.locator('.dialog')
    if not d.count():
        return None
    return d.locator('.lc-name').inner_text() + ' | ' + d.locator('.lc-owner').inner_text().strip().split('\n')[-1]


server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        # ---------- the manifest's shortcut ----------
        c0 = browser.new_context()
        m = c0.request.get(SITE + 'manifest.json').json()
        sc = m.get('shortcuts') or []
        url = urljoin(SITE + 'manifest.json', sc[0]['url']) if sc else ''
        scope = urljoin(SITE + 'manifest.json', m['scope'])
        check(len(sc) == 1 and sc[0]['name'] == 'My cards' and url == SHORTCUT and url.startswith(scope), 'the manifest has a My cards shortcut, inside the app: ' + json.dumps(sc))
        icons = sc[0].get('icons') or [] if sc else []
        check(icons and all(c0.request.get(urljoin(SITE, i['src'])).ok and int(i['sizes'].split('x')[0]) >= 96 for i in icons), "its icon is one of the site's: " + str([i['src'] for i in icons]))
        check(m['start_url'] == './' and m['scope'] == './', 'the app still starts at ./')
        c0.close()

        # ---------- offline, the shortcut's address still opens the app ----------
        c1 = browser.new_context(reduced_motion='reduce', service_workers='allow')
        c1.route('https://fonts.googleapis.com/**', lambda r: r.abort())
        pg = c1.new_page()
        pg.goto(BASE); pg.wait_for_timeout(1500)
        pg.evaluate("navigator.serviceWorker.ready.then(() => true)"); pg.wait_for_timeout(500)
        c1.set_offline(True)
        pg.goto(SHORTCUT); pg.wait_for_timeout(1500)
        check('Two of Us' in pg.locator('#app').inner_text() and '?' not in pg.evaluate('location.href'), 'with no connection the shortcut opens the app from the cache, and its address is tidied')
        c1.close()

        # ---------- two phones' worth of cards ----------
        ctx = browser.new_context(reduced_motion='reduce', viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                  locale='en-AU', timezone_id='Australia/Sydney', service_workers='block')
        ctx.add_init_script(path=str(ROOT / 'test' / 'firebase-mock.js'))
        ctx.route('**/firebase-config.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body=TEST_CONFIG))
        ctx.route('**/firebase-*-compat.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body='/* test double */'))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
        ai_fake.route(ctx)
        a = ctx.new_page()
        a.on('pageerror', lambda e: problems.append(f'pageerror {e}'))
        a.goto(BASE); a.wait_for_timeout(500)
        a.evaluate("() => { localStorage.clear(); localStorage.setItem('__fbrules', JSON.stringify(['robin@example.com', 'jules@example.com'])); }")
        a.reload(); a.wait_for_timeout(600)
        act(a, 'aumode', 'create'); a.fill('#auemail', 'robin@example.com'); a.fill('#aupw', 'correct horse 1'); act(a, 'aucreate')
        a.evaluate("(e) => window.__fbVerify(e)", 'robin@example.com'); act(a, 'auverified'); a.wait_for_load_state('load'); a.wait_for_timeout(700)
        a.fill('#sna', 'Robin'); a.fill('#snb', 'Jules'); act(a, 'sme', 'a'); act(a, 'snext'); act(a, 'snext'); act(a, 'sfinish'); a.wait_for_timeout(500)

        def add(prog, num, who, name=None):
            act(a, 'walletadd')
            a.select_option('#lcProg', prog); a.wait_for_timeout(150)
            if name is not None:
                a.fill('#lcName', name)
            a.fill('#lcNumIn', num); act(a, 'walletwho', who); act(a, 'walletsave'); a.wait_for_timeout(300)
            a.locator('.dialog [data-act="dlgclose"]').first.click(); a.wait_for_timeout(200)

        # no cards yet: the shortcut opens Deals, cards at the top, no empty sheet
        shortcut(a)
        top = a.evaluate("(() => { const e = document.getElementById('walletCard'); return e ? Math.round(e.getBoundingClientRect().top) : -1; })()")
        check(a.locator('.deals-hero').count() == 1 and a.locator('.dialog').count() == 0 and 0 < top < 300 and a.locator('#walletCard .lc-ghost').is_visible(),
              f'with no cards saved, the shortcut opens Deals with the cards in view (top at {top}px) and no sheet')
        check(a.evaluate('location.search') == '' and a.evaluate('location.pathname').endswith('/pwa/site/'), 'and takes ?open=cards off the address: ' + a.evaluate('location.href'))

        # the cards come first on Deals, and December still hangs its lights in the week's card
        s = sections(a)
        check(s[:2] == ['walletCard', 'hero deals-hero xmas'] or s[:2] == ['walletCard', 'hero deals-hero'], 'Deals opens on our loyalty cards, then the week of specials: ' + ', '.join(s[:3]))
        if a.evaluate("document.documentElement.classList.contains('xmas')"):
            lights = a.evaluate("[document.querySelectorAll('#app .deals-hero.xmas .lights .b').length, document.querySelectorAll('#app .garland').length]")
            check(lights == [12, 0], "December: the week's card still has its string of lights, and no second string under the heading: " + str(lights))

        # one card each: mine sits in front
        add('flybuys', '6008943012345678', 'b')
        add('everyday', '9355000000019', 'a')
        check(stack(a)[-1].startswith('Everyday Rewards, Robin') and front(a) == stack(a)[-1], "on Robin's phone Robin's card is at the front: " + str(stack(a)))
        a.evaluate('window.scrollTo(0, 0)'); a.wait_for_function("!document.getElementById('toast').classList.contains('show')", timeout=6000); a.wait_for_timeout(300)
        a.screenshot(path=str(SHOTS / 'reach01-deals.png'))

        # the shortcut opens straight on it
        shortcut(a)
        check(sheet(a) == 'Everyday Rewards | Robin' and a.locator('.dialog .lc-bars').count() == 1, "the shortcut opens Deals with Robin's own card showing its barcode: " + str(sheet(a)))
        check(a.locator('.main #walletCard').count() == 1 and a.locator('.nav [data-arg="deals"][aria-current="page"], .nav .on[data-arg="deals"]').count() >= 1, 'on Deals, behind the sheet')
        check(a.evaluate('location.search') == '', 'the address is tidied: ' + a.evaluate('location.href'))
        a.screenshot(path=str(SHOTS / 'reach02-sheet.png'))
        check(a.inner_text('.dialog .op-pos') == '1 of 2' and a.locator('.dialog [data-act="walletstep"][data-arg="-1"]').is_disabled(), 'it counts from the front: 1 of 2, nothing before it')
        act(a, 'walletstep', '1')
        check(sheet(a) == 'Flybuys | Jules', 'Next goes back through the stack to the card behind: ' + str(sheet(a)))
        a.reload(); a.wait_for_timeout(1500)
        check(a.locator('.dialog').count() == 0, 'a reload does not open it again')

        # more cards: a shared one and a second of mine. The order stays put, mine still in front
        act(a, 'go', 'deals'); a.wait_for_timeout(300)
        add('mydans', '123456789', 'both')
        add('other', 'AB12CD34', 'a', name='Boost Juice')
        st = stack(a)
        check([x.split(',')[1].strip() for x in st] == ["Jules's", 'Both of us', "Robin's", "Robin's"] and st[2].startswith('Everyday') and st[3].startswith('Boost Juice'),
              "Jules's at the back, shared next, mine in front, in the same order each time: " + str(st))
        shortcut(a)
        check(sheet(a) == 'Boost Juice | Robin' and a.inner_text('.dialog .op-pos') == '1 of 4', 'the shortcut opens the card in front, one of mine, as 1 of 4: ' + str(sheet(a)))

        # on Jules's phone, Jules's card is the one in front and the one the shortcut opens
        run(a, 'dlgclose'); run(a, 'claim', 'b'); a.wait_for_timeout(500)
        shortcut(a)
        check(sheet(a) == 'Flybuys | Jules', "on Jules's phone the shortcut opens Jules's card: " + str(sheet(a)))
        run(a, 'dlgclose')
        st = stack(a)
        check(st[-1].startswith('Flybuys, Jules') and front(a) == st[-1], "and Jules's card is in front of the stack: " + str(st))
        check(not problems, 'no page errors: ' + str(problems))
        browser.close()
finally:
    server.terminate()
print(f'\n{len(failures)} failed' if failures else '\nall passed')
sys.exit(1 if failures else 0)
