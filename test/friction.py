"""Less friction: recent spends to add again on Add a spend, Undo after deleting a spend, card, bill or tab item, and
sheets that close with an X or by dragging them down from the top. The clock is held at 6 Dec 2026, so the sheets wear
their December lights and the dates don't depend on the day it runs."""
import json
import os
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
SHOTS.mkdir(exist_ok=True)
PORT = 8818 + int(os.environ.get('HH_PORT_SHIFT', '0'))
BASE = f'http://127.0.0.1:{PORT}/pwa/site/index.html'
TEST_CONFIG = "window.HH_FIREBASE = { apiKey: 'test-key', authDomain: 'test-project.firebaseapp.com', projectId: 'test-project', appId: '1:1:web:1' };"
SYD = ZoneInfo('Australia/Sydney')
NOW = datetime(2026, 12, 6, 10, 0, tzinfo=SYD)
TODAY = NOW.date()
PICKS_URL = 'https://picks.test/picks.json'
PICKS = {'v': 1, 'updated': TODAY.isoformat(), 'next': (TODAY + timedelta(days=16)).isoformat(), 'months': [{'month': TODAY.strftime('%Y-%m'), 'lede': 'Picks.', 'items': [
    {'id': 'carols', 'title': 'Carols by the river, with a sausage sizzle and fireworks at nine', 'kind': 'carols', 'date': (TODAY + timedelta(days=1)).isoformat(),
     'start': '18:00', 'end': '21:30', 'where': 'Riverside Park', 'cost': 'Free', 'free': True, 'top': True, 'why': 'Carols and fireworks.', 'url': 'https://example.org/carols'}],
    'plans': [], 'notes': []}]}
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


def db(page):
    return page.evaluate("JSON.parse(localStorage.getItem('__fbdb'))")


def stored(page):
    """Every stored entry, by id, with the month document it sits in."""
    out = {}
    for k, v in db(page).items():
        if k.startswith('months/'):
            for i, e in (v.get('entries') or {}).items():
                out[i] = (k, e)
    return out


def live(page):
    return {i: v for i, v in stored(page).items() if v[1]}


def spend(page, amount, title=None, cat=None, date=None):
    run(page, 'add')
    page.keyboard.type(amount)
    if title:
        page.fill('#addTitle', title)
    if cat:
        act(page, 'addcat', cat)
    if date:
        page.fill('#addDate', date); page.wait_for_timeout(80)
    act(page, 'saveadd'); page.wait_for_timeout(250)


def chips(page):
    return page.locator('.again .again-chip').all_inner_texts()


def toast_state(page):
    return page.evaluate("""() => { const t = document.getElementById('toast'), b = t.querySelector('.toast-undo'), r = b && b.getBoundingClientRect();
      const hit = r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { shown: t.classList.contains('show'), text: (t.querySelector('.toast-msg') || t).textContent, btn: !!b, h: r ? Math.round(r.height) : 0, w: r ? Math.round(r.width) : 0,
        top: r ? Math.round(r.top) : -1, right: r ? Math.round(r.right) : -1, tappable: !!(hit && b && (hit === b || b.contains(hit))), disabled: !!(b && b.disabled) }; }""")


def touch(page, x, ys, gap=16):
    """A real finger on the screen (through Chrome's own touch input): down at the first point, through the rest, then up."""
    cdp = page.context.new_cdp_session(page)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': ys[0]}]})
    for y in ys[1:]:
        page.wait_for_timeout(gap)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y}]})
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    cdp.detach()


def drag_down(page, y0, dist, steps=8, gap=16, x=None):
    x = x if x is not None else page.viewport_size['width'] / 2
    touch(page, x, [y0 + dist * i / steps for i in range(steps + 1)], gap)


def sheet_box(page):
    return page.evaluate("""() => { const d = document.querySelector('.dialog'); if (!d) return null; const r = d.getBoundingClientRect();
      return { top: r.top, right: r.right, left: r.left, bottom: r.bottom, h: r.height, scroll: d.scrollTop, max: d.scrollHeight - d.clientHeight, drag: d.style.getPropertyValue('--drag') }; }""")


