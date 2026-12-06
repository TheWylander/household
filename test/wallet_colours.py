"""Loyalty card colours: each card starts in its brand's colour, any colour can be picked, the words stay readable on light
colours, a typed name is matched to a brand we know, and a brand we don't know is looked up by Gemini as it's typed (only
the name goes). Screenshots go to shots/colour*.png."""
import json
import pathlib
import subprocess
import sys
import tempfile
import time
import io
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from playwright.sync_api import sync_playwright
from PIL import Image
import zxingcpp

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ai_fake  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'shots'
SHOTS.mkdir(exist_ok=True)
PORT = 8816 + int(__import__('os').environ.get('HH_PORT_SHIFT', '0'))
BASE = f'http://127.0.0.1:{PORT}/pwa/site/index.html'
TEST_CONFIG = "window.HH_FIREBASE = { apiKey: 'test-key', authDomain: 'test-project.firebaseapp.com', projectId: 'test-project', appId: '1:1:web:1' };"
TODAY = datetime.now(ZoneInfo('Australia/Sydney')).date()
failures, problems = [], []


def check(cond, msg):
    print(('ok   ' if cond else 'FAIL ') + msg)
    if not cond:
        failures.append(msg)


def run(page, a, arg=None):
    """An action by its name, wherever its button lives (even behind an open sheet)."""
    page.evaluate("([a, v]) => { const b = document.createElement('button'); b.setAttribute('data-act', a); if (v !== null) b.setAttribute('data-arg', v); document.getElementById('app').appendChild(b); b.click(); }", [a, arg])
    page.wait_for_timeout(250)


def act(page, a, arg=None):
    page.locator(f'[data-act="{a}"]' + (f'[data-arg="{arg}"]' if arg is not None else '')).first.click()
    page.wait_for_timeout(200)


def entries(page):
    db = page.evaluate("JSON.parse(localStorage.getItem('__fbdb'))")
    out = []
    for k, v in db.items():
        if k.startswith('months/'):
            out += list((v.get('entries') or {}).values())
    return [e for e in out if e]


def text(page):
    return page.locator('#app').inner_text()


def open_add(page):
    act(page, 'go', 'home'); act(page, 'addpick'); act(page, 'pickadd')


