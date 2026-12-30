"""Loyalty cards on Deals: add them, see whose each is, open one to show a barcode that really scans (checked by
decoding a screenshot of it), copy the number, edit, remove, and the mistakes it catches."""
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
PORT = 8812 + int(__import__('os').environ.get('HH_PORT_SHIFT', '0'))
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
    act(page, 'go', 'home'); act(page, 'add')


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
                act(a, 'walletwho', who)
            if fmt:
                a.select_option('#lcFmt', fmt)
            if note:
                a.fill('#lcNote', note)
            act(a, 'walletsave'); a.wait_for_timeout(300)

        act(a, 'go', 'deals'); a.wait_for_timeout(400)
        sec = a.locator('#walletCard')
        check(sec.count() == 1 and 'Add your first card' in sec.locator('.lc-ghost').inner_text(), 'Deals has a Loyalty cards section, with a card-shaped space to add the first one')
        sec.screenshot(path=str(SHOTS / 'wallet00-empty.png'))

        # mistakes it catches
        act(a, 'walletadd')
        a.fill('#lcNumIn', '9355 0000 0001 9'); a.wait_for_timeout(100)
        check(a.inner_text('#lcPrevLast').endswith('0019') and 'EAN-13' in a.inner_text('#lcHint'), 'the preview card and the hint update as you type: ' + a.inner_text('#lcHint'))
        a.fill('#lcNumIn', '12'); act(a, 'walletsave')
        check('4 to 30' in a.inner_text('#lcErr') and a.get_attribute('#lcNumIn', 'aria-invalid') == 'true', 'too short a number is caught, under the field')
        a.fill('#lcNumIn', '9355 0000 0001 8'); a.select_option('#lcFmt', 'ean13'); act(a, 'walletsave')
        check('EAN-13' in a.inner_text('#lcErr'), 'a number with the wrong check digit is not drawn as EAN-13')
        a.screenshot(path=str(SHOTS / 'wallet03-form.png'))
        close(a)

        # Everyday Rewards: 13 digits with a valid check digit, drawn as EAN-13
        add('everyday', '9355 0000 0001 9', note='Linked to Qantas')
        check(a.locator('.dialog .lc-ph h2').inner_text() == 'Everyday Rewards' and a.locator('.dialog .lc-ph p').inner_text() == "Robin's", 'saved, it opens straight away: the program and whose card it is')
        check(a.locator('#lcNum').inner_text() == '9355 0000 0001 9' and 'Linked to Qantas' in a.locator('.dialog').inner_text(), 'the number in groups of four, and the note')
        r = scan(a)
        check(r == [('9355000000019', 'EAN13')], 'the barcode scans as the card number, as EAN-13: ' + str(r))
        a.screenshot(path=str(SHOTS / 'wallet01-everyday.png'))
        close(a)

        # Flybuys: 16 digits, Code 128, and Jules's
        add('flybuys', '6008943012345678', who='b')
        r = scan(a)
        check(r == [('6008943012345678', 'Code128')], 'a 16-digit card scans as Code 128: ' + str(r))
        check(a.locator('.dialog .lc-ph p').inner_text() == "Jules's", "and it says it is Jules's card")
        close(a)

        # an odd number of digits, and letters
        add('mydans', '123456789', who='both')
        r = scan(a)
        check(r == [('123456789', 'Code128')], 'an odd number of digits scans: ' + str(r))
        close(a)
        add('other', 'ab12-cd34', name='Boost Juice')
        r = scan(a)
        check(r == [('AB12CD34', 'Code128')] and a.locator('.dialog .lc-ph h2').inner_text() == 'Boost Juice', 'letters scan too, and Other takes its own name: ' + str(r))
        close(a)

        # Boost: its own barcode has a # before the number and a ? after, which are not printed on the card
        for num in ('BJB1234567', '1234567'):
            add('other', num, name='Boost Juice')
            r = scan(a)
            check(r == [('#BJB1234567?', 'Code128')] and a.locator('#lcNum').inner_text().replace(' ', '') == num, 'a Boost card scans as its own does, and still shows the plain number: ' + str(r))
            run(a, 'walletedit', a.locator('.lc-acts [data-act="walletedit"]').get_attribute('data-arg')); act(a, 'walletdel'); a.wait_for_timeout(300)

        # Qantas: just the number
        act(a, 'walletadd'); a.select_option('#lcProg', 'qantas'); a.wait_for_timeout(150)
        check(a.locator('#lcFmt').input_value() == 'none', 'an airline card is set to just the number')
        a.fill('#lcNumIn', '1234567890'); act(a, 'walletsave'); a.wait_for_timeout(300)
        check(a.locator('.dialog .lc-bars').count() == 0 and a.locator('#lcNum').inner_text() == '1234 5678 90', 'no barcode, just the number to read out')
        close(a)

        # the same card twice
        act(a, 'walletadd'); a.select_option('#lcProg', 'flybuys'); a.wait_for_timeout(150); a.fill('#lcNumIn', '6008 9430 1234 5678'); act(a, 'walletsave')
        check("already saved" in a.inner_text('#lcErr'), 'the same card twice is caught')
        close(a)

        # the tiles: mine first, then both, then Jules's
        faces = sec.locator('.lc-tab[data-act="walletshow"]')
        labels = [faces.nth(i).get_attribute('aria-label') for i in range(faces.count())]
        check(len(labels) == 5 and labels[-1].startswith('Flybuys, Jules') and labels[-2].startswith("My Dan's, Both") and labels[0].startswith('Boost Juice, Robin')
              and all(l.split('ending in ')[-1] for l in labels), "five tabs: mine first, shared next, Jules's last: " + str(labels))
        check('6008943012345678' not in sec.inner_text() and '9355000000019' not in sec.inner_text(), 'no card numbers show on Deals')
        tb = a.evaluate("() => [...document.querySelectorAll('#walletCard .lc-tab')].map((e) => Math.round(e.getBoundingClientRect().height))")
        check(all(h >= 44 for h in tb), 'every tab is a full size target: ' + str(tb))
        db = a.evaluate("JSON.parse(localStorage.getItem('__fbdb'))")
        w = db['hh/settings'].get('wallet') or []
        check(len(w) == 5 and {c['num'] for c in w} == {'9355000000019', '6008943012345678', '123456789', 'AB12CD34', '1234567890'}, 'saved in the household settings, without spaces')
        sec.screenshot(path=str(SHOTS / 'wallet02-deals.png'))

        # copy, edit, remove
        a.evaluate("() => { window.__copied = null; navigator.clipboard.writeText = (t) => { window.__copied = t; return Promise.resolve(); }; }")
        everyday = [c['id'] for c in w if c['prog'] == 'everyday'][0]
        # its tab on Deals pulls it out; the others are tabs along its top
        a.locator(f'#walletCard .lc-tab[data-arg="{everyday}"]').click(); a.wait_for_timeout(250)
        nm = lambda: a.locator('.dialog .lc-ph h2').inner_text()
        check(nm() == 'Everyday Rewards' and a.locator('.dialog .lc-ix').count() == 5 and a.locator('.dialog .lc-ix.on').inner_text() == 'Everyday Rewards', 'a tap on its tab pulls the card out, with all five as tabs along the top')
        a.locator('.dialog .lc-ix', has_text='Flybuys').click(); a.wait_for_timeout(250)
        check(nm() == 'Flybuys' and a.locator('.dialog .lc-ix[aria-pressed="true"]').inner_text() == 'Flybuys', 'a tap on another tab changes card')
        run(a, 'walletpick', everyday)
        box = a.locator('.dialog .lc-ph').bounding_box()
        swipe = lambda dx: a.evaluate('''([x, y, dx]) => { const el = document.querySelector('.dialog .lc-ph');
          const ev = (t, cx) => el.dispatchEvent(new PointerEvent(t, { pointerType: 'touch', clientX: cx, clientY: y, bubbles: true }));
          ev('pointerdown', x); ev('pointerup', x + dx); }''', [box['x'] + 160, box['y'] + 20, dx])
        swipe(-140); a.wait_for_timeout(250); after = nm()
        swipe(140); a.wait_for_timeout(250)
        check(after != 'Everyday Rewards' and nm() == 'Everyday Rewards', 'a swipe goes to the next card, and back again: ' + after)
        a.screenshot(path=str(SHOTS / 'wallet04-sheet.png'))

        # scan mode: tap the barcode for a white screen that stays on, and back to the same card
        run(a, 'dlgclose')
        a.evaluate('''() => { window.__locks = []; Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: (t) => {
          const l = { type: t, released: false, release() { this.released = true; return Promise.resolve(); }, addEventListener() {} }; window.__locks.push(l); return Promise.resolve(l); } } }); }''')
        run(a, 'walletshow', everyday)
        check(a.locator('.dialog a[href*="everyday.com.au"], .dialog .lc-wallet').count() == 0, 'no Add to Wallet link on the card')
        check(a.evaluate('window.__locks.filter((l) => !l.released).length') == 1, 'the screen stays on while a card is out')
        a.locator('.dialog [data-act="walletscan"]').click(); a.wait_for_timeout(300)
        sc = a.evaluate('''() => { const d = document.querySelector('.dialog.scan'), b = d && d.querySelector('.lc-bars'), r = d && d.getBoundingClientRect();
          return d && { bg: getComputedStyle(d).backgroundColor, full: Math.round(r.width) === innerWidth && Math.round(r.height) === innerHeight, bars: b ? b.getBoundingClientRect().width / innerWidth : 0,
            name: d.querySelector('#dlgT').textContent, num: d.querySelector('.scan-num').textContent, lights: d.querySelectorAll('.lights, .dlg-garland').length,
            inert: document.querySelector('main.main').inert, locks: window.__locks.length, held: window.__locks.filter((l) => !l.released).length }; }''')
        check(sc and sc['bg'] == 'rgb(255, 255, 255)' and sc['full'] and sc['bars'] >= 0.85 and sc['name'] == 'Everyday Rewards' and sc['num'] == '9355 0000 0001 9' and sc['lights'] == 0,
              'scan mode fills the whole screen with white, the barcode at least 85% of its width and the number in big type, no Christmas lights: ' + json.dumps(sc))
        check(sc and sc['locks'] == 1 and sc['held'] == 1 and sc['inert'], 'and asks the phone to keep the screen on: ' + json.dumps(sc))
        a.screenshot(path=str(SHOTS / 'wallet05-scan.png'))
        a.locator('.dialog.scan [data-act="dlgclose"]').click(); a.wait_for_timeout(300)
        check(a.locator('.dialog .lc-sheet').count() == 1 and a.locator('.dialog .lc-ph h2').inner_text() == 'Everyday Rewards' and True, 'Done goes back to the same card')
        a.locator('.dialog [data-act="walletscan"]').click(); a.wait_for_timeout(250); a.keyboard.press('Escape'); a.wait_for_timeout(250)
        check(a.locator('.dialog .lc-sheet').count() == 1 and a.locator('.dialog.scan').count() == 0, 'Escape does the same')
        run(a, 'dlgclose'); check(a.locator('.dialog').count() == 0 and a.evaluate('window.__locks.every((l) => l.released)'), 'putting the card away lets the screen sleep again')
        # the pull tab: the last card used, from Home, Calendar and Out, but not Deals, where they all have tabs
        for v in ('home', 'cal', 'out', 'deals'):
            run(a, 'go', v); a.wait_for_timeout(300)
            n = a.locator('.pull').count()
            check(n == (0 if v == 'deals' else 1), f'the Cards tab on {v}: {n}')
        run(a, 'go', 'home'); a.wait_for_timeout(300)
        check('Everyday Rewards' in a.locator('.pull').get_attribute('aria-label') and a.locator('.pull').bounding_box()['height'] >= 44, 'it holds the card used last')
        a.locator('.pull').click(); a.wait_for_timeout(300)
        check(a.locator('.dialog .lc-bars').count() == 1 and nm() == 'Everyday Rewards', 'and one tap from Home shows its barcode')
        a.screenshot(path=str(SHOTS / 'wallet06-pull.png'))
        run(a, 'dlgclose'); run(a, 'go', 'deals')
        other_id = [c['id'] for c in w if c['prog'] != 'everyday' and c['prog'] in ('flybuys', 'mydans', 'other')][0]
        run(a, 'walletshow', other_id)
        run(a, 'walletshow', everyday)
        act(a, 'walletcopy', everyday); a.wait_for_timeout(200)
        check(a.evaluate('window.__copied') == '9355000000019', 'Copy puts the number on the clipboard')
        act(a, 'walletedit', everyday)
        act(a, 'walletwho', 'both'); act(a, 'walletsave'); a.wait_for_timeout(300)
        check(a.locator('.dialog .lc-ph p').inner_text() == 'Both of us', 'an edit sticks')
        act(a, 'walletedit', everyday); act(a, 'walletdel', everyday); a.wait_for_timeout(300)
        db = a.evaluate("JSON.parse(localStorage.getItem('__fbdb'))")
        check(len(db['hh/settings']['wallet']) == 4 and a.locator('.dialog').count() == 0 and 'Everyday Rewards' not in sec.inner_text(), 'Remove takes it off')
        check(not problems, 'no page errors: ' + str(problems))
        browser.close()
finally:
    server.terminate()
print(f'\n{len(failures)} failed' if failures else '\nall passed')
sys.exit(1 if failures else 0)
