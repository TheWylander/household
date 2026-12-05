"""Loyalty cards on Deals: add them, see whose each is, open one to show a barcode that really scans (checked by
decoding a screenshot of it), copy the number, edit, remove, and the mistakes it catches."""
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
PORT = 8812 + int(__import__('os').environ.get('HH_PORT_SHIFT', '0'))
BASE = f'http://127.0.0.1:{PORT}/pwa/site/index.html'
TEST_CONFIG = "window.HH_FIREBASE = { apiKey: 'test-key', authDomain: 'test-project.firebaseapp.com', projectId: 'test-project', appId: '1:1:web:1' };"
TODAY = datetime.now(ZoneInfo('Australia/Sydney')).date()
failures, problems = [], []


def check(cond, msg):
    print(('ok   ' if cond else 'FAIL ') + msg)
    if not cond:
        failures.append(msg)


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
                a.select_option('#lcWho', who)
            if fmt:
                a.select_option('#lcFmt', fmt)
            if note:
                a.fill('#lcNote', note)
            act(a, 'walletsave'); a.wait_for_timeout(300)

        act(a, 'go', 'deals'); a.wait_for_timeout(400)
        sec = a.locator('#walletCard')
        check(sec.count() == 1 and 'Keep your rewards cards here' in sec.inner_text(), 'Deals has a Loyalty cards section, with a note on what it is for')

        # mistakes it catches
        act(a, 'walletadd')
        a.fill('#lcNumIn', '12'); act(a, 'walletsave')
        check('4 to 30' in a.locator('.dialog .err-text').inner_text(), 'too short a number is caught')
        a.fill('#lcNumIn', '9355 0000 0001 8'); a.select_option('#lcFmt', 'ean13'); act(a, 'walletsave')
        check('EAN-13' in a.locator('.dialog .err-text').inner_text(), 'a number with the wrong check digit is not drawn as EAN-13')
        close(a)

        # Everyday Rewards: 13 digits with a valid check digit, drawn as EAN-13
        add('everyday', '9355 0000 0001 9', note='Linked to Qantas')
        check(a.locator('.dialog .lc-head h2').inner_text() == 'Everyday Rewards' and "Robin's" in a.locator('.dialog .lc-head p').inner_text(), 'saved, it opens straight away: the program and whose card it is')
        check(a.locator('#lcNum').inner_text() == '9355 0000 0001 9' and 'Linked to Qantas' in a.locator('.dialog').inner_text(), 'the number in groups of four, and the note')
        r = scan(a)
        check(r == [('9355000000019', 'EAN13')], 'the barcode scans as the card number, as EAN-13: ' + str(r))
        a.screenshot(path=str(SHOTS / 'wallet01-everyday.png'))
        close(a)

        # Flybuys: 16 digits, Code 128, and Jules's
        add('flybuys', '6008943012345678', who='b')
        r = scan(a)
        check(r == [('6008943012345678', 'Code128')], 'a 16-digit card scans as Code 128: ' + str(r))
        check("Jules's" in a.locator('.dialog .lc-head p').inner_text(), "and it says it is Jules's card")
        close(a)

        # an odd number of digits, and letters
        add('mydans', '123456789', who='both')
        r = scan(a)
        check(r == [('123456789', 'Code128')], 'an odd number of digits scans: ' + str(r))
        close(a)
        add('other', 'ab12-cd34', name='Boost Juice')
        r = scan(a)
        check(r == [('AB12CD34', 'Code128')] and a.locator('.dialog .lc-head h2').inner_text() == 'Boost Juice', 'letters scan too, and Other takes its own name: ' + str(r))
        close(a)

        # Qantas: just the number
        act(a, 'walletadd'); a.select_option('#lcProg', 'qantas'); a.wait_for_timeout(150)
        check(a.locator('#lcFmt').input_value() == 'none', 'an airline card is set to just the number')
        a.fill('#lcNumIn', '1234567890'); act(a, 'walletsave'); a.wait_for_timeout(300)
        check(a.locator('.dialog .lc-bars').count() == 0 and a.locator('#lcNum').inner_text() == '1234 5678 90', 'no barcode, just the number to read out')
        close(a)

        # the same card twice
        act(a, 'walletadd'); a.select_option('#lcProg', 'flybuys'); a.wait_for_timeout(150); a.fill('#lcNumIn', '6008 9430 1234 5678'); act(a, 'walletsave')
        check("already saved" in a.locator('.dialog .err-text').inner_text(), 'the same card twice is caught')
        close(a)

        # the tiles: mine first, then both, then Jules's
        tiles = [t.replace('\n', ' | ') for t in sec.locator('.lc-tile').all_inner_texts()]
        check(len(tiles) == 5 and tiles[0].startswith('Everyday Rewards | Robin') and tiles[-1].startswith('Flybuys | Jules') and all('••••' in t for t in tiles),
              "five tiles, mine first and Jules's last, each with the last four digits: " + str(tiles))
        check(tiles[0].endswith('0019') and '6008943012345678' not in sec.inner_text(), 'only the last four digits show on Deals')
        db = a.evaluate("JSON.parse(localStorage.getItem('__fbdb'))")
        w = db['hh/settings'].get('wallet') or []
        check(len(w) == 5 and {c['num'] for c in w} == {'9355000000019', '6008943012345678', '123456789', 'AB12CD34', '1234567890'}, 'saved in the household settings, without spaces')
        sec.screenshot(path=str(SHOTS / 'wallet02-deals.png'))

        # copy, edit, remove
        a.evaluate("() => { window.__copied = null; navigator.clipboard.writeText = (t) => { window.__copied = t; return Promise.resolve(); }; }")
        everyday = [c['id'] for c in w if c['prog'] == 'everyday'][0]
        act(a, 'walletshow', everyday); act(a, 'walletcopy', everyday); a.wait_for_timeout(200)
        check(a.evaluate('window.__copied') == '9355000000019', 'Copy puts the number on the clipboard')
        act(a, 'walletedit', everyday)
        a.select_option('#lcWho', 'both'); act(a, 'walletsave'); a.wait_for_timeout(300)
        check('Both of us' in a.locator('.dialog .lc-head p').inner_text(), 'an edit sticks')
        act(a, 'walletedit', everyday); act(a, 'walletdel', everyday); a.wait_for_timeout(300)
        db = a.evaluate("JSON.parse(localStorage.getItem('__fbdb'))")
        check(len(db['hh/settings']['wallet']) == 4 and a.locator('.dialog').count() == 0 and 'Everyday Rewards' not in sec.inner_text(), 'Remove takes it off')
        check(not problems, 'no page errors: ' + str(problems))
        browser.close()
finally:
    server.terminate()
print(f'\n{len(failures)} failed' if failures else '\nall passed')
sys.exit(1 if failures else 0)