def x_state(page):
    """The sheet's close X: how many, its name and size, where it sits, and that nothing covers it or the title."""
    return page.evaluate("""() => { const d = document.querySelector('.dialog'); if (!d) return null;
      const xs = [...d.querySelectorAll('button[aria-label="Close"]')], x = xs[0], r = x && x.getBoundingClientRect(), s = d.getBoundingClientRect();
      const h = d.querySelector('#dlgT'), hr = h && h.getBoundingClientRect(), g = d.querySelector('.dlg-grab'), gr = g && g.getBoundingClientRect();
      const lit = d.querySelector('.dlg-garland'), lr = lit && lit.getBoundingClientRect(), svg = lit && lit.querySelector('.lights').getBoundingClientRect();
      const hit = r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const over = (a, b) => a && b && b.width > 2 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      return { n: xs.length, w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0, fromRight: r ? Math.round(s.right - r.right) : -1, fromTop: r ? Math.round(r.top - s.top) : -1,
        hit: !!(hit && x && (hit === x || x.contains(hit))), overTitle: !!(over(r, hr) && getComputedStyle(h).position !== 'absolute'), grab: !!g, grabTop: gr ? Math.round(gr.top - s.top) : -1,
        grabBottom: gr ? Math.round(gr.bottom - s.top) : -1, grabCentre: gr ? Math.round(gr.left + gr.width / 2 - (s.left + s.width / 2)) : 99,
        lights: lit ? { top: Math.round(lr.top - s.top), bottom: Math.round(lr.bottom - s.top), svgTop: Math.round(svg.top - s.top), bulbs: lit.querySelectorAll('.b').length } : null,
        xBelowLights: lit && r ? r.top >= lr.bottom - 1 : true }; }""")


