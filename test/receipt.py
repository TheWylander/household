"""Snap a receipt: the photo goes to Gemini (stood in for here), the check-and-split panel, the spends it saves,
and what happens when Gemini isn't switched on, has hit its limit, or the newest model isn't there.
Then App Check: off until its key is in the config, and once it is, set up once with a fresh token for each request."""
import json
import pathlib
import subprocess
import sys
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ai_fake  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'shots'
PORT = 8772 + int(__import__('os').environ.get('HH_PORT_SHIFT', '0'))
BASE = f'http://127.0.0.1:{PORT}/pwa/site/index.html'
TEST_CONFIG = "window.HH_FIREBASE = { apiKey: 'test-key', authDomain: 'test-project.firebaseapp.com', projectId: 'test-project', appId: '1:1:web:1' };"
TODAY = datetime.now(ZoneInfo('Australia/Sydney')).date()
PHOTO = str(ROOT / 'test' / 'photo-sample.png')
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


def snap(page, reply=None, mode='ok', which=0):
    page.evaluate("([r, m]) => { window.__aiReply = r; window.__aiMode = m; window.__aiCalls = []; }", [reply or ai_fake.reply(str(TODAY - timedelta(days=2))), mode])
    page.locator('input[data-change="rcpfile"]').nth(which).set_input_files(PHOTO)
    page.wait_for_timeout(900)