server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = browser.new_context(reduced_motion='reduce', viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                  locale='en-AU', timezone_id='Australia/Sydney')
        ctx.add_init_script(path=str(ROOT / 'test' / 'firebase-mock.js'))
        ctx.route('**/firebase-config.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body=TEST_CONFIG))
        ctx.route('**/firebase-*-compat.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body='/* test double */'))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
        ai_fake.route(ctx)
        ctx.add_init_script('window.HH_BRAND_WAIT = 0;')
        a = ctx.new_page()
        a.on('pageerror', lambda e: problems.append(f'pageerror {e}'))
        a.goto(BASE); a.wait_for_timeout(500)
        a.evaluate("() => { localStorage.clear(); localStorage.setItem('__fbrules', JSON.stringify(['robin@example.com', 'jules@example.com'])); }")
        a.reload(); a.wait_for_timeout(600)
        act(a, 'aumode', 'create'); a.fill('#auemail', 'robin@example.com'); a.fill('#aupw', 'correct horse 1'); act(a, 'aucreate')
        a.evaluate("(e) => window.__fbVerify(e)", 'robin@example.com'); act(a, 'auverified'); a.wait_for_load_state('load'); a.wait_for_timeout(700)
        a.fill('#sna', 'Robin'); a.fill('#snb', 'Jules'); act(a, 'sme', 'a'); act(a, 'snext'); act(a, 'snext'); act(a, 'sfinish'); a.wait_for_timeout(500)


        def close(page):
            page.locator('.dialog [data-act="dlgclose"]').first.click(); page.wait_for_timeout(200)

        def scan(page):
            el = page.locator('.dialog .lc-bars')
            if not el.count():
                return None
            img = Image.open(io.BytesIO(el.screenshot()))
            res = zxingcpp.read_barcodes(img)
            return [(r.text, r.format.name) for r in res]

        def add(prog, num, who=None, fmt=None, name=None, note=None):
            act(a, 'walletadd')
            a.select_option('#lcProg', prog); a.wait_for_timeout(150)
            if name is not None:
                a.fill('#lcName', name)
            a.fill('#lcNumIn', num)
            if who:
                act(a, 'walletwho', who)
            if fmt:
                a.select_option('#lcFmt', fmt)
            if note:
                a.fill('#lcNote', note)
            act(a, 'walletsave'); a.wait_for_timeout(300)


        def face(sel='.lc-preview .lc-face'):
            return a.evaluate("(s) => { const e = document.querySelector(s); if (!e) return null; const c = getComputedStyle(e); return { lc: e.style.getPropertyValue('--lc').toUpperCase(), color: c.color }; }", sel)

        def calls():
            return a.evaluate('window.__aiCalls || []')

        def saved():
            return a.evaluate("JSON.parse(localStorage.getItem('__fbdb'))['hh/settings'].wallet")

        act(a, 'go', 'deals'); a.wait_for_timeout(400)
        a.evaluate("() => { window.__aiCalls = []; window.__aiMode = 'ok'; }")

        # 1. a known program starts in its own colour, and any other can be picked
        act(a, 'walletadd'); a.wait_for_timeout(200)
        own = a.locator('.lc-sw.own')
        check(own.count() == 1 and own.get_attribute('aria-pressed') == 'true' and 'Everyday Rewards' in a.inner_text('#lcColHint') and face()['lc'] == '#9E3D0B',
              'a new card starts in its brand colour, picked first in the colour row: ' + json.dumps(face()))
        a.locator('.lc-sw[data-arg="#0057B8"]').click(); a.wait_for_timeout(150)
        check(face()['lc'] == '#0057B8' and a.locator('.lc-sw[data-arg="#0057B8"]').get_attribute('aria-pressed') == 'true', 'picking a colour changes the card straight away')
        a.locator('.lc-sw[data-arg="#F2A900"]').click(); a.wait_for_timeout(150)
        check(face()['color'] == 'rgb(28, 42, 32)', 'on a light colour the words turn dark so they still read: ' + face()['color'])
        a.locator('#lcColAny').evaluate("(e) => { e.value = '#2266aa'; e.dispatchEvent(new Event('change', { bubbles: true })); }"); a.wait_for_timeout(150)
        check(face()['lc'] == '#2266AA' and a.locator('.lc-sw.any.on').count() == 1, 'or any colour at all')
        a.fill('#lcNumIn', '9355 0000 0001 9'); act(a, 'walletsave'); a.wait_for_timeout(300)
        w = saved()
        check(len(w) == 1 and w[0]['col'] == '#2266AA', 'the colour is saved with the card: ' + json.dumps([c.get('col') for c in w]))
        a.screenshot(path=str(SHOTS / 'colour01-picked.png'))
        run(a, 'dlgclose')
        f = face('#walletCard .lc-face')
        check(f and f['lc'] == '#2266AA', 'and the card in the stack wears it: ' + json.dumps(f))

        # 2. a brand the app knows, picked or typed: its colour, with no lookup
        act(a, 'walletadd'); a.wait_for_timeout(200)
        groups = a.evaluate("[...document.querySelectorAll('#lcProg optgroup')].map((g) => g.label)")
        check(groups == ['Shopping', 'Travel', 'Beauty'] and a.locator('#lcProg > option[value="other"]').count() == 1, 'the Card list is in groups, with Another card at the end: ' + str(groups))
        a.select_option('#lcProg', 'flybuys'); a.wait_for_timeout(200)
        bc = face()['lc']
        check(bc == '#22376B' and 'Flybuys' in a.inner_text('#lcColHint'), f'picking Flybuys gives its colour ({bc})')
        a.select_option('#lcProg', 'other'); a.wait_for_timeout(200)
        a.fill('#lcName', 'flybuys'); a.wait_for_timeout(300)
        check(face()['lc'] == bc and not calls(), 'typing "flybuys" under Another card finds the same colour, without asking Gemini')
        run(a, 'dlgclose')

        # 3. a brand we don't know: Gemini is asked as soon as the name is typed, and only the name goes
        a.evaluate("() => { window.__aiReply = { known: true, brand: 'Kafe Zorbu', hex: '#123ABC' }; window.__aiCalls = []; }")
        act(a, 'walletadd'); a.wait_for_timeout(200)
        a.select_option('#lcProg', 'other'); a.wait_for_timeout(150)
        a.fill('#lcNumIn', '77001234'); a.fill('#lcName', 'kafe zorbu'); a.wait_for_timeout(700)
        c = calls()
        check(len(c) == 1 and 'kafe zorbu' in c[0]['prompt'] and '77001234' not in json.dumps(c) and face()['lc'] == '#123ABC' and 'Found Kafe Zorbu' in a.inner_text('#lcColHint'),
              'typed, it is looked up, the card turns its colour, and the hint says where it came from: ' + json.dumps([face(), a.inner_text('#lcColHint'), len(c)]))
        check(a.evaluate('document.activeElement && document.activeElement.id') == 'lcName' and a.input_value('#lcName') == 'kafe zorbu', 'the name field keeps its focus and text while it fills in')
        a.screenshot(path=str(SHOTS / 'colour02-looked-up.png'))
        act(a, 'walletsave'); a.wait_for_timeout(300)
        w = saved()
        check(any(x['name'] == 'kafe zorbu' and x['col'] == '#123ABC' for x in w), 'saved with the card, so the other phone shows it without asking again')
        run(a, 'dlgclose')
        act(a, 'walletadd'); a.select_option('#lcProg', 'other'); a.wait_for_timeout(150); a.fill('#lcName', 'Kafe Zorbu'); a.wait_for_timeout(500)
        check(len(calls()) == 1 and face()['lc'] == '#123ABC', 'the same name again is answered from this phone, not asked twice')
        a.locator('.lc-sw[data-arg="#C8102E"]').click(); a.wait_for_timeout(150)
        a.fill('#lcName', 'Kafe Zorbu Rewards'); a.wait_for_timeout(500)
        check(face()['lc'] == '#C8102E', 'a colour you pick yourself wins over a looked-up one')
        run(a, 'dlgclose')

        # 4. not a brand Gemini knows, or Gemini can't be reached: plain, and it says so
        a.evaluate("() => { window.__aiReply = { known: false, brand: '', hex: '' }; }")
        act(a, 'walletadd'); a.select_option('#lcProg', 'other'); a.wait_for_timeout(150); a.fill('#lcName', 'Nqrv Corner Store'); a.wait_for_timeout(600)
        check(face()['lc'] == '#4A5550' and "Couldn't find" in a.inner_text('#lcColHint'), 'an unknown brand stays plain, and says to pick a colour: ' + a.inner_text('#lcColHint'))
        a.evaluate("() => { window.__aiMode = 'quota'; }")
        a.fill('#lcName', 'Brqx Bakery'); a.wait_for_timeout(600)
        check(face()['lc'] == '#4A5550' and "just now" in a.inner_text('#lcColHint'), 'with Gemini out of reach, it says so and you pick: ' + a.inner_text('#lcColHint'))
        run(a, 'dlgclose')
        a.evaluate("() => { window.__aiMode = 'ok'; }")

        a.locator('#walletCard').screenshot(path=str(SHOTS / 'colour03-stack.png'))
        check(not problems, 'no page errors: ' + str(problems))
        browser.close()
finally:
    server.terminate()

print('\nproblems:', problems or 'none')
print('FAILURES:', len(failures))
for f in failures:
    print(' -', f)
sys.exit(1 if failures or problems else 0)