server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = browser.new_context(reduced_motion='reduce', viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                  locale='en-AU', timezone_id='Australia/Sydney', service_workers='block')
        ctx.clock.install(time=NOW)
        ctx.add_init_script(path=str(ROOT / 'test' / 'firebase-mock.js'))
        ctx.add_init_script("window.HH_PICKS_URL = '%s'; window.HH_EVENTS_URL = 'https://events.test/none.json'; window.HH_CUTOUT = () => null;" % PICKS_URL)
        ctx.route('**/firebase-config.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body=TEST_CONFIG))
        ctx.route('**/firebase-*-compat.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body='/* test double */'))
        ctx.route('https://fonts.googleapis.com/**', lambda r: r.abort())
        ctx.route('https://raw.githubusercontent.com/**', lambda r: r.abort())
        ctx.route('https://events.test/**', lambda r: r.abort())
        ctx.route(PICKS_URL, lambda r: r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(PICKS)))
        ai_fake.route(ctx)
        a = ctx.new_page()
        a.on('pageerror', lambda e: problems.append(f'pageerror {e}'))
        a.goto(BASE); a.wait_for_timeout(500)
        a.evaluate("() => { localStorage.clear(); localStorage.setItem('__fbrules', JSON.stringify(['robin@example.com', 'jules@example.com'])); }")
        a.reload(); a.wait_for_timeout(600)
        act(a, 'aumode', 'create'); a.fill('#auemail', 'robin@example.com'); a.fill('#aupw', 'correct horse 1'); act(a, 'aucreate')
        a.evaluate("(e) => window.__fbVerify(e)", 'robin@example.com'); act(a, 'auverified'); a.wait_for_load_state('load'); a.wait_for_timeout(700)
        a.fill('#sna', 'Robin'); a.fill('#snb', 'Jules'); act(a, 'sme', 'a'); act(a, 'snext'); act(a, 'snext')
        for c in ['Groceries', 'Eating out', 'Transport']:
            act(a, 'scat', c)
        act(a, 'sfinish'); a.wait_for_timeout(500)
        check(a.evaluate('new Date().toISOString().slice(0, 10)') == '2026-12-05' and a.evaluate("document.documentElement.classList.contains('xmas')"),
              'the clock is held at Sun 6 Dec 2026, 10am in Sydney, with December dressed')

        # ================= 1. recent spends, again =================
        run(a, 'add')
        check(a.locator('#amtTotal').count() == 1 and a.locator('.again').count() == 0, 'with no spends yet, Add a spend has no row of recent ones')
        act(a, 'closeadd')
        days = lambda n: (TODAY - timedelta(days=n)).isoformat()
        spend(a, '5.5', 'Coffee', 'Eating out', days(3))
        spend(a, '5.5', 'coffee ', 'Eating out', days(2))
        spend(a, '5.5', 'Coffee', 'Eating out', days(1))
        spend(a, '12', 'Parking', 'Transport', days(10))
        spend(a, '12', 'Parking', 'Transport', days(9))
        spend(a, '6', 'Coffee', 'Eating out', days(8))              # the same note, another amount: its own chip
        spend(a, '5.5', 'Coffee', 'Groceries', days(7))             # and another category
        spend(a, '82.15', 'Fruit shop', 'Groceries', days(5))
        spend(a, '40', 'Dinner at Joe\'s', 'Eating out', days(6))
        spend(a, '19.9', 'Car wash', 'Transport', days(20))
        spend(a, '7', 'Ferry', 'Transport', days(30))               # the 7th most used: one too many
        spend(a, '33', 'Old one', 'Groceries', days(75))            # too long ago
        spend(a, '5+6', None, 'Eating out', days(4))                # a day added up line by line
        before = live(a)
        check(len(before) == 13, f'13 spends saved to start with: {len(before)}')
        run(a, 'add')
        got = chips(a)
        flat = [' '.join(c.split()) for c in got]
        check(len(got) == 6, f'up to 6 recent spends: {flat}')
        check(flat[:2] == ['Coffee $5.50', 'Parking $12.00'], 'most used first: Coffee 3 times, then Parking twice: ' + str(flat[:2]))
        check(flat[2:] == ['Fruit shop $82.15', "Dinner at Joe's $40.00", 'Coffee $5.50', 'Coffee $6.00'],
              'then one of each by the most recent, a different category or amount being its own: ' + str(flat[2:]))
        check(not any('Old one' in c or 'Car wash' in c or 'Ferry' in c or '$11.00' in c for c in flat), 'not the one from 75 days ago, the 7th and 8th, or the day added up line by line')
        check(a.get_by_role('button', name='Coffee $5.50, Eating out', exact=True).count() == 1 and a.locator('.again h2').inner_text() == 'Again',
              'each chip says its category to a screen reader, under an "Again" heading')
        hs = a.evaluate("[...document.querySelectorAll('.again-chip')].map((c) => Math.round(c.getBoundingClientRect().height))")
        check(all(h >= 44 for h in hs), f'every chip is at least 44px tall: {hs}')
        # change who paid, the day and the split first: a chip leaves them be
        act(a, 'addpayer', 'both'); a.fill('#addDate', days(1)); a.wait_for_timeout(80); act(a, 'addsplit', 'custom'); act(a, 'addstep', '5')
        a.locator('.again-chip').nth(1).click(); a.wait_for_timeout(250)
        check(a.inner_text('#amtTotal') == '$12.00' and a.input_value('#addTitle') == 'Parking' and a.locator('[data-act="addcat"][data-arg="Transport"][aria-pressed="true"]').count() == 1,
              'a tap fills in the amount, the category and the note')
        check(a.locator('[data-act="addpayer"][data-arg="both"][aria-pressed="true"]').count() == 1 and a.input_value('#addDate') == days(1) and 'Robin 55%' in a.inner_text('.stepper output'),
              'and leaves who paid, the day and the split as they were')
        check(len(live(a)) == 13 and a.locator('#saveBtn').inner_text() == 'Save $12.00', "and doesn't save: it waits for Save")
        a.locator('.again-chip').nth(0).click(); a.wait_for_timeout(250)
        check(a.inner_text('#amtTotal') == '$5.50' and a.input_value('#addTitle') == 'Coffee' and a.locator('[data-act="addcat"][data-arg="Eating out"][aria-pressed="true"]').count() == 1,
              'another tap swaps in the other spend')
        a.evaluate('window.scrollTo(0, 0)'); a.wait_for_timeout(150)
        a.screenshot(path=str(SHOTS / 'add-recents.png'))
        act(a, 'saveadd'); a.wait_for_timeout(300)
        new = [v[1] for i, v in live(a).items() if i not in before]
        check(len(new) == 1 and new[0]['amount'] == 550 and new[0]['title'] == 'Coffee' and new[0]['category'] == 'Eating out' and new[0]['date'] == days(1)
              and new[0]['payer'] == 'both' and new[0]['splitA'] == 55, 'Save saves it with what was checked: ' + json.dumps({k: new[0].get(k) for k in ('amount', 'title', 'category', 'date', 'payer', 'splitA')} if new else None))
        # editing a spend has no row
        run(a, 'edit', new[0]['id'] if new else '')
        check(a.locator('#addTitle').count() == 1 and a.locator('.again').count() == 0, 'editing a spend shows no recent spends')
        act(a, 'closeadd')
        # 320px wide: one row that scrolls sideways
        a.set_viewport_size({'width': 320, 'height': 640}); a.wait_for_timeout(200)
        run(a, 'add')
        fit = a.evaluate("""() => { const row = document.querySelector('.again-row'), cs = [...row.querySelectorAll('.again-chip')].map((c) => c.getBoundingClientRect());
          return { page: document.documentElement.scrollWidth, vw: innerWidth, rows: new Set(cs.map((r) => Math.round(r.top))).size, minH: Math.min(...cs.map((r) => r.height)),
            scrolls: row.scrollWidth > row.clientWidth && getComputedStyle(row).overflowX === 'auto', rowRight: Math.round(row.getBoundingClientRect().right), first: Math.round(cs[0].left) }; }""")
        check(fit['page'] <= fit['vw'] and fit['rows'] == 1 and fit['minH'] >= 44 and fit['scrolls'] and fit['rowRight'] <= fit['vw'] and fit['first'] >= 0,
              'at 320px the chips sit in one row that scrolls sideways, and the page itself does not: ' + json.dumps(fit))
        a.screenshot(path=str(SHOTS / 'add-recents-320.png'))
        act(a, 'closeadd')
        a.set_viewport_size({'width': 390, 'height': 844}); a.wait_for_timeout(200)

        # ================= 2. undo after deleting =================
        fruit = [v for i, v in live(a).items() if v[1]['title'] == 'Fruit shop'][0]
        cid, cdoc, craw = fruit[1]['id'], fruit[0], fruit[1]

        def delete_from_edit(e):
            act(a, 'go', 'cal'); act(a, 'selday', e['date'])
            a.locator(f'#dayCard [data-act="edit"][data-arg="{e["id"]}"]').click(); a.wait_for_timeout(200)
            act(a, 'deladd')
            txt = a.locator('.dialog').inner_text()
            act(a, 'dlgdelete'); a.wait_for_timeout(300)
            return txt

        txt = delete_from_edit(craw)
        check('few seconds to undo' in txt and "can't be undone" not in txt, 'the check before deleting says it can be undone')
        t = toast_state(a)
        check(stored(a)[cid][1] is None, 'deleted')
        check(t['shown'] and t['text'] == 'Deleted Fruit shop, $82.15' and t['btn'], 'a note says what was deleted, with Undo: ' + json.dumps(t))
        undo = a.locator('#toast').get_by_role('button', name='Undo deleting Fruit shop, $82.15', exact=True)
        check(undo.count() == 1 and t['h'] >= 44 and t['w'] >= 44 and 0 <= t['top'] < 120 and t['right'] <= 390 and t['tappable'],
              'Undo is a real button, named for what it undoes, 44px or more, at the top of the screen with nothing over it: ' + json.dumps(t))
        a.screenshot(path=str(SHOTS / 'undo-toast.png'))
        a.clock.fast_forward(5000); a.wait_for_timeout(100)
        check(toast_state(a)['shown'], 'still there after 5 seconds')
        undo.click(); a.wait_for_timeout(400)
        back = stored(a)[cid]
        check(back[0] == cdoc and back[1] == craw, 'Undo puts it back exactly as it was: the same id, data and month: ' + str(back[0]))
        check('Put back Fruit shop' in toast_state(a)['text'] and not toast_state(a)['btn'] and '$82.15' in a.locator('#dayCard').inner_text(), 'a note says it is back, and it shows again')
        # and if nobody taps it
        delete_from_edit(craw)
        check(toast_state(a)['shown'] and toast_state(a)['btn'], 'deleted again, with Undo')
        a.clock.fast_forward(8200); a.wait_for_timeout(300)
        t = toast_state(a)
        check(not t['shown'] and (t['disabled'] or not t['btn']) and not t['tappable'], 'after 8 seconds the note goes, and its Undo with it: ' + json.dumps(t))
        check(stored(a)[cid][1] is None, 'so it stays deleted')
        # a payment, removed from the day's list
        act(a, 'go', 'home'); act(a, 'settle'); act(a, 'dlgsettle'); a.wait_for_timeout(300)
        pay = [v for v in live(a).values() if v[1]['kind'] == 'settlement'][0]
        act(a, 'go', 'cal'); act(a, 'selday', TODAY.isoformat())
        a.locator(f'#dayCard [data-act="delentry"][data-arg="{pay[1]["id"]}"]').click(); a.wait_for_timeout(200); act(a, 'dlgdelete'); a.wait_for_timeout(300)
        check(stored(a)[pay[1]['id']][1] is None and toast_state(a)['text'].startswith('Deleted the payment of $'), 'removing a payment offers Undo: ' + toast_state(a)['text'])
        a.locator('#toast .toast-undo').click(); a.wait_for_timeout(400)
        check(stored(a)[pay[1]['id']] == pay, 'and puts it back')
        spend(a, '20', 'Pizza', 'Eating out')

        # a loyalty card
        act(a, 'go', 'deals'); a.wait_for_timeout(300)
        for prog, num in (('everyday', '9355 0000 0001 9'), ('flybuys', '6008943012345678')):
            act(a, 'walletadd'); a.select_option('#lcProg', prog); a.wait_for_timeout(150); a.fill('#lcNumIn', num); act(a, 'walletsave'); a.wait_for_timeout(300)
            run(a, 'dlgclose')
        w0 = db(a)['hh/settings']['wallet']
        ev = [c for c in w0 if c['prog'] == 'everyday'][0]
        run(a, 'walletedit', ev['id']); act(a, 'walletdel', ev['id']); a.wait_for_timeout(300)
        check(len(db(a)['hh/settings']['wallet']) == 1 and toast_state(a)['text'] == 'Deleted Everyday Rewards' and toast_state(a)['btn'], 'removing a loyalty card offers Undo')
        a.locator('#toast .toast-undo').click(); a.wait_for_timeout(400)
        check(db(a)['hh/settings']['wallet'] == w0, 'Undo puts the card back as it was, in the same place')
        # a regular bill
        run(a, 'billsopen')
        a.fill('#billName', 'Strata'); a.fill('#billAmt', '1516.25'); a.fill('#billFrom', (TODAY + timedelta(days=12)).isoformat()); act(a, 'billadd'); a.wait_for_timeout(300)
        a.fill('#billName', 'Car insurance'); a.fill('#billAmt', '640'); a.fill('#billFrom', (TODAY + timedelta(days=20)).isoformat()); act(a, 'billadd'); a.wait_for_timeout(300)
        b0 = db(a)['hh/settings']['bills']
        a.locator(f'.dialog [data-act="billdel"][data-arg="{b0[0]["id"]}"]').click(); a.wait_for_timeout(300)
        t = toast_state(a)
        check(len(db(a)['hh/settings']['bills']) == 1 and t['text'] == 'Deleted Strata' and t['tappable'], 'removing a bill offers Undo, above the open sheet: ' + json.dumps(t))
        a.locator('#toast .toast-undo').click(); a.wait_for_timeout(400)
        check(db(a)['hh/settings']['bills'] == b0 and 'Strata' in a.locator('.dialog').inner_text(), 'Undo puts the bill back in its place')
        run(a, 'dlgclose')
        # a spend on a day tab
        run(a, 'go', 'tab')
        if a.locator('[data-act="tabstart"]').count():
            act(a, 'tabstart')
        a.fill('#tabAmt', '12.50'); a.fill('#tabLabel', 'Ice cream'); act(a, 'tabadd'); a.wait_for_timeout(300)
        items0 = db(a)['hh/tab']['items']
        iid = [k for k, v in items0.items() if v][0]
        a.locator(f'[data-act="tabdel"][data-arg="{iid}"]').click(); a.wait_for_timeout(300)
        check(db(a)['hh/tab']['items'][iid] is None and toast_state(a)['text'] == 'Deleted Ice cream, $12.50', 'removing a spend from the day tab offers Undo')
        a.locator('#toast .toast-undo').click(); a.wait_for_timeout(400)
        check(db(a)['hh/tab']['items'] == items0 and 'Ice cream' in a.locator('#app').inner_text(), 'and puts it back on the tab')
        act(a, 'tabdiscard'); act(a, 'dlgtabdiscard'); a.wait_for_timeout(300)
        # at 320px the note still fits
        a.set_viewport_size({'width': 320, 'height': 640}); a.wait_for_timeout(150)
        act(a, 'go', 'home'); run(a, 'billsopen')
        a.locator('.dialog [data-act="billdel"]').first.click(); a.wait_for_timeout(300)
        fit = a.evaluate("() => { const r = document.getElementById('toast').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), innerWidth]; }")
        check(fit[0] >= 0 and fit[1] <= fit[2] and toast_state(a)['tappable'], f'at 320px the note and its Undo fit on the screen: {fit}')
        a.locator('#toast .toast-undo').click(); a.wait_for_timeout(300); run(a, 'dlgclose')
        a.set_viewport_size({'width': 390, 'height': 844}); a.wait_for_timeout(150)

        # ================= 3. sheets: an X, and drag down to close =================
        act(a, 'go', 'home')
        ent = [v[1] for v in live(a).values() if v[1]['title'] == 'Parking'][0]
        card = db(a)['hh/settings']['wallet'][0]['id']
        a.evaluate("() => { const s = document.createElement('style'); s.id = 'noToast'; s.textContent = '#toast { display: none !important; }'; document.head.appendChild(s); }")
        openers = [('addpick', None, 'Add'), ('billsopen', None, 'Regular bills'), ('settle', None, 'Settle up'), ('delentry', ent['id'], 'Delete this spend?'),
                   ('walletadd', None, 'Add a card'), ('walletshow', card, 'Everyday Rewards'), ('walletedit', card, 'Edit card'), ('saleadd', TODAY.isoformat(), 'Add a sale day'),
                   ('watchopen', None, 'Our watch list'), ('shoplist', None, 'Weekend shopping list'), ('a2hs', None, 'Put Two of Us on your Home Screen'),
                   ('hhdelete', None, 'Delete your household?'), ('aitoken', None, 'Receipt reading setup'), ('ghtoken', None, 'Instant pop-ups'),
                   ('inscat', 'Eating out', 'Eating out'), ('outpick', TODAY.strftime('%Y-%m') + ':carols', 'Carols by the river')]
        act(a, 'go', 'out'); a.wait_for_timeout(600); act(a, 'go', 'home')
        for width in (390, 320):
            a.set_viewport_size({'width': width, 'height': 844 if width == 390 else 640}); a.wait_for_timeout(150)
            for opener, arg, title in openers:
                run(a, opener, arg)
                name = a.locator('.dialog #dlgT').inner_text() if a.locator('.dialog #dlgT').count() else ''
                if not a.locator('.dialog').count() or title not in name:
                    check(False, f'{width}px: {opener} opens its sheet ({name!r})'); run(a, 'dlgclose'); continue
                s = x_state(a)
                ok = s['n'] == 1 and s['w'] >= 44 and s['h'] >= 44 and s['fromRight'] <= 32 and s['fromTop'] <= 110 and s['hit'] and not s['overTitle'] and s['grab'] and abs(s['grabCentre']) <= 1
                if s['lights']:
                    ok = ok and s['lights']['bulbs'] == 12 and s['grabBottom'] <= s['lights']['svgTop'] + 6 and s['xBelowLights']
                check(ok, f'{width}px, {title}: one 44px X at the top right, clear of the title, a grabber, and the lights along the top' + ('' if ok else ': ' + json.dumps(s)))
                if width == 390 and opener == 'walletshow':
                    a.screenshot(path=str(SHOTS / 'sheet-close-card.png'))
                if width == 390 and opener == 'outpick':
                    a.screenshot(path=str(SHOTS / 'sheet-close-out.png'))
                if width == 320 and opener == 'settle':
                    a.screenshot(path=str(SHOTS / 'sheet-close-320.png'))
                a.locator('.dialog button[aria-label="Close"]').click(); a.wait_for_timeout(200)
                check(a.locator('.dialog').count() == 0, f'{width}px, {title}: the X closes it')
        a.set_viewport_size({'width': 390, 'height': 844}); a.wait_for_timeout(150)
        run(a, 'settle')
        a.screenshot(path=str(SHOTS / 'sheet-close.png'))
        # drag it down by the grabber
        top = sheet_box(a)['top']
        drag_down(a, top + 6, 260)
        check(a.locator('.dialog').count() == 0, 'dragged down from its grabber, the sheet closes')
        run(a, 'billsopen'); top = sheet_box(a)['top']
        drag_down(a, top + 40, 200, x=120)
        check(a.locator('.dialog').count() == 0, 'from beside its heading too')
        # a little tug, slowly, and it settles back
        run(a, 'settle'); top = sheet_box(a)['top']
        drag_down(a, top + 8, 40, steps=10, gap=60)
        s = sheet_box(a)
        check(a.locator('.dialog').count() == 1 and s and s['drag'] == '0px' and abs(s['top'] - top) < 2, 'a small, slow pull lets go and the sheet settles back: ' + json.dumps(s))
        # dragging up, or starting lower down, doesn't close it
        touch(a, 195, [top + 10 + 20 * i for i in range(0, -6, -1)])
        drag_down(a, top + 200, 250)
        check(a.locator('.dialog').count() == 1, 'dragging up, or down from lower in the sheet, leaves it open')
        run(a, 'dlgclose')
        # a long sheet, scrolled down: a pull scrolls it back up and doesn't close it
        a.set_viewport_size({'width': 390, 'height': 520}); a.wait_for_timeout(150)
        run(a, 'billsopen'); a.wait_for_timeout(150)
        s = sheet_box(a)
        check(s['max'] > 150, f'the bills sheet scrolls on a short screen: {s["max"]}px')
        a.evaluate("document.querySelector('.dialog').scrollTop = 150"); a.wait_for_timeout(100)
        top = sheet_box(a)['top']
        drag_down(a, top + 12, 220)
        a.wait_for_timeout(400)
        s = sheet_box(a)
        check(a.locator('.dialog').count() == 1 and s['scroll'] < 150, 'scrolled down, a pull from the top scrolls the sheet back up and leaves it open: ' + json.dumps(s))
        a.evaluate("document.querySelector('.dialog').scrollTop = 0"); a.wait_for_timeout(100)
        drag_down(a, top + 6, 220)
        check(a.locator('.dialog').count() == 0, 'back at its top, the same pull closes it')
        a.set_viewport_size({'width': 390, 'height': 844}); a.wait_for_timeout(150)
        # reduced motion: it goes at once; otherwise it slides away first
        run(a, 'settle'); top = sheet_box(a)['top']
        drag_down(a, top + 6, 260)
        check(a.locator('.dialog').count() == 0, 'with reduced motion the sheet goes as soon as it is let go')
        a.emulate_media(reduced_motion='no-preference'); a.wait_for_timeout(100)
        run(a, 'settle'); top = sheet_box(a)['top']
        drag_down(a, top + 6, 260)
        sliding = a.locator('.dialog.leaving').count()
        a.wait_for_timeout(450)
        check(sliding == 1 and a.locator('.dialog').count() == 0, 'with motion it slides down out of the way, then goes')
        a.emulate_media(reduced_motion='reduce'); a.wait_for_timeout(100)
        # scan mode keeps its own Done, with no X, no grabber, and no pulling it away
        run(a, 'walletshow', card); act(a, 'walletscan', card)
        check(a.locator('.dialog.scan').count() == 1 and a.locator('.dialog.scan .dlg-grab, .dialog.scan .dlg-x, .dialog.scan [aria-label="Close"]').count() == 0,
              'the full-screen scan has no X or grabber, just its Done')
        drag_down(a, 20, 300)
        check(a.locator('.dialog.scan').count() == 1, 'and a pull down leaves it be')
        run(a, 'dlgclose'); run(a, 'dlgclose')

        # ================= 5. spends from the card statement can be deleted too, and stay gone =================
        a.evaluate("() => { const s = document.getElementById('noToast'); if (s) s.remove(); }")
        d1, d2, d3 = (TODAY - timedelta(days=3)), (TODAY - timedelta(days=2)), (TODAY - timedelta(days=1))
        csv = ('Bank Account,Date,Narrative,Debit Amount,Credit Amount,Balance,Categories,Serial\n'
               '732-000 123456,%s,"DAN MURPHYS 4411 NEWTOWN",61.20,,,OTHER,\n'
               '732-000 123456,%s,"PARKING METER SYDNEY",9.00,,,OTHER,\n'
               '732-000 123456,%s,"KMART 1021 BROADWAY",23.50,,,OTHER,\n') % (d1.strftime('%d/%m/%Y'), d2.strftime('%d/%m/%Y'), d3.strftime('%d/%m/%Y'))
        f = pathlib.Path(__import__('tempfile').mkdtemp()) / 'statement.csv'
        f.write_text(csv)
        run(a, 'go', 'upload')
        a.set_input_files('input[data-change="importfile"]', str(f)); a.wait_for_timeout(1200)
        imp = {v[1]['amount']: v[1] for i, v in live(a).items() if v[1].get('source') == 'import'}
        check(sorted(imp) == [900, 2350, 6120], 'three spends came in from the statement: ' + str(sorted(imp)))
        kmart = imp[2350]
        run(a, 'mark', kmart['id'] + '|personal'); a.wait_for_timeout(300)
        check(live(a)[kmart['id']][1]['status'] == 'personal', 'one is marked as just one person\'s')
        for e, label in ((imp[6120], 'to check'), (live(a)[kmart['id']][1], 'personal')):
            run(a, 'edit', e['id']); a.wait_for_timeout(300)
            check(a.locator('[data-act="markadd"]').count() == (1 if label == 'to check' else 1) and a.locator('[data-act="deladd"]').count() == 1,
                  f'a statement spend that is {label} has Delete this spend when you edit it')
            if label == 'to check':
                a.locator('[data-act="deladd"]').scroll_into_view_if_needed(); a.wait_for_timeout(200)
                a.screenshot(path=str(SHOTS / 'import-delete-edit.png'))
                gap = a.evaluate("() => { const m = document.querySelector('[data-act=markadd]').getBoundingClientRect(), d = document.querySelector('[data-act=deladd]').getBoundingClientRect(); return [Math.round(m.height), Math.round(d.height), Math.round(d.top - m.bottom)]; }")
                check(gap[0] >= 44 and gap[1] >= 44 and gap[2] >= 0, 'Mark it and Delete are each 44px tall and do not overlap: ' + str(gap))
            act(a, 'deladd')
            if label == 'to check':
                a.wait_for_timeout(300); a.screenshot(path=str(SHOTS / 'import-delete-dialog.png'))
            txt = a.locator('.dialog').inner_text()
            check("won't come back if the statement is uploaded again" in txt and 'undo' in txt, 'and the check says it stays gone and can be undone: ' + txt.replace('\n', ' | '))
            act(a, 'dlgdelete'); a.wait_for_timeout(300)
            check(stored(a)[e['id']][1] is None, f'the {label} one is deleted')
        a.clock.fast_forward(8200); a.wait_for_timeout(300)
        before = {i for i, v in live(a).items() if v[1].get('source') == 'import'}
        run(a, 'go', 'upload')
        a.set_input_files('input[data-change="importfile"]', str(f)); a.wait_for_timeout(1200)
        after = {i for i, v in live(a).items() if v[1].get('source') == 'import'}
        check(after == before and imp[6120]['id'] not in after and kmart['id'] not in after, 'uploading the same statement again brings neither back, and adds nothing twice: ' + str(sorted(after - before)))
        # Undo works for these too
        run(a, 'edit', imp[900]['id']); a.wait_for_timeout(300); act(a, 'deladd'); act(a, 'dlgdelete'); a.wait_for_timeout(300)
        t = toast_state(a)
        check(t['shown'] and t['text'] == 'Deleted Parking Meter Sydney, $9.00' and t['h'] >= 44 and t['tappable'], 'a statement spend gets the same Undo note: ' + json.dumps(t))
        a.locator('#toast').get_by_role('button', name='Undo deleting Parking Meter Sydney, $9.00', exact=True).click(); a.wait_for_timeout(400)
        check(live(a).get(imp[900]['id'], (0, None))[1] == imp[900], 'and Undo puts a statement spend back exactly as it was')
        check(not problems, 'no page errors: ' + str(problems))
        browser.close()
finally:
    server.terminate()
print(f'\n{len(failures)} failed' if failures else '\nall passed')
sys.exit(1 if failures or problems else 0)