server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = browser.new_context(reduced_motion='reduce', viewport={'width': 402, 'height': 874}, device_scale_factor=2, is_mobile=True, has_touch=True,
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
        a.fill('#sna', 'Robin'); a.fill('#snb', 'Jules'); act(a, 'sme', 'a'); act(a, 'snext'); a.fill('#sbudget', '2000'); act(a, 'snext'); act(a, 'sfinish'); a.wait_for_timeout(500)

        # Jules's phone has notifications on, so a saved receipt pops up there
        a.evaluate("""() => { const d = JSON.parse(localStorage.getItem('__fbdb'));
          d['hh/push'] = { vapid: { pub: 'PUBKEY', d: 'x' }, subs: { pJules: { who: 'b', endpoint: 'https://push.test/j', keys: { p256dh: 'k', auth: 'a' }, vapid: 'PUBKEY', welcomed: true } }, prefs: {}, sent: {}, last: null };
          localStorage.setItem('__fbdb', JSON.stringify(d)); }""")
        a.reload(); a.wait_for_timeout(900)

        # ---------- from Upload ----------
        act(a, 'go', 'settings'); act(a, 'go', 'upload')
        snapcard = a.locator('.snap').inner_text()
        check('Capture a receipt' in snapcard and 'Take a photo' in snapcard and 'Choose from photos' in snapcard and 'Gemini' in snapcard, 'Upload starts with Snap a receipt, and says photos go to Gemini')
        check(a.locator('.snap input[capture="environment"]').count() == 1, 'Take a photo opens the camera')
        a.locator('.snap').screenshot(path=str(SHOTS / 'p11-snap.png'))
        snap(a)
        dlg = a.locator('.dialog').inner_text()
        calls = a.evaluate('window.__aiCalls')
        check('Check the receipt' in dlg and '$52.37' in dlg and '6 items' in dlg and a.input_value('#rcpShop') == 'Coles Artarmon'
              and a.input_value('#rcpDate') == str(TODAY - timedelta(days=2)), 'Gemini reads the shop, date, total and items')
        c = calls[0] if calls else {}
        schema = (c.get('config') or {}).get('responseJsonSchema') or {}
        check(a.evaluate('window.__appCheck') is None and a.evaluate('window.__aiOpts') == {'app': 'hh-ai', 'limited': False} and 'reCAPTCHA' not in snapcard,
              'no App Check key yet: App Check stays off, and the note says nothing about it')
        check(len(calls) == 1 and c.get('model') == 'gemini-3.5-flash-lite' and c.get('mime') == 'image/jpeg' and c.get('size', 0) > 100
              and (c.get('config') or {}).get('responseMimeType') == 'application/json' and set(schema.get('properties', {})) == {'shop', 'date', 'total', 'category', 'items'},
              'one call to the small Gemini model, with a JPEG and a JSON shape to fill')
        check('$52.37' in a.locator('#rcpSum').inner_text() and 'Jules owes Robin $26.19' in a.locator('#rcpSum').inner_text(), 'all shared at first, split our usual way')
        a.locator('.rcp-who').nth(4).click(); a.wait_for_timeout(150)
        s = a.locator('#rcpSum').inner_text()
        check('Shared $36.37' in s and 'Just Robin $16.00, left out' in s and 'Jules owes Robin $18.19' in s, "the razor blades are just Robin's, so they're left out: " + s.replace('\n', ' | '))
        a.locator('.rcp-who').nth(3).click(); a.wait_for_timeout(100); a.locator('.rcp-who').nth(3).click(); a.wait_for_timeout(150)
        s = a.locator('#rcpSum').inner_text()
        check('Shared $31.42' in s and 'Just Jules $4.95' in s and 'Jules owes Robin $20.66' in s and a.locator('[data-act="rcpsave"]').inner_text() == 'Add 2 spends',
              "Jules's milk is hers to pay back in full: " + s.replace('\n', ' | '))
        a.wait_for_timeout(300)
        a.locator('.dialog').screenshot(path=str(SHOTS / 'p12-receipt.png'))
        a.fill('#rcpTotal', '10'); a.dispatch_event('#rcpTotal', 'input'); a.wait_for_timeout(100)
        check('add up to more than the total' in a.locator('#rcpSum').inner_text(), 'a total that is too small is caught as you type')
        act(a, 'rcpsave')
        check('add up to more than the total' in a.locator('.dialog').inner_text() and len(entries(a)) == 0, 'and nothing is saved')
        a.fill('#rcpTotal', '52.37'); a.dispatch_event('#rcpTotal', 'input')
        act(a, 'rcpsave'); a.wait_for_timeout(500)
        es = sorted(entries(a), key=lambda e: -e['amount'])
        check(len(es) == 2 and a.locator('.dialog').count() == 0, 'two spends saved and the panel closes')
        if len(es) == 2:
            sh, her = es
            check(sh['amount'] == 3142 and sh['title'] == 'Coles Artarmon' and sh['payer'] == 'a' and sh['splitA'] == 50 and sh['status'] == 'shared'
                  and sh['items'] == [250, 725, 417, 1750] and sh['notes'][0] == 'Golden Crumpet Rounds 6 Pack' and sh['date'] == str(TODAY - timedelta(days=2)),
                  'the shared spend has each line with its name')
            check(her['amount'] == 495 and her['title'] == 'Coles Artarmon, just Jules' and her['splitA'] == 0 and her['owed'] == {'a': 0, 'b': 495}, 'Jules owes all of her milk')
        check('Saved 2 spends from Coles Artarmon' in a.locator('.toast').inner_text(), 'a note says what was saved')
        evs = (a.evaluate("JSON.parse(localStorage.getItem('__fbdb'))['hh/push']").get('events') or {}).get('a') or []
        e = evs[-1] if evs else {}
        check(len(evs) == 1 and e.get('t') == '💸 Robin added $36.37' and e.get('c') == 3637 and e.get('sh') == 2066 and e.get('b', '').startswith('Coles Artarmon')
              and e.get('b', '').endswith('\nRobin paid · your share $20.66'), 'one pop-up for Jules covers both spends, with her share: ' + json.dumps(e, ensure_ascii=False))

        # ---------- when Gemini can't help ----------
        snap(a, mode='setup')
        dlg = a.locator('.dialog').inner_text()
        check("isn't set up yet" in dlg and 'AI Logic' in dlg and a.locator('.dialog [data-act="rcptype"]').count() == 1, 'not switched on: it says where to turn it on, and offers to type it in')
        act(a, 'rcptype'); a.wait_for_timeout(300)
        check(a.locator('#amtTotal').count() == 1, 'Type it in opens Add a spend')
        check(a.locator('.snap-add input[data-change="rcpfile"]').count() == 1, 'the + screen has Snap a receipt too')
        snap(a, mode='config')
        check("isn't set up yet" in a.locator('.dialog').inner_text() and len(a.evaluate('window.__aiCalls')) == 1, 'set up but not finished (genai config not found): says so, without trying the other model')
        a.locator('.dialog [data-act="dlgclose"]').first.click(); a.wait_for_timeout(200)
        snap(a, mode='quota')
        check('free limit' in a.locator('.dialog').inner_text(), "Gemini's free limit")
        a.locator('.dialog [data-act="dlgclose"]').first.click(); a.wait_for_timeout(200)
        snap(a, mode='missing')
        models = [x['model'] for x in a.evaluate('window.__aiCalls')]
        check(models == ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'] and '$52.37' in a.locator('.dialog').inner_text(), 'if the newest model is not there, the one before it reads it')
        a.locator('.dialog [data-act="dlgclose"]').first.click(); a.wait_for_timeout(200)
        snap(a, mode='unattested')
        check('Set up receipt reading with a token' in a.locator('.dialog').inner_text() and a.locator('.dialog [data-act="aitoken"]').count() == 1, 'Gemini wants App Check and the app has no key yet: says so, and offers the setup')
        a.locator('.dialog [data-act="dlgclose"]').first.click(); a.wait_for_timeout(200)
        snap(a, reply={'shop': '', 'date': '', 'total': 0, 'category': 'Other', 'items': []})
        check("doesn't look like a receipt" in a.locator('.dialog').inner_text(), 'a photo that is not a receipt')
        a.locator('.dialog [data-act="dlgclose"]').first.click(); a.wait_for_timeout(200)
        act(a, 'closeadd'); a.wait_for_timeout(300)
        check(len(entries(a)) == 2, 'nothing else was saved')

        # ---------- the + asks first: capture a receipt, or add a spend ----------
        act(a, 'addpick'); a.wait_for_timeout(200)
        pick = a.locator('.dialog').inner_text()
        check('Capture a receipt' in pick and 'Add a spend' in pick and a.locator('.dialog input[capture="environment"]').count() == 1 and a.evaluate('document.activeElement.type') != 'file',
              'the + asks: capture a receipt (straight to the camera) or add a spend')
        a.locator('.dialog').screenshot(path=str(SHOTS / 'p15-plus-pick.png'))
        act(a, 'pickadd'); a.wait_for_timeout(300)
        check(a.locator('#amtTotal').count() == 1 and a.locator('.dialog').count() == 0, 'Add a spend opens the keypad')
        act(a, 'closeadd'); a.wait_for_timeout(300)
        act(a, 'addpick'); a.wait_for_timeout(200)
        a.evaluate("([r, m]) => { window.__aiReply = r; window.__aiMode = m; window.__aiCalls = []; }", [ai_fake.reply(str(TODAY - timedelta(days=2))), 'ok'])
        a.locator('.dialog input[capture="environment"]').set_input_files(PHOTO); a.wait_for_timeout(900)
        check('Check the receipt' in a.locator('.dialog').inner_text() and '$52.37' in a.locator('.dialog').inner_text(), 'Capture a receipt goes straight to reading it')
        a.locator('.dialog [data-act="dlgclose"]').first.click(); a.wait_for_timeout(200)
        check(len(entries(a)) == 2, 'and nothing is saved until you say so')

        # ---------- items that don't add up to the total still go with the spend ----------
        act(a, 'go', 'settings'); act(a, 'go', 'upload')
        snap(a, reply={'shop': 'Coles Macquarie Park', 'date': str(TODAY), 'total': 30.95, 'category': 'Other', 'items': [
            {'name': 'Bread 650g', 'price': 4}, {'name': 'Eggs 12 Pack', 'price': 7.5}, {'name': 'Chicken Breast 1kg', 'price': 12}, {'name': 'Apples 1kg', 'price': 5.9}]})
        gap = a.locator('#rcpSum').inner_text()
        check('add up to $29.40' in gap and 'other $1.55' in gap and 'one more line' in gap, 'it says when the items come to less than the total, and where the rest goes: ' + gap.replace('\n', ' | '))
        act(a, 'rcpsave'); a.wait_for_timeout(500)
        c = [e for e in entries(a) if e['title'] == 'Coles Macquarie Park']
        check(len(c) == 1 and c[0]['amount'] == 3095 and c[0]['items'] == [400, 750, 1200, 590, 155]
              and c[0]['notes'] == ['Bread 650g', 'Eggs 12 Pack', 'Chicken Breast 1kg', 'Apples 1kg', 'Other on the receipt'],
              "the items go with the spend, plus one line for what they didn't cover: " + json.dumps(c[0] if c else None)[:200])
        snap(a, reply={'shop': 'Woolworths Ryde', 'date': str(TODAY), 'total': 20, 'category': 'Other', 'items': [
            {'name': 'Tim Tam 200g', 'price': 6}, {'name': 'Coffee 200g', 'price': 12}, {'name': 'Milk 2L', 'price': 4}]})
        gap = a.locator('#rcpSum').inner_text()
        check('add up to $22.00' in gap and '$2.00 saved comes off them' in gap, 'and when savings printed at the end make them come to more')
        act(a, 'rcpsave'); a.wait_for_timeout(500)
        w = [e for e in entries(a) if e['title'] == 'Woolworths Ryde']
        check(len(w) == 1 and w[0]['amount'] == 2000 and w[0]['items'] == [546, 1091, 363] and w[0]['notes'] == ['Tim Tam 200g', 'Coffee 200g', 'Milk 2L'],
              'the saving comes off each item in proportion, so they still add up to what was paid: ' + json.dumps(w[0]['items'] if w else None))
        act(a, 'go', 'cal'); act(a, 'selday', str(TODAY)); a.wait_for_timeout(300)
        day = a.locator('#dayCard').inner_text() if a.locator('#dayCard').count() else ''
        check('Chicken Breast 1kg' in day and 'Other on the receipt' in day and 'Tim Tam 200g' in day and '$10.91' in day,
              'the calendar shows what was bought on the day: ' + day.replace('\n', ' | ')[:160])
        a.locator('#dayCard').screenshot(path=str(SHOTS / 'p44-receipt-day.png'))
        act(a, 'go', 'home')

        # ---------- a receipt on a trip's day goes to the trip, and says so ----------
        a.evaluate("""(t) => { const d = JSON.parse(localStorage.getItem('__fbdb'));
          d['hh/settings'].trips = [{ id: 'trip-r', name: 'Hobart', start: t, end: t, budget: null, saved: 0, look: '' }];
          localStorage.setItem('__fbdb', JSON.stringify(d)); }""", str(TODAY))
        a.reload(); a.wait_for_timeout(900)
        act(a, 'go', 'settings'); act(a, 'go', 'upload')
        snap(a, reply={'shop': 'Salamanca Market', 'date': str(TODAY), 'total': 18, 'category': 'Other', 'items': [{'name': 'Scallop pie', 'price': 18}]})
        dl = a.locator('.dialog')
        pressed = [b.inner_text().strip() for b in dl.locator('.trip-pick [aria-pressed="true"]').all()]
        check(pressed == ['Hobart'] and dl.locator('#rcpBudget').count() == 0 and 'out of the monthly budget' in dl.locator('.trip-note').inner_text(),
              'a receipt from a trip day starts on the trip, with no budget box: ' + json.dumps(pressed))
        act(a, 'rcptrip', 'none'); a.wait_for_timeout(200)
        check(dl.locator('#rcpBudget').count() == 1 and dl.locator('.trip-note').count() == 0, 'Day to day brings the budget box back')
        act(a, 'rcptrip', 'trip-r'); a.wait_for_timeout(200)
        act(a, 'rcpsave'); a.wait_for_timeout(500)
        sm = [e for e in entries(a) if e['title'] == 'Salamanca Market']
        check(len(sm) == 1 and sm[0].get('trip') == 'trip-r' and 'to Hobart' in a.locator('.toast').inner_text(), 'it saves into the trip, and the note says so: ' + a.locator('.toast').inner_text())

        # ---------- with App Check's key in the config ----------
        b = ctx.new_page()
        b.on('pageerror', lambda e: problems.append(f'pageerror {e}'))
        b.add_init_script("window.HH_APPCHECK = 'test-recaptcha-key-0123456789abcdefghij'; sessionStorage.setItem('__fbsession', 'robin@example.com');")
        b.goto(BASE); b.wait_for_timeout(300)
        b.reload(); b.wait_for_timeout(900)  # the test double reads who is signed in before this page's own script runs, so once more
        act(b, 'go', 'settings'); act(b, 'go', 'upload')
        hint = b.locator('.snap .hint').inner_text()
        check('reCAPTCHA' in hint and b.locator('.snap .hint a[href="https://policies.google.com/privacy"]').count() == 1
              and b.locator('.snap .hint a[href="https://policies.google.com/terms"]').count() == 1, "the note says Google's reCAPTCHA checks it's our app, with Google's privacy and terms links")
        b.locator('.snap').screenshot(path=str(SHOTS / 'p11b-snap-appcheck.png'))
        snap(b)
        check('$52.37' in b.locator('.dialog').inner_text() and b.evaluate('window.__appCheck') == [{'app': 'hh-ai', 'key': 'test-recaptcha-key-0123456789abcdefghij', 'custom': False, 'debug': None, 'auto': False}]
              and b.evaluate('window.__aiOpts') == {'app': 'hh-ai', 'limited': True},
              'App Check is set up on the receipt app with the reCAPTCHA key, and Gemini gets a fresh one-use token each time')
        b.locator('.dialog [data-act="dlgclose"]').first.click(); b.wait_for_timeout(200)
        snap(b, mode='unattested')
        check("couldn't confirm this is our app" in b.locator('.dialog').inner_text() and b.locator('.dialog [data-act="aitoken"]').count() == 1, 'reCAPTCHA turned down: says why, and offers the token setup')
        b.locator('.dialog [data-act="dlgclose"]').first.click(); b.wait_for_timeout(200)
        snap(b, mode='recaptcha')
        check("couldn't confirm this is our app" in b.locator('.dialog').inner_text() and 'appCheck/recaptcha-error' in b.locator('.dialog .err-why').inner_text(),
              'reCAPTCHA failing on the phone: the same, with the technical reason in small print')
        b.locator('.dialog [data-act="dlgclose"]').first.click(); b.wait_for_timeout(200)
        snap(b, mode='enforce')
        dlg = b.locator('.dialog').inner_text()
        check('until App Check is enforced' in dlg and 'Firebase AI Logic to Enforced' in dlg, 'App Check not enforced yet: says where to switch it on')
        check(len(b.evaluate('window.__appCheck')) == 1, 'App Check is set up once, however many receipts are snapped')
        b.locator('.dialog').screenshot(path=str(SHOTS / 'p13-receipt-appcheck.png'))
        b.locator('.dialog [data-act="dlgclose"]').first.click(); b.wait_for_timeout(200)

        # ---------- iPhones block reCAPTCHA in home screen apps: a saved App Check token instead ----------
        snap(b, mode='recaptcha')
        b.locator('.dialog [data-act="aitoken"]').click(); b.wait_for_timeout(200)
        dlg = b.locator('.dialog').inner_text()
        check('Receipt reading setup' in dlg and 'Manage debug tokens' in dlg and 'never in the app' in dlg, 'the setup says where to make the token, and that it stays private')
        b.fill('#aiTokIn', 'not-a-token'); act(b, 'aitoksave')
        check("doesn't look like an App Check token" in b.locator('.dialog').inner_text(), 'a wrong paste is caught')
        b.locator('.dialog').screenshot(path=str(SHOTS / 'p14-receipt-token.png'))
        tok = '1a2b3c4d-1a2b-4a2b-8a2b-1a2b3c4d5e6f'
        b.fill('#aiTokIn', tok); act(b, 'aitoksave'); b.wait_for_timeout(2600)  # it reopens, since App Check had already started
        check(b.evaluate("JSON.parse(localStorage.getItem('__fbdb'))['hh/ai'].appCheckDebug") == tok and b.evaluate('window.__appCheck') is None, 'saved privately in the household, and the app reopened')
        act(b, 'go', 'settings'); act(b, 'go', 'upload')
        check('token saved' in b.locator('.snap').inner_text() and 'reCAPTCHA' not in b.locator('.snap .hint').inner_text(), 'the snap card says a token is saved')
        snap(b)
        check('$52.37' in b.locator('.dialog').inner_text() and b.evaluate('window.__appCheck') == [{'app': 'hh-ai', 'key': None, 'custom': True, 'debug': tok, 'auto': False}]
              and b.evaluate('window.__aiOpts') == {'app': 'hh-ai', 'limited': True}, 'with the token, App Check skips reCAPTCHA and Gemini reads the receipt')
        b.locator('.dialog [data-act="dlgclose"]').first.click(); b.wait_for_timeout(200)
        snap(b, mode='unattested')
        check('turned down the App Check token' in b.locator('.dialog').inner_text(), 'a token Google turns down: says to check it in the Firebase console')

        browser.close()
finally:
    server.terminate()

print('problems:', '; '.join(problems) if problems else 'none')
print('FAILURES:', len(failures))
sys.exit(1 if failures or problems else 0)
