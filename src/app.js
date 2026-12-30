/* Our household: screens, shared storage and actions. Needs logic.js (window.L). */
(function () {
  'use strict';
  const L = window.L;
  const root = document.getElementById('app');
  const toastEl = document.getElementById('toast');

  /* Colour schemes: the whole app's palette, plus each person's colour options. Filled in at build time from design/schemes.json. */
  const SCHEMES = /*__SCHEMES__*/{};
  /* December's drawings (design/xmas-art), filled in by the build: name to SVG. */
  const XART = /*__XART__*/{};
  /* Your own starting values (names, card, rent). Filled in at build time for the private Claude version only,
     so the public PWA code carries no names or money. */
  const PRESET = /*__PRESET__*/null;
  /* Christmas is a season, not a pick: it isn't offered with the schemes, it comes on by itself (see xmasOn). */
  const SCHEME_KEYS = Object.keys(SCHEMES).filter((k) => k !== 'xmas' && k.indexOf('trip-') !== 0);
  const COLOUR_KEYS = ['cobalt', 'coral', 'marigold', 'fern'];
  const VAR_MAP = { ground: '--ground', card: '--card', ink: '--ink', ink2: '--ink2', line: '--line', dash: '--dash', input: '--input', track: '--track',
    hi: '--marigold', hiSoft: '--marigold-soft', add: '--coral', errSoft: '--coral-soft', danger: '--coral-deep', ok: '--fern', okSoft: '--fern-soft', focus: '--cobalt', focusSoft: '--cobalt-soft',
    text: '--text', text2: '--text2', onInk: '--on-ink' };
  const SUGGESTED = ['Groceries', 'Eating out', 'Date night', 'Home', 'Bills', 'Transport', 'Travel', 'Health', 'Gifts', 'Pets'];

  /* ---------- small helpers ---------- */
  const noop = () => {};
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const today = () => L.ymd(new Date());
  const uid = (p) => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
  const sumAmt = (list) => list.reduce((t, e) => t + (e.amount || 0), 0);
  const ymKey = (y, m) => y + '-' + L.pad(m + 1);
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }
  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* storage off */ } }
  function deepMerge(t, s) {
    Object.keys(s).forEach((k) => {
      const v = s[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) deepMerge(t[k], v);
      else t[k] = clone(v);
    });
    return t;
  }
  function setPath(obj, path, val) {
    const parts = path.split('.');
    let o = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (o[parts[i]] == null || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
      o = o[parts[i]];
    }
    o[parts[parts.length - 1]] = val;
  }
  const centsToStr = (c) => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));

  const ICON = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    tree: '<path d="M12 2.8 16.6 9h-2.4l3.8 5h-2.6l3.4 4.6H5.2L8.6 14H6l3.8-5H7.4z"/><path d="M12 18.6v2.6"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
    alert: '<path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17v.01"/>',
    case: '<rect x="3.5" y="7" width="17" height="12.5" rx="2.5"/><path d="M8.5 7V5.2c0-.9.7-1.7 1.6-1.7h3.8c.9 0 1.6.8 1.6 1.7V7"/><path d="M8 11v5M16 11v5"/>',
    left: '<path d="M15 5l-7 7 7 7"/>',
    right: '<path d="M9 5l7 7-7 7"/>',
    del: '<path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/>',
    bin: '<path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v5.5M14 11v5.5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    duo: '<circle cx="8.5" cy="12" r="5.5"/><circle cx="15.5" cy="12" r="5.5"/>',
    chart: '<path d="M4 20h16"/><path d="M7 16.5V12M12 16.5V6.5M17 16.5V9.5"/>',
    cart: '<path d="M3 4.5h2.4l2.2 10a1.6 1.6 0 0 0 1.6 1.3h8.3a1.6 1.6 0 0 0 1.6-1.2L20.6 8H6.2"/><circle cx="9.6" cy="19.6" r="1.4"/><circle cx="17" cy="19.6" r="1.4"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 2.2H4.4z"/><path d="M10 20.6a2.1 2.1 0 0 0 4 0"/>',
    up: '<path d="M12 19V6M6 11.5 12 5.5l6 6"/>',
    sort: '<path d="M8 19V5M4.5 8.5 8 5l3.5 3.5"/><path d="M16 5v14M12.5 15.5 16 19l3.5-3.5"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    scan: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M8 8.5v7M11 8.5v7M13.5 8.5v7M16 8.5v7"/>',
    sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2 5.5 5.5"/>',
    camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.5" r="3.6"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16.5 15 11l-8 8.5"/>',
    pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
    tag: '<path d="M3.5 12.3V4.5a1 1 0 0 1 1-1h7.8l8.2 8.2a1.6 1.6 0 0 1 0 2.2l-6.1 6.1a1.6 1.6 0 0 1-2.2 0z"/><circle cx="8.3" cy="8.3" r="1.6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8M18.5 18.5l-1.8-1.8M7.3 7.3 5.5 5.5"/><circle cx="12" cy="12" r="6.3"/>'
  };
  const icon = (n) => '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[n] + '</svg>';

  /* ---------- update notes ---------- */
  /* Claude's draft note for each update, newest first. Whoever set the app up edits it on a page only they see and
     decides when the other person gets it; edits live in hh/news. The other person sees the newest shown note once,
     or as a few things to try straight after the welcome. */
  const RELEASES_ALL = [
    { id: '2026-12-30', date: '2026-12-30', title: 'Discounts and Boost cards', items: [
      ['tag', 'Money off at the end counts.', 'When a receipt takes a discount off the whole bill, the app now shows it: each item at its price, then the discount on its own line. If it was missed, type it in the Discount box and the total drops.'],
      ['duo', 'Shared out fairly.', 'If some things are just one person\'s, the discount is shared across everything, so they get their part of it too.'],
      ['check', 'Boost cards scan.', 'A Boost card\'s barcode holds more than the number under it. Ours now matches, so the till finds your card.']
    ] },
    { id: '2026-12-24', date: '2026-12-24', title: 'A new look', items: [
      ['home', 'The month at a glance.', 'Home shows a column for each day in our two colours, with bills still to come hatched. Press and slide along it to read any day. The top is in your own colour on your phone.'],
      ['plus', 'Quicker to add.', 'The + opens straight on the keypad. Type the amount, what it was and who paid, then Save. The camera button reads a receipt.'],
      ['scan', 'Cards in one tap.', 'The Cards tab above the bar brings up the loyalty card you used last, barcode first, with the others as tabs along its top. In Deals each card has its own tab.'],
      ['tag', 'Deals, sooner.', 'The week\'s specials start near the top. Gift cards and OzBargain have their own tabs.']
    ] },
    { id: '2026-12-15-2', date: '2026-12-15', title: 'Trips, better on the day and after', items: [
      ['case', 'What you can spend there.', 'A trip now shows what\'s left for spending there and about how much a day. Flights and stays booked before you go are counted, but kept to one side.'],
      ['cal', 'Day by day.', 'A strip of the trip\'s days, each tapping to that day. The Calendar marks the trip\'s days, and the month shows day to day and the trip apart.'],
      ['check', 'Card spends from the trip.', 'When the statement brings in spends from the trip\'s days, the app offers to move them in, all at once or one by one. Nothing moves until you tap.'],
      ['star', 'A look for each trip.', 'Pick a look when you make a trip: Coast and vines, Beach, City or Snow. The app wears it on the trip\'s days. Switch it off in Settings.'],
      ['heart', 'When it\'s done.', 'A finished trip shows how it went: nights, about how much a day, where most went, and what it did to who owes who.']
    ] },
    { id: '2026-12-15', date: '2026-12-15', title: 'Trips', items: [
      ['case', 'Trips, kept apart.', 'Tap the suitcase on the Calendar to make a trip: a name, the dates and a budget if you like. Trip spends stay out of the monthly budget and Insights, and still count in who owes who.'],
      ['plus', 'Adding while you\'re away.', 'During a trip the + starts on it, so spends land in the trip by themselves. Tap Day to day to keep one out. Edit moves any spend in or out of a trip.'],
      ['star', 'A goal can become a trip.', 'If you set a goal, the Trips page offers to turn it into a trip, with its target as the trip budget.']
    ] },
    { id: '2026-12-14', date: '2026-12-14', title: 'Search your spends', items: [
      ['search', 'Find any spend.', 'Tap the magnifier on the Calendar and type what you remember: a name, a note, the bank\'s words, who paid, a month or an amount like 42.50. You\'ll see how many and what they came to.'],
      ['cal', 'Narrow it down.', 'Chips for this month, this year, who paid and your usual categories. Tap a date to open that day on the Calendar.'],
      ['bin', 'Delete card spends too.', 'Open any spend from the card statement, even one marked personal or a duplicate, and tap Delete this spend at the bottom. It won\'t come back if the statement is uploaded again, and you\'ve got a few seconds to undo it.']
    ] },
    { id: '2026-12-06-6', date: '2026-12-06', title: 'Undo, quicker adding, and a year to look back on', items: [
      ['left', 'Undo.', 'Deleted something by mistake? Tap Undo on the note at the top, straight away, and it comes back just as it was.'],
      ['plus', 'Add it again.', 'Add a spend now shows your recent spends, like Coffee $5.50. Tap one to fill in the amount, category and note, check who paid, then Save.'],
      ['star', 'Our 2026.', 'Home now has a look back at your year so far: your biggest month, where you went most, who paid and more. Tap through it like a story. It stays all January, with the full year.'],
      ['close', 'Easier to close.', 'Every panel that slides up now has an X at the top, and you can pull it down to close it.']
    ] },
    { id: '2026-12-06-5', date: '2026-12-06', pilot: 'wallet', title: 'Card colours', items: [
      ['tag', 'Card colours.', 'Each loyalty card now has a colour row. It starts in the brand\'s own colour, and you can pick another, or any colour at all.'],
      ['star', 'Brand colours found for you.', 'Add Another card and type its name, like Boost Juice: the app asks Gemini for that brand\'s colour and the card turns it. Only the name is sent, never the number.']
    ] },
    { id: '2026-12-06-4', date: '2026-12-06', pilot: 'wallet', title: 'Scan mode', items: [
      ['scan', 'Scan mode.', 'At the checkout, tap a loyalty card\'s barcode. It fills the screen with white, which scanners read best, and the screen stays on until you tap Done. Turn your brightness up from Control Centre if it\'s dim.']
    ] },
    { id: '2026-12-06-3', date: '2026-12-06', title: 'Sharper photos', items: [
      ['camera', 'Sharper photos.', 'Photos now save at twice the size, so the one of you turning round while the app opens is sharp instead of blocky. Go to Settings, then Profiles, and pick your photo again from Photos. It only takes a moment, once each.']
    ] },
    { id: '2026-12-06-2', date: '2026-12-06', pilot: 'wallet', title: 'Easier to read, and cards first', items: [
      ['chart', 'Charts you can see.', 'In Christmas green, the Insights charts had gone dark on dark. Your spending is now drawn in gold and the budget in soft green, with a key for each line.'],
      ['cal', 'Clearer picks.', 'What you\'ve picked now shows in gold: Month or Year, who paid, the split, and the tab you\'re on. In the Calendar, today has a gold ring and spend days have a cream dot.'],
      ['tag', 'Cards first.', 'Loyalty cards are now the first thing on Deals, with your own card in front. On Android, press and hold the app icon and pick My cards to open yours straight away.']
    ] },
    { id: '2026-12-06', date: '2026-12-06', pilot: 'out', title: 'Christmas, all the way', items: [
      ['tree', 'Christmas, all the way.', 'The cards have gone Christmas green, with snow piled on top of them, on the buttons and on the big headings, which are now in a festive hand.'],
      ['star', 'Christmas Eve on Home.', 'Home\'s card is a night sky with the moon, and a sleigh flies in when you open the app.'],
      ['heart', 'Friends at the bottom.', 'Scroll to the end of a page to find a snowman, a reindeer, a gingerbread friend, presents, a tree or a stocking on a snowy hill.']
    ] },
    { id: '2026-12-05', date: '2026-12-05', pilot: 'wallet', title: 'Loyalty cards', items: [
      ['tag', 'Loyalty cards.', 'Deals now keeps our rewards cards in a little wallet, like Everyday Rewards and Flybuys. Tap a card at the checkout to show its barcode, or copy the number.'],
      ['heart', 'Whose card.', 'Each card shows whose it is, or that it\'s for both of us, and your own cards sit at the front. Swipe or use the arrows to go to the next card. Airline cards like Qantas show just the number.']
    ] },
    { id: '2026-12-04-2', date: '2026-12-04', pilot: 'out', title: 'A calmer Home, and more Christmas', items: [
      ['home', 'A calmer Home.', 'Home now keeps to the day to day: what\'s left to spend, who owes who, Out and about, and This month, which puts Insights and the bills coming up in one card, with the bills still to come on the same chart as what we\'ve spent. Specials are in Deals, sale days are in the Calendar, and what we\'ve saved with gift cards is in Insights. The goal and Your spot are gone, and the bar at the bottom now floats with round corners.'],
      ['tree', 'More Christmas.', 'All December the app goes Christmas maroon, with snow falling behind everything and fairy lights that glow and twinkle. It all goes back to normal in January.'],
      ['pin', 'One line each.', 'Out and about now lists one pick per line, grouped by day, with the time and price up front. Long-running things like markets and light shows sit together under On for a while.'],
      ['cal', 'Pick a day.', 'Tap a day along the top to see only that night, or use All, Top picks, Near home, Free and Going to narrow it down. December and January each have their own tab.'],
      ['heart', 'Open a pick.', 'Tap a pick to see it on its own card with Let\'s go, Add to calendar and Map, which opens Google Maps. The arrows take you to the next one, so it\'s easy to go through them one by one.']
    ] },
    { id: '2026-12-04', date: '2026-12-04', pilot: 'out', title: 'Christmas in Two of Us', items: [
      ['tree', 'Christmas in Two of Us.', 'For December the app dresses up in pine green, cranberry and gold, with fairy lights on Home and a countdown to Christmas. It goes back to our usual colours on 1 January, or switch it off any time in Customise.'],
      ['chart', 'Insights on Home.', 'The bar is back to two each side of the +, with Out and Deals on the right. Insights now sits on Home as a short summary, and Settings opens the full page.'],
      ['star', 'A Christmas icon.', 'There\'s a bauble icon for December. To see it on your Home Screen, remove Two of Us and add it again from Safari, then sign in.'],
      ['pin', 'Out and about.', 'A new tab for things to do around Sydney, dressed up for Christmas. Each month brings new picks, like twilight markets, carols and outdoor films, with the times, the price and how long it takes to get there.'],
      ['heart', 'Let\'s go.', 'Tap Let\'s go on anything you like the look of. It shows on both our phones, and the night gets a dot in the Calendar.'],
      ['cal', 'Into your calendar.', 'Add to calendar puts a pick in Apple or Google Calendar, and Map shows the way there.'],
      ['star', 'Fresh from Sydney.', 'The newest finds from Sydney\'s what\'s-on sites, updated every day.']
    ] },
    { id: '2026-11-23', date: '2026-11-23', title: 'Faces in focus', items: [
      ['duo', 'Faces in focus.', 'Profile photos now centre on the face. A new photo is framed around the face as you add it, and photos already in the app zoom in on the face by themselves. The loading screen shows the close-up too.'],
      ['camera', 'Sharper photos.', 'New profile photos are kept a little bigger, so they stay sharp on the loading screen.']
    ] },
    { id: '2026-11-22b', date: '2026-11-22', title: 'Gift cards, and Two of Us for other couples', items: [
      ['star', 'Paid with a gift card.', 'Bought a gift card on special? When you add the spend, choose Paid with, then Gift card or Both. It saves what it really cost, and Home adds up what gift cards have saved.'],
      ['duo', 'Share Two of Us.', 'Other couples can have Two of Us too, each in their own locked household. Only the two of you can open yours.'],
      ['star', 'How to use it.', 'Settings has a quick guide to each part of the app, and how your data is kept.'],
      ['gear', 'Your household.', 'Settings shows who\'s in your household.'],
      ['check', 'Nothing to redo.', 'Everything we had moved into our household by itself.'],
      ['pencil', 'Send feedback.', 'Settings has Send feedback, for ideas and anything that doesn\'t work.']
    ] },
    { id: '2026-11-22', date: '2026-11-22', title: 'TCN gift cards in Deals', items: [
      ['tag', 'TCN gift card deals.', "Deals shows The Card Network's gift card deals while they run, like 15% off at Coles, and the popular shops each one covers."],
      ['cart', 'A page for TCN.', 'Every TCN card and the shops that take it. Type a shop, like Uber Eats, to see which cards take it.'],
      ['star', 'Best way to pay.', "Type what you'll spend to compare paying as usual on the Amex or the Qantas card, TCN cards on special, and Qantas Points, with the points each earns."],
      ['bell', 'A pop-up when one starts.', 'Your phones pop up once when a TCN deal of 10% or more starts.']
    ] },
    { id: '2026-11-09', date: '2026-11-09', title: 'Insights, profiles, bills coming up and more', items: [
      ['chart', 'Insights.', "How each month is tracking against the budget, where the money goes and your big day of the week. It's in the bottom bar."],
      ['duo', 'Profiles.', 'Add a photo for each of you: the gear on Home, then Profiles.'],
      ['plus', 'Lines with notes.', 'Add a day of spends with + and give each line its own note, like crepes or coffee.'],
      ['star', 'Points balance.', 'Enter the points from a statement and the app keeps a running total.'],
      ['gear', 'Settings.', 'Customise, sharing and your data now live under the gear on Home.'],
      ['cal', 'Coming up.', "Home shows what's due soon: the next rent, bills that come round again like council and water, and any regular bills you add."],
      ['check', 'Tidy categories.', 'In Insights, tap a category to see every spend in it, and move any that belong somewhere else.'],
      ['star', 'Fun fact.', 'A little fact about how we spend, a new one each time you open the app.'],
      ['arrow', 'Swipe through months.', 'Swipe left or right in Insights and the Calendar. Numbers count up and charts grow as each screen opens.'],
      ['tag', 'Deals.', "Deals has its own tab. Everything on special this week is at the top, from Coles, Woolies, Harris Farm, Umall, Liquorland and Meat Emporium (with photos for Harris Farm, Umall and Meat Emporium), with filters by shop and category and the things that are rarely this cheap. On the weekend list (the cart), Check price searches Coles or Woolies for the same thing. Below it, the best deal for each thing on our watch list, then OzBargain."],
      ['cal', 'Sale days.', "Sale days are in the Calendar: marked on the month, with a Keen button on each. Home shows the next one we're keen on, like Lucky Mart's monthly sale, with the address."],
      ['camera', 'Capture a receipt.', "Tap the plus and choose Capture a receipt. The app reads the shop, total and every item. Tap anything that's just one person's, and it adds the spends."],
      ['gear', 'Upload.', 'Bringing in the Westpac statement and Splitwise files has moved to Settings, under Upload. Spends to check still show on Home.'],
      ['cart', 'Weekend shopping list.', "Tap + on any special, or on a match from the watch list, to add it to our list for the weekend shop or put it on the watch list. The list is under the trolley at the top of Deals: tick things off as you go, and add your own."],
      ['bell', 'Phone notifications.', "Turn them on in Settings, under Phone notifications, and your phone pops up when the other of us adds a spend, the evening before a sale day we're keen on, with the top specials each Wednesday morning, and when something on the watch list is on special."],
      ['check', 'Not in the budget.', "When you add a spend, untick Counts towards our monthly budget for one-offs. It still splits, but leaves the month's budget alone."],
      ['duo', 'Loading screen.', 'While the app opens, it shows the other one of us rotating, cut out from their photo.'],
      ['tag', 'Coles fresh food and Liquorland.', "Every Wednesday morning, Coles' fruit and veg, meat and seafood, and Liquorland specials come into Deals by themselves, straight from Coles' website. Liquorland shows what's 20% off or more, plus anything on our watch list, and a search finds the rest. Meat and seafood has its own aisle now too."],
      ['tag', 'Woolies fresh food too.', "Woolies' fruit and veg, meat and seafood specials come in the same way, straight from Woolworths' website, so Deals shows both supermarkets' fresh food side by side."],
      ['image', 'Specials from screenshots.', 'For a shop the lists miss, like ALDI or IGA: screenshot its specials, then in Deals tap Add specials from screenshots. Gemini reads in each product and price for both of us.'],
      ['cal', 'Receipt items in the calendar.', "A receipt's items now always show under the spend, even when they don't add up to the total to the cent: anything they don't cover, like a surcharge or bags, gets its own line, and savings at the end come off them."]
    ] }
  ];

  /* A note about a pilot feature is only for the households that have it. */
  const rel = () => RELEASES_ALL.filter((r) => !r.pilot || pilot(r.pilot));
  /* How often a regular bill comes round, in days, and how to say it. */
  const EVERY_DAYS = { week: 7, fortnight: 14, month: 30, quarter: 91, half: 182, year: 365 };
  const EVERY_LABEL = { week: 'every week', fortnight: 'every 2 weeks', month: 'every month', quarter: 'every 3 months', half: 'every 6 months', year: 'every year' };

  /* ---------- state ---------- */
  const S = {
    mode: 'loading', db: null, user: null, myId: null, idResolved: false,
    hhLoaded: false, monthsLoaded: false, live: { hh: false, months: false }, slow: false, offline: false,
    settings: null, tab: null, rules: null, months: {}, entries: [], byId: {},
    me: null, readOnly: false,
    view: 'home', cal: null, add: null, tabForm: { amount: '', label: '', payer: null },
    recapOffset: 0, draft: null, draftSaved: false, setup: null, dialog: null,
    insMode: 'month', insYearOff: 0, insSel: null, insDay: null, pace: null, paceOn: false,
    photos: null, photoBusy: null, photoErr: null, newsShown: false, newsDoc: null, newsEdit: null, newsId: null, factN: 0,
    enterKey: null, enterAt: 0, enterDir: 0, enterDirNow: 0, countsShown: {},
    pushDoc: null, pushBusy: false, pushNote: null,
    dealsDoc: null, feed: null, feedAt: 0, feedBusy: false, feedErr: null, dealsFetch: null, spStore: 'all', spAisle: 'all', spSort: 'best', spWatch: false, spQuery: '', spAll: false, ozbAll: false, tcnQuery: '', tcnOpen: '', tcnAll: false, tcnAmt: '', tcnOff: '', tcnPay: 'amex', watchNew: '', listNew: '', aiDoc: null, aiTokNew: '', ghTokNew: '',
    importResult: null, importing: false, pendingRender: false,
    imp: null, impParsed: null, impKey: null, impBad: false,
    whoPick: false, welcomePreview: false, welcomeT: 0,
    /* Households: which one this login belongs to, its details, and the steps before you're in one. */
    root: null, hid: null, house: null, houseGone: false, gate: null, isAdmin: false, webDoc: null, legacyRules: false,
    admin: null, invite: null, adminChecked: false, guideNew: false,
    /* Out and about: the picks, the latest finds, which filter's on. */
    picks: null, finds: null, outLoad: { at: 0, busy: false, err: false }, outF: 'all', outFindsAll: false, outM: '', outDay: 'all', outDaysX: 0, outOpen: {}
  };
  const knownDocs = {};
  const queues = {};
  let slowTimer = null;

  function defaults() {
    return {
      v: 1,
      names: PRESET && PRESET.names ? clone(PRESET.names) : { a: '', b: '' },
      colours: { a: 'cobalt', b: 'coral' },
      members: { a: null, b: null },
      budget: null, resetDay: 1, splitA: 50,
      categories: [],
      goal: { name: '', target: null, saved: 0 },
      trips: [],
      card: PRESET && PRESET.card ? clone(PRESET.card) : { name: '', holder: 'b', program: '', earns: null, rates: null, ratio: 1, rate: null },
      home: { week: true, goal: true, spot: true, recap: true, soon: true, fact: true, sale: true, deals: true }, bills: [], billsHide: [], wallet: [],
      spot: { type: 'note', text: '', date: '' },
      remember: true, scheme: 'warm',
      moves: {},
      budgetSkip: [], cardFrom: '', cardFromWhy: '',
      welcome: { note: '', to: null, seen: '' }, news: { a: '', b: '' }, editor: null,
      rent: PRESET && PRESET.rent ? Object.assign(clone(PRESET.rent), { on: false }) : { on: false, amount: null, from: 'b', day: 0, start: '' },
      createdAt: Date.now()
    };
  }
  /* Pilot features are switched on for a household by whoever runs the app. Before households, everything is on.
     The last switches seen are kept on the phone so nothing flickers while the household loads. */
  const BANKS = ['Westpac', 'CommBank', 'ANZ', 'NAB', 'Amex', 'Macquarie', 'ING', 'St.George', 'Bankwest', 'Other'];
  /* Loyalty cards: each program's name, tile colour and where it's used (see the loyalty cards section further down). */
  const LOYALTY = {
    everyday: ['Everyday Rewards', '#9E3D0B', 'Woolworths, BWS, Big W'], flybuys: ['Flybuys', '#22376B', 'Coles, Kmart, Target, Officeworks'],
    qantas: ['Qantas Frequent Flyer', '#A8131D', ''], velocity: ['Velocity', '#7A1F4A', ''], asiamiles: ['Asia Miles', '#0B5E59', 'Cathay'],
    mydans: ['My Dan\'s', '#1F4E3A', 'Dan Murphy\'s'], priceline: ['Sister Club', '#A3164E', 'Priceline'], chemist: ['Chemist Warehouse', '#1B56A0', ''],
    mecca: ['Beauty Loop', '#1C1C1C', 'MECCA'], sephora: ['Beauty Pass', '#3C2A5C', 'Sephora'], ikea: ['IKEA Family', '#1A55A0', ''],
    myer: ['MYER one', '#2B2B2B', ''], accor: ['ALL Accor', '#22376B', ''], other: ['Other', '#4A5550', '']
  };
  /* The Card list, in groups. Any other brand goes under Another card, where its colour is looked up as its name is typed. */
  const LOY_GROUPS = [['Shopping', ['everyday', 'flybuys', 'mydans', 'priceline', 'chemist', 'ikea', 'myer']], ['Travel', ['qantas', 'velocity', 'asiamiles', 'accor']],
    ['Beauty', ['mecca', 'sephora']]];
  /* Colours to pick from on any card, after its own brand colour. */
  const LOY_COLS = ['#C8102E', '#E35205', '#F2A900', '#00843D', '#007A87', '#0057B8', '#3C2A5C', '#D6246E', '#6B4226', '#1C1C1C'];
  const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
  /* A card's own colour if one was picked, else its brand's (a name typed under Another card is matched to a brand). */
  function walletBrand(c) {
    if (c.prog !== 'other') return c.prog;
    const n = String(c.name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (n.length < 3) return 'other';
    return Object.keys(LOYALTY).filter((k) => k !== 'other' && [LOYALTY[k][0], LOYALTY[k][2]].some((x) => {
      const m = String(x).toLowerCase().replace(/[^a-z0-9]/g, ''); return m && (m.indexOf(n) === 0 || n.indexOf(m) === 0); }))[0] || 'other';
  }
  const walletCol = (c) => (HEX_RE.test(c.col || '') ? c.col : LOYALTY[walletBrand(c)][1]);
  /* Dark words on a light card, white on a dark one. */
  function inkOn(hex) {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
    const L = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    return (1.05 / (L + 0.05)) >= (L + 0.05) / 0.0607 ? '#FFFFFF' : '#1C2A20';
  }
  const LOY_NUM_ONLY = { qantas: 1, velocity: 1, asiamiles: 1, accor: 1 };
  const WALLET_FMT = { auto: 'Barcode', code128: 'Barcode (Code 128)', ean13: 'Barcode (EAN-13)', none: 'Just the number' };
  const PILOTS = { insights: 'Insights and budgets', out: 'What\'s on in Sydney', wallet: 'Loyalty cards' };
  /* On for the household we started with unless it's switched off: Out and about is made for us (our city, our
     "near home"). Other households get it once it's switched on for them. */
  const PILOT_OURS = { out: true, wallet: true };
  const pilotOn = (p, ours, k) => !!(p && typeof p === 'object' && (p[k] === true || (PILOT_OURS[k] && ours === true && p[k] !== false)));
  /* The household we started with (or the app before households). */
  function isOurs() {
    if (!S.hid) return true;
    if (S.house) return S.house.legacy === true;
    try { const p = JSON.parse(lsGet('hh.pilot') || 'null'); return !!(p && p._ours === true); } catch (e) { return false; }
  }
  function pilot(k) {
    if (!S.hid || !PILOTS[k]) return true;
    let p = S.house && S.house.pilot, ours = !!(S.house && S.house.legacy === true);
    if (!S.house) { try { p = JSON.parse(lsGet('hh.pilot') || 'null'); } catch (e) { p = null; } ours = !!(p && p._ours === true); }
    return pilotOn(p || {}, ours, k);
  }
  function cfg() {
    const d = defaults();
    const s = S.settings && typeof S.settings === 'object' ? S.settings : {};
    const pick = (k) => Object.assign({}, d[k], s[k] && typeof s[k] === 'object' ? s[k] : {});
    const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    const goal = pick('goal'), card = pick('card'), welcome = pick('welcome'), rent = pick('rent'), news = pick('news');
    return {
      names: pick('names'), colours: pick('colours'), members: pick('members'),
      budget: num(s.budget) && s.budget > 0 && pilot('insights') ? s.budget : null,
      resetDay: L.clamp(parseInt(s.resetDay, 10) || 1, 1, 28),
      splitA: s.splitA == null ? 50 : L.clamp(s.splitA, 0, 100),
      categories: Array.isArray(s.categories) ? s.categories.filter((c) => typeof c === 'string' && c.trim()).slice(0, 30) : [],
      goal: { name: String(goal.name || ''), target: num(goal.target), saved: num(goal.saved) || 0 },
      /* Trips: a name, the first and last day, and a budget for the trip if one was set. In order of when they start. */
      trips: Array.isArray(s.trips) ? s.trips.filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && typeof x.name === 'string' && x.name.trim() &&
          /^\d{4}-\d{2}-\d{2}$/.test(x.start || '') && /^\d{4}-\d{2}-\d{2}$/.test(x.end || '') && x.end >= x.start).slice(0, 30)
        .map((x) => ({ id: x.id.slice(0, 24), name: x.name.trim().slice(0, 30), start: x.start, end: x.end, budget: num(x.budget) > 0 ? Math.round(x.budget) : null, saved: num(x.saved) > 0 ? Math.round(x.saved) : 0,
          look: ['coast', 'beach', 'city', 'snow'].indexOf(x.look) >= 0 ? x.look : '' }))
        .sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : 0)) : [],
      goalTripSkip: s.goalTripSkip === true,
      /* The app dresses for a trip on its days, if the trip has a look and this is on. */
      tripLooks: s.tripLooks !== false,
      card: {
        name: String(card.name || ''), holder: card.holder === 'a' ? 'a' : 'b', program: String(card.program || '').slice(0, 40), rate: num(card.rate),
        earns: ['qantas', 'velocity', 'altitude', 'other'].indexOf(card.earns) >= 0 ? card.earns : null,
        none: card.none === true, bank: BANKS.indexOf(card.bank) >= 0 ? card.bank : (L.CARD_PRESETS[card.earns] ? 'Westpac' : ''),
        rates: card.rates && typeof card.rates === 'object' ? { intl: num(card.rates.intl), everyday: num(card.rates.everyday), other: num(card.rates.other), after: num(card.rates.after) } : null,
        ratio: num(card.ratio) || 3,
        pointsBal: num(card.pointsBal) != null && num(card.pointsBal) >= 0 ? Math.round(num(card.pointsBal)) : null,
        pointsAsOf: typeof card.pointsAsOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(card.pointsAsOf) ? card.pointsAsOf : ''
      },
      home: pick('home'), spot: pick('spot'),
      bills: Array.isArray(s.bills) ? s.bills.filter((b) => b && typeof b === 'object' && typeof b.id === 'string' && typeof b.name === 'string' && num(b.amount) > 0 && EVERY_DAYS[b.every] && /^\d{4}-\d{2}-\d{2}$/.test(b.from || ''))
        .slice(0, 30).map((b) => ({ id: b.id.slice(0, 20), name: b.name.slice(0, 40), amount: Math.round(b.amount), every: b.every, from: b.from })) : [],
      billsHide: Array.isArray(s.billsHide) ? s.billsHide.filter((x) => typeof x === 'string').slice(0, 60) : [],
      /* Loyalty cards: the program, the number (letters and digits only), whose it is and how to show it. */
      wallet: Array.isArray(s.wallet) ? s.wallet.filter((c) => c && typeof c === 'object' && typeof c.id === 'string' && typeof c.num === 'string' && /^[A-Za-z0-9]{4,30}$/.test(c.num))
        .slice(0, 40).map((c) => ({ id: c.id.slice(0, 20), prog: LOYALTY[c.prog] ? c.prog : 'other', name: String(c.name || '').slice(0, 30), num: c.num,
          who: ['a', 'b', 'both'].indexOf(c.who) >= 0 ? c.who : 'both', fmt: WALLET_FMT[c.fmt] ? c.fmt : 'auto', note: String(c.note || '').slice(0, 80),
          col: HEX_RE.test(c.col || '') ? c.col.toUpperCase() : '' })) : [],
      remember: s.remember !== false,
      scheme: SCHEMES[s.scheme] && s.scheme !== 'xmas' && s.scheme.indexOf('trip-') !== 0 ? s.scheme : 'warm',
      /* The Christmas look: on for the household we started with unless switched off, off for others until switched on. */
      festive: typeof s.festive === 'boolean' ? s.festive : isOurs(),
      moves: s.moves && typeof s.moves === 'object' ? s.moves : {},
      budgetSkip: Array.isArray(s.budgetSkip) ? s.budgetSkip.filter((c) => typeof c === 'string') : [],
      cardFrom: typeof s.cardFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.cardFrom) ? s.cardFrom : '',
      cardFromWhy: s.cardFromWhy === 'splitwise' ? 'splitwise' : '',
      news: { a: typeof news.a === 'string' ? news.a.slice(0, 20) : '', b: typeof news.b === 'string' ? news.b.slice(0, 20) : '' },
      editor: s.editor === 'a' || s.editor === 'b' ? s.editor : null,
      welcome: {
        note: typeof welcome.note === 'string' ? welcome.note.slice(0, 400) : '',
        to: welcome.to === 'a' || welcome.to === 'b' ? welcome.to : null,
        seen: typeof welcome.seen === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(welcome.seen) ? welcome.seen : ''
      },
      rent: {
        on: rent.on === true, amount: num(rent.amount) > 0 ? Math.round(rent.amount) : null, from: rent.from === 'a' ? 'a' : 'b',
        day: L.clamp(parseInt(rent.day, 10) || 0, 0, 6), start: /^\d{4}-\d{2}-\d{2}$/.test(rent.start || '') ? rent.start : ''
      }
    };
  }
  const other = (p) => (p === 'a' ? 'b' : 'a');
  const nm = (p) => { const n = String(cfg().names[p] || '').trim(); return n || (p === 'a' ? 'Person one' : 'Person two'); };
  const poss = (n) => n + "'s";
  /* The scheme on screen: a draft being previewed in Customise or setup, otherwise the saved one. */
  /* All through December the app wears Christmas colours, if that's switched on (Customise). Before the
     data is in, the phone goes by what it last showed. */
  /* The look a trip on today asks for, if trip looks are on. It wins over December. */
  function tripLook() {
    if (!S.settings || (S.view === 'custom' && S.draft && S.draft.tripLooks === false)) return '';
    const C = cfg();
    if (!C.tripLooks) return '';
    const x = tripOn(today());
    return x && x.look && SCHEMES['trip-' + x.look] ? x.look : '';
  }
  function xmasOn() {
    if (!festive(today()) || !SCHEMES.xmas) return false;
    if (tripLook()) return false;
    if (S.view === 'custom' && S.draft && S.settings && S.me) return S.draft.festive !== false;
    if (S.settings) return cfg().festive;
    /* Before the data is in: what this phone last showed, and the everyday look on a phone that
       hasn't opened the app yet, as a new household starts with Christmas off. */
    const seen = lsGet('hh.xmas');
    return seen === '1';
  }
  function schemeKey() {
    const tl = tripLook();
    if (tl) return 'trip-' + tl;
    if (xmasOn()) return 'xmas';
    if (S.view === 'custom' && S.draft && SCHEMES[S.draft.scheme] && S.settings && S.me) return S.draft.scheme;
    if (!S.settings && S.setup && SCHEMES[S.setup.scheme]) return S.setup.scheme;
    if (S.settings) return cfg().scheme;
    const ls = lsGet('hh.scheme');
    return SCHEMES[ls] ? ls : 'warm';
  }
  const pal = () => SCHEMES[schemeKey()] || SCHEMES.warm;
  function applyScheme() {
    const k = schemeKey();
    document.documentElement.classList.toggle('xmas', k === 'xmas');
    document.documentElement.classList.toggle('trip-look', k.indexOf('trip-') === 0);
    ['coast', 'beach', 'city', 'snow'].forEach((l) => document.documentElement.classList.toggle('look-' + l, k === 'trip-' + l));
    if (S.settings) lsSet('hh.xmas', k === 'xmas' ? '1' : '');
    if (k === S.appliedScheme) return;
    const v = (SCHEMES[k] || SCHEMES.warm).vars, st = document.documentElement.style;
    /* A colour the scheme doesn't set goes back to the default (the words follow the inks unless a scheme says otherwise). */
    Object.keys(VAR_MAP).forEach((name) => { if (v[name]) st.setProperty(VAR_MAP[name], v[name]); else st.removeProperty(VAR_MAP[name]); });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', v.page || v.ground);
    S.appliedScheme = k;
    if (S.settings) lsSet('hh.scheme', cfg().scheme);
  }
  function schemePicker(act, current) {
    return '<div class="schemes">' + SCHEME_KEYS.map((k) => {
      const sc = SCHEMES[k], v = sc.vars;
      return '<button type="button" class="scheme" data-act="' + act + '" data-arg="' + k + '" aria-pressed="' + (current === k) + '" style="background:' + v.ground + ';color:' + v.ink + '">' +
        '<span class="scheme-dots" aria-hidden="true"><i style="background:' + sc.people.cobalt.main + '"></i><i style="background:' + v.add + '"></i><i style="background:' + v.hi + '"></i></span>' +
        '<span>' + esc(sc.label) + '</span></button>';
    }).join('') + '</div>';
  }
  const colOf = (p) => { const ppl = pal().people; return ppl[cfg().colours[p]] || (p === 'a' ? ppl.cobalt : ppl.coral); };
  const initial = (n) => (String(n).trim().charAt(0) || '?').toUpperCase();
  /* A couple may share one card for shared spends, or each pay with their own. Without a shared card, whoever is using
     the phone is the one paying by default, and there are no card points. */
  const hasCard = () => !cfg().card.none;
  const holder = () => { const c = cfg().card; return c.none ? (S.me === 'b' ? 'b' : 'a') : c.holder; };
  const cardBank = () => cfg().card.bank;
  /* Without a shared card, whose statement is being brought in: yours unless you pick the other. */
  const impWho = () => (S.impWho === 'a' || S.impWho === 'b' ? S.impWho : S.me === 'b' ? 'b' : 'a');
  const cardLabel = () => { const c = cfg().card; return c.name || (c.bank && c.bank !== 'Other' ? c.bank + ' card' : c.none ? 'card' : 'shared card'); };
  const programLabel = () => { const c = cfg().card, pr = L.CARD_PRESETS[c.earns]; return (pr && pr.program) || c.program || 'reward'; };
  const earnsPoints = () => { const c = cfg().card; return hasCard() && (!!L.CARD_PRESETS[c.earns] || (c.earns === 'other' && c.rate > 0)); };
  const curPeriod = () => L.periodFor(today(), cfg().resetDay);
  /* Trips keep their spends apart from day to day: out of the budget, Insights and Home, still in who owes who. A spend
     tagged with a trip that's since been deleted is day to day again. The trips are looked up once per change of settings. */
  let tripCache = { src: undefined, map: {} };
  function tripMap() {
    if (tripCache.src !== S.settings) {
      const map = {};
      cfg().trips.forEach((x) => { map[x.id] = x; });
      tripCache = { src: S.settings, map };
    }
    return tripCache.map;
  }
  const tripById = (id) => (id && tripMap()[id]) || null;
  const tripOf = (e) => (e && e.trip ? tripById(e.trip) : null);
  /* The trip on a given day, if any (the first to start, if two overlap). */
  const tripOn = (d) => cfg().trips.filter((x) => x.start <= d && d <= x.end)[0] || null;
  const isDaily = (e) => L.isSpend(e) && !tripOf(e);
  const spendsIn = (p) => S.entries.filter((e) => isDaily(e) && L.inPeriod(e.date, p));
  const pendingAll = () => S.entries.filter((e) => e.kind === 'expense' && e.status === 'check');
  /* What counts towards the monthly budget (L.inBudget): not a category left out in Customise, nor a spend marked as not
     in the budget. Both still count in the balance. */
  const counted = (list) => { const skip = cfg().budgetSkip; return list.filter((e) => L.inBudget(e, skip)); };
  const listNames = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const dateY = (d) => { const x = L.parseYmd(d); return x.getDate() + ' ' + L.MONTHS[x.getMonth()] + ' ' + x.getFullYear(); };
  function fmtForeign(o) {
    const amt = (Number(o.amount) || 0) / 100, jpy = o.currency === 'JPY';
    const txt = jpy ? '¥' + Math.round(amt).toLocaleString('en-AU') : o.currency + ' ' + amt.toFixed(2);
    return txt + (o.rate ? ' at ' + (jpy ? '¥' : '') + Number(o.rate).toFixed(2) + ' per $1' : '');
  }
  const EARNS_LABEL = { qantas: 'Qantas', velocity: 'Velocity', altitude: 'Altitude' };
  const EARNS_HINT = 'Altitude Qantas Black earns Qantas Points, Altitude Velocity Black earns Velocity Points, and Altitude Rewards Black earns Altitude Points you move to an airline.';
  const earnsSeg = (act, current) => '<div class="seg">' + ['qantas', 'velocity', 'altitude'].map((k) => segBtn(act, k, current === k, EARNS_LABEL[k])).join('') + '</div>';
  /* The card question, the same in setup and Customise: whose card, which bank, and what points it earns. Westpac's
     Altitude cards have their rates filled in; any other card takes a points program and points per $1, or none. */
  function cardFields(pre, X) {
    const nA = nm('a') || 'Person one', nB = nm('b') || 'Person two';
    const names = pre === 's' ? { a: X.nA, b: X.nB } : { a: nA, b: nB };
    let out = '<fieldset><legend>Do you share a card for shared spends?</legend><div class="seg seg3">' +
      segBtn(pre + 'holder', 'a', X.holder === 'a', poss(names.a) + ' card', pre === 's' ? null : 'a') + segBtn(pre + 'holder', 'b', X.holder === 'b', poss(names.b) + ' card', pre === 's' ? null : 'b') +
      segBtn(pre + 'holder', 'none', X.holder === 'none', 'We each pay') + '</div>' +
      (X.holder === 'none' ? '<p class="hint">You\'ll pick who paid on each spend. Card points are left out.</p>' : '') + '</fieldset>';
    if (X.holder === 'none') return out;
    if (X.name) out += '<p class="muted" style="margin:-6px 0 12px">' + esc(poss(names[X.holder]) + ' ' + X.name) + (L.CARD_PRESETS[X.earns] ? ' · earns ' + esc(L.CARD_PRESETS[X.earns].unit) : '') + '</p>';
    out += '<label class="field"><span>Bank</span><select class="input" id="' + pre + 'bank" data-bind="' + X.bind + '.bank" data-change="' + pre + 'bank">' +
      '<option value=""' + (X.bank ? '' : ' selected') + '>Pick one</option>' + BANKS.map((b) => '<option' + (X.bank === b ? ' selected' : '') + '>' + b + '</option>').join('') + '</select></label>';
    if (X.bank === 'Westpac') {
      out += '<fieldset style="margin-bottom:12px"><legend>Which points does it earn?</legend>' + earnsSeg(pre + 'earns', X.earns) + '</fieldset>';
    } else if (X.bank) {
      out += '<fieldset style="margin-bottom:12px"><legend>Does it earn points?</legend><div class="seg">' + segBtn(pre + 'earns', 'other', X.earns === 'other', 'Yes') + segBtn(pre + 'earns', 'none', X.earns !== 'other', 'No') + '</div></fieldset>' +
        (X.earns === 'other' ? '<div class="row2"><label class="field"><span>Points program</span><input class="input" id="' + pre + 'prog" maxlength="40" placeholder="Qantas, Amex" data-bind="' + X.bind + '.program" data-change="dirty" value="' + esc(X.program || '') + '"></label>' +
          '<label class="field"><span>Points per $1</span><input class="input" id="' + pre + 'rate" inputmode="decimal" placeholder="1" data-bind="' + X.bind + '.rate" data-change="dirty" value="' + esc(X.rate || '') + '"></label></div>' : '');
    }
    return out;
  }
  function ratesLine(earns, rates, ratio) {
    const pr = L.CARD_PRESETS[earns];
    const r = rates || (pr && pr.rates);
    if (!r) return '';
    return r.intl + ' ' + pr.unit + ' per $1 overseas, ' + r.everyday + ' at supermarkets, department stores, petrol stations and on utilities, ' +
      r.other + ' on everything else (dining included), then ' + r.after + ' after $10,000 in a statement cycle.' + (earns === 'altitude' ? ' ' + (ratio || pr.ratio) + ' Altitude Points move to 1 Velocity Point.' : '');
  }
  const strRates = (r) => ({ intl: String(r.intl), everyday: String(r.everyday), other: String(r.other), after: String(r.after) });
  /* Home's stage is this phone's own colour, most of the way to a card's: mixed here, as older phones can't in styles. */
  const mixHex = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');
  const meVars = () => { const c = colOf(S.me || 'a'); return '--me:' + c.main + ';--me-soft:' + c.soft + ';--stage:' + mixHex(c.soft, pal().vars.card, .72); };

  /* ---------- storage ---------- */
  function MemoryDB() {
    const docs = {};
    let subs = [];
    const meta = { fromCache: false, hasPendingWrites: false };
    const parent = (p) => p.slice(0, p.lastIndexOf('/'));
    const snapDoc = (p) => { const d = docs[p]; return { id: p.split('/').pop(), exists: d !== undefined, data: () => clone(d), metadata: meta }; };
    const snapCol = (c) => { const ds = Object.keys(docs).filter((p) => parent(p) === c).sort().map(snapDoc); return { docs: ds, size: ds.length, empty: !ds.length, docChanges: () => [], metadata: meta }; };
    const fire = (s) => setTimeout(() => { if (subs.indexOf(s) >= 0) s.next(s.col ? snapCol(s.path) : snapDoc(s.path)); }, 0);
    const notify = () => subs.forEach(fire);
    const listen = (path, col, next) => { const s = { path, col, next }; subs.push(s); fire(s); return () => { subs = subs.filter((x) => x !== s); }; };
    function docRef(path) {
      return {
        id: path.split('/').pop(), path,
        get: () => Promise.resolve(snapDoc(path)),
        set: (d) => { docs[path] = clone(d); notify(); return Promise.resolve(); },
        update: (d) => {
          if (docs[path] === undefined) return Promise.reject({ code: 'invalid_argument', message: 'No such document' });
          deepMerge(docs[path], d); notify(); return Promise.resolve();
        },
        delete: () => { delete docs[path]; notify(); return Promise.resolve(); },
        onSnapshot: (next) => listen(path, false, next)
      };
    }
    return {
      doc: docRef,
      collection: (path) => ({
        path,
        doc: (id) => docRef(path + '/' + (id || uid('d'))),
        get: () => Promise.resolve(snapCol(path)),
        onSnapshot: (next) => listen(path, true, next)
      })
    };
  }

  /* The same small interface on Firebase Firestore, for the PWA. update merges nested maps like the Claude store does.
     Paths like 'hh/settings' sit inside the household (prefix 'households/<id>/'); a path starting with '/' is from
     the top, like '/shared/web'. */
  function FirebaseDB(fs, prefix) {
    const full = (p) => (p.charAt(0) === '/' ? p.slice(1) : (prefix || '') + p);
    const meta = (m) => ({ fromCache: !!(m && m.fromCache), hasPendingWrites: !!(m && m.hasPendingWrites) });
    const fail = (e) => {
      const c = String((e && e.code) || '').replace(/^firestore\//, '');
      const code = { 'permission-denied': 'invalid_argument', 'unauthenticated': 'revoked', 'unavailable': 'unavailable', 'resource-exhausted': 'resource_exhausted', 'invalid-argument': 'invalid_argument' }[c] || c || 'unknown';
      return { code, message: e && e.message, denied: c === 'permission-denied', fromSet: c === 'permission-denied' };
    };
    const plain = (d) => JSON.parse(JSON.stringify(d));
    const snap = (s) => ({ id: s.id, exists: !!s.exists, data: () => s.data(), metadata: meta(s.metadata) });
    const many = (q) => ({ docs: q.docs.map(snap), size: q.size, empty: q.empty, metadata: meta(q.metadata) });
    function docRef(path) {
      const ref = fs.doc(full(path));
      return {
        id: ref.id, path,
        get: () => ref.get().then(snap, (e) => Promise.reject(fail(e))),
        set: (d) => ref.set(plain(d)).catch((e) => Promise.reject(fail(e))),
        update: (d) => ref.set(plain(d), { merge: true }).catch((e) => Promise.reject(fail(e))),
        delete: () => ref.delete().catch((e) => Promise.reject(fail(e))),
        onSnapshot: (next, error) => ref.onSnapshot((s) => next(snap(s)), (e) => { if (error) error(fail(e)); })
      };
    }
    /* Several writes that land together or not at all: ['set', path, data], ['merge', path, data], ['delete', path].
       { union: [...] } in a merge adds to a list without reading it first. */
    const FV = window.firebase && window.firebase.firestore && window.firebase.firestore.FieldValue;
    const withUnions = (d) => {
      const o = {};
      Object.keys(d).forEach((k) => { const v = d[k]; o[k] = v && typeof v === 'object' && Array.isArray(v.union) ? FV.arrayUnion.apply(FV, v.union) : v; });
      return o;
    };
    function batch(ops) {
      const b = fs.batch();
      ops.forEach((o) => {
        const ref = fs.doc(full(o[1]));
        if (o[0] === 'delete') b.delete(ref);
        else if (o[0] === 'merge') b.set(ref, withUnions(plain(o[2])), { merge: true });
        else b.set(ref, plain(o[2]));
      });
      return b.commit().catch((e) => Promise.reject(fail(e)));
    }
    return {
      doc: docRef, batch,
      collection: (path) => ({
        path,
        doc: (id) => docRef(path + '/' + (id || uid('d'))),
        get: () => fs.collection(full(path)).get().then(many, (e) => Promise.reject(fail(e))),
        onSnapshot: (next, error) => fs.collection(full(path)).onSnapshot((q) => next(many(q)), (e) => { if (error) error(fail(e)); })
      })
    };
  }

  /* One write at a time per document, in order. Resolves true when saved. */
  function enqueue(path, task) {
    if (S.readOnly) { toast("Changes can't be saved from this account."); return Promise.resolve(false); }
    const run = () => task(S.db.doc(path));
    const p = (queues[path] || Promise.resolve())
      .then(() => run().catch((e) => {
        if (e && e.code === 'unavailable') return delay(300 + Math.random() * 600).then(run);
        throw e;
      }))
      .then(() => true, (e) => { handleWriteError(e); return false; });
    queues[path] = p;
    return p;
  }
  function doSet(ref, data) {
    return ref.set(data).catch((e) => { throw { code: e && e.code, message: e && e.message, fromSet: true }; });
  }
  /* Merge into a document, creating it from base if it is not there yet. */
  function upsert(path, patch, base) {
    return enqueue(path, (ref) => {
      if (knownDocs[path]) return ref.update(patch);
      return ref.get().then((snap) => {
        if (snap.exists) { knownDocs[path] = true; return ref.update(patch); }
        return doSet(ref, deepMerge(clone(base || {}), patch)).then(() => { knownDocs[path] = true; });
      });
    });
  }
  function handleWriteError(e) {
    const code = e && e.code;
    if (code === 'invalid_argument' && e.fromSet) { S.readOnly = 'rules'; render(); toast("Changes can't be saved from this account."); return; }
    if (code === 'revoked' || code === 'not_granted' || code === 'capability_disabled' || code === 'capability_removed') { S.readOnly = 'off'; render(); toast("Changes can't be saved right now."); return; }
    if (code === 'quota_exceeded') { toast("Couldn't save: the app's storage is full."); return; }
    if (code === 'resource_exhausted') { toast('Too many changes at once. Wait a moment, then try again.'); return; }
    toast("Couldn't save that. Check your connection and try again.");
  }
  const putEntries = (ym, map) => upsert('months/' + ym, { entries: map }, { month: ym, entries: {} });

  /* ---------- entries ---------- */
  /* Paid partly or wholly with a gift card bought at a discount: the bill, how much went on the gift card, the
     discount, and what that saved. The spend itself is what it really cost: the bill less the saving. */
  function giftOk(g) {
    if (!g || typeof g !== 'object') return null;
    const bill = Math.round(Number(g.bill)), face = Math.round(Number(g.face)), off = Number(g.off);
    if (!(bill > 0 && face > 0 && face <= bill && off > 0 && off < 100)) return null;
    return { bill, face, off: Math.round(off * 10) / 10, saved: Math.round(face * off / 100) };
  }
  /* A discount taken off the whole receipt: how much, what the receipt calls it, and each line's price before it. The
     spend and its lines are what was really paid, after it. */
  function discOk(d, amount, items) {
    const c = Math.round(Number(d && d.c));
    if (!d || typeof d !== 'object' || !(c > 0) || !(amount > 0)) return null;
    const was = Array.isArray(d.was) && items && d.was.length === items.length && d.was.every((x) => x > 0) && d.was.reduce((a, x) => a + x, 0) === amount + c ? d.was.slice() : null;
    return { c, name: String(d.name || '').trim().replace(/\s+/g, ' ').slice(0, 40) || 'Discount', was };
  }
  function makeEntry(o) {
    const C = cfg();
    const amount = Math.round(o.amount);
    const splitA = o.splitA == null ? C.splitA : L.clamp(o.splitA, 0, 100);
    let paid = { a: 0, b: 0 }, owed;
    if (o.kind === 'settlement') {
      paid[o.from] = amount; owed = { a: 0, b: 0 }; owed[o.to] = amount;
    } else if (o.kind === 'rent') {
      paid[o.to] = amount; owed = { a: 0, b: 0 }; owed[o.from] = amount;
    } else {
      owed = L.splitOwed(amount, splitA, o.id);
      if (o.paid) paid = { a: o.paid.a || 0, b: o.paid.b || 0 };
      else if (o.payer === 'both') paid = { a: owed.a, b: owed.b };
      else paid[o.payer === 'a' ? 'a' : 'b'] = amount;
    }
    return {
      id: o.id, kind: o.kind || 'expense', source: o.source || 'manual', status: o.status || 'shared',
      date: o.date, title: String(o.title || '').slice(0, 80), raw: o.raw || null, key: o.key || null,
      amount, items: o.items && o.items.length > 1 ? o.items.slice(0, 50) : null,
      notes: o.notes && o.items && o.items.length > 1 && o.notes.length === o.items.length && o.notes.some(Boolean) ? o.notes.slice(0, 50).map((n) => String(n || '').slice(0, 60)) : null,
      parts: o.parts && o.parts.length ? o.parts : null,
      payer: o.kind === 'settlement' || o.kind === 'rent' ? o.from : (o.payer || null), splitA, paid, owed, onCard: !!o.onCard, offBudget: !!o.offBudget,
      category: o.kind === 'settlement' ? null : o.kind === 'rent' ? 'Rent' : (o.category || 'Other'), dupOf: o.dupOf || null, orig: o.orig || null,
      gift: giftOk(o.gift), disc: discOk(o.disc, amount, o.items),
      trip: o.trip && o.kind !== 'settlement' && o.kind !== 'rent' ? String(o.trip).slice(0, 24) : null,
      createdAt: o.createdAt || Date.now(), updatedAt: Date.now(), by: o.by || S.me || null
    };
  }
  /* ---------- weekly rent ---------- */
  /* Rent goes on by itself each week. Every week has a fixed id, so both phones add the same entry and a week
     someone removed stays removed. It waits for live data, so a cached copy never adds a week twice. */
  const rentSent = {};
  function ensureRent() {
    if (!S.settings || !S.me || S.readOnly || S.offline || !(S.live.hh && S.live.months)) return;
    const R = cfg().rent;
    if (!R.on || !R.amount || !R.start) return;
    const byYm = {};
    L.weeklyDates(R.start, R.day, today()).forEach((d) => {
      const id = 'rent-' + d;
      if (S.byId[id] || rentSent[id]) return;
      rentSent[id] = true;
      (byYm[d.slice(0, 7)] = byYm[d.slice(0, 7)] || {})[id] = makeEntry({ id, kind: 'rent', source: 'rent', status: 'shared', date: d, title: 'Rent', amount: R.amount, from: R.from, to: other(R.from) });
    });
    Object.keys(byYm).sort().forEach((ym) => putEntries(ym, byYm[ym]));
  }
  function rebuild() {
    const byId = {};
    Object.keys(S.months).sort().forEach((ym) => {
      const ents = (S.months[ym] && S.months[ym].entries) || {};
      Object.keys(ents).forEach((id) => {
        const e = ents[id];
        const ok = e && typeof e === 'object' && typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && typeof e.amount === 'number' && e.amount > 0;
        if (byId[id] && byId[id].e && !ok) return;
        byId[id] = { ym, e: ok ? Object.assign({}, e, { id }) : null };
      });
    });
    S.byId = byId;
    S.entries = Object.keys(byId).map((id) => byId[id].e).filter(Boolean);
  }
  function payerOf(e) {
    if (['a', 'b', 'both', 'mixed'].indexOf(e.payer) >= 0) return e.payer;
    const p = e.paid || {};
    if (p.a && p.b) return 'both';
    return p.a ? 'a' : 'b';
  }
  function balance() {
    const n = L.netBalances(S.entries), me = S.me || 'a', v = n[me];
    if (Math.abs(v) < 1) return { state: 'square' };
    return v < 0 ? { state: 'owe', amount: -v, from: me, to: other(me) } : { state: 'owed', amount: v, from: other(me), to: me };
  }

  /* ---------- startup ---------- */
  function boot() {
    /* The soft glow behind each Christmas light: one blur, shared by every string of lights. */
    /* December's snow: a layer of its own at the very back of the page, behind the whole app. */
    if (!document.querySelector('.snowfall')) document.body.insertAdjacentHTML('afterbegin', '<div class="snowfall" aria-hidden="true"></div>');
    if (XART.holly) document.documentElement.style.setProperty('--holly', 'url("data:image/svg+xml,' + encodeURIComponent(XART.holly) + '")');
    if (!document.getElementById('hhGlow')) document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs><filter id="hhGlow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="3"/></filter></defs></svg>');
    S.factN = (Number(lsGet('hh.factN')) || 0) + 1; lsSet('hh.factN', String(S.factN));
    try { S.feed = cleanFeed(JSON.parse(lsGet('hh.deals') || 'null')); } catch (e) { S.feed = null; }
    try { S.picks = cleanPicks(JSON.parse(lsGet('hh.picks') || 'null')); S.finds = cleanFinds(JSON.parse(lsGet('hh.finds') || 'null')); } catch (e) { S.picks = null; S.finds = null; }
    /* A tapped notification opens Deals, or a sale day's pop-up the Calendar on that day. */
    const calHash = /^#cal=(\d{4}-\d{2}-\d{2})$/.exec(location.hash || '');
    if (location.hash === '#deals' || location.hash === '#tcn' || location.hash === '#out' || calHash) {
      S.view = calHash ? 'cal' : location.hash === '#tcn' ? 'tcn' : location.hash === '#out' ? 'out' : 'deals';
      if (calHash) initCal(calHash[1]);
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* fine either way */ }
    }
    webHash();
    /* An invite link: ?join=<code>. Kept on this phone until the login is made and the household joined. */
    const join = /(?:^|[?&])join=([a-z0-9]{10,24})(?:&|$)/i.exec(location.search || '');
    if (join) {
      lsSet('hh.join', join[1].toLowerCase());
      try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* fine either way */ }
      if (!S.signin) S.signin = { mode: 'create', email: '', password: '', error: null, note: null, busy: false };
    }
    /* Back from "Use a different email": straight to making the new login. */
    if (lsGet('hh.create') === '1') { lsSet('hh.create', ''); if (!S.signin) S.signin = { mode: 'create', email: '', password: '', error: null, note: null, busy: false }; }
    /* The home screen's My cards shortcut: ?open=cards opens Deals with a card ready to scan (cardsPending). Taken off
       the address so a reload doesn't open it again. */
    if (/(?:^|[?&])open=cards(?:&|$)/.test(location.search || '')) {
      S.view = 'deals'; S.openCards = true;
      try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* fine either way */ }
    }
    window.addEventListener('hashchange', () => { if (webHash()) { webPending(); safeRender(); } });
    setTimeout(() => loadFeed(), 1200);
    render();
    slowTimer = setTimeout(() => { if (!(S.live.hh && S.live.months)) { S.slow = true; safeRender(); } }, 10000);
    const c = window.claude;
    if (!c || typeof c.use !== 'function') { if (fbConfig()) startFirebase(); else startPreview(); return; }
    Promise.resolve(c.use('db')).then((db) => {
      if (!db) { startPreview(); return; }
      S.db = db; S.mode = 'db';
      Promise.resolve(c.use('user')).then((u) => {
        S.user = u || null;
        if (!u) return null;
        Promise.resolve(typeof u.can === 'function' ? u.can('data.write') : null)
          .then((v) => { if (v === false && !S.readOnly) { S.readOnly = 'rules'; safeRender(); } }, noop);
        return Promise.resolve(typeof u.id === 'function' ? u.id() : null).then((id) => { S.myId = id || null; }, noop);
      }, noop).then(() => { S.idResolved = true; resolveMe(); ensureRent(); safeRender(); });
      subHH(); subMonths();
    }, startPreview);
  }
  /* Hosted on its own as a PWA: Firebase keeps the shared data and each of you signs in with an email and password. */
  function fbConfig() {
    const c = window.HH_FIREBASE;
    return c && typeof c === 'object' && c.apiKey && c.projectId && !/PASTE|YOUR_/i.test(String(c.apiKey) + c.projectId) ? c : null;
  }
  function startFirebase() {
    S.mode = 'firebase';
    const fb = window.firebase;
    if (!fb || typeof fb.initializeApp !== 'function') { S.fbMissing = true; render(); return; }
    try { if (!fb.apps.length) fb.initializeApp(fbConfig()); S.auth = fb.auth(); } catch (e) { S.fbMissing = true; render(); return; }
    S.auth.onAuthStateChanged((u) => {
      S.authUser = u || null; S.authReady = true;
      if (!u) { splashSet(null); lsSet(FACES, ''); }
      if (u && u.emailVerified && !S.root) {
        S.root = FirebaseDB(fb.firestore(), ''); S.myId = u.uid; S.idResolved = true;
        findHousehold();
      }
      safeRender();
    });
  }

  /* ---------- households ---------- */
  /* Each couple has its own household, and everything they save sits inside it. A login points at its household
     from users/<uid>. Before the new rules are published that read is refused, so the app carries on as it always
     has, with the one set of data at the top. */
  const HOUSE = (hid) => '/households/' + hid;
  const myEmail = () => String((S.authUser && S.authUser.email) || '').toLowerCase();
  const newCode = (n) => {
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789', b = new Uint8Array(n), out = [];
    (window.crypto || window.msCrypto).getRandomValues(b);
    b.forEach((x) => out.push(abc[x % abc.length]));
    return out.join('');
  };
  function findHousehold() {
    S.root.doc('/users/' + S.myId).get().then((snap) => {
      const d = snap.exists ? snap.data() : null;
      if (d && typeof d.hid === 'string' && d.hid) (lsGet('hh.join') ? inviteWhileIn(d.hid) : openHousehold(d.hid));
      else noHousehold();
    }, (e) => {
      if (e && e.denied) { S.legacyRules = true; startLegacy(); return; }
      /* Offline: the household this phone opened last time. */
      const last = lsGet('hh.hid');
      if (last) { openHousehold(last); return; }
      subError('hh', e, findHousehold);
    });
  }
  /* An invite opened by someone who already has a household. On their own in it (they tapped Start before the link
     came), they're asked whether to swap; otherwise they carry on in theirs, and are told why. */
  function inviteWhileIn(hid) {
    const code = lsGet('hh.join'), stay = (say) => { lsSet('hh.join', ''); openHousehold(hid); if (say) toast(say); };
    Promise.all([S.root.doc('/invites/' + code).get(), S.root.doc(HOUSE(hid)).get()]).then((r) => {
      const inv = r[0].exists ? r[0].data() : null, h = r[1].exists ? r[1].data() : null;
      if (!inv || typeof inv.hid !== 'string' || inv.hid === hid) return stay();
      if (h && (h.legacy || (h.members || []).length > 1)) return stay('You\'re already in a household with your partner, so that invite wasn\'t used.');
      if (inv.usedBy || !(Date.now() - Number(inv.at) < INVITE_DAYS * 864e5)) return stay('That invite has been used or has run out. Ask for a new one.');
      const go = (n) => { S.gate = { step: 'confirm', code, hid: inv.hid, label: String(inv.label || '').slice(0, 60), from: h ? hid : null, spends: n, busy: false, error: null }; safeRender(); };
      if (!h) return go(0);
      return S.root.collection(HOUSE(hid) + '/months').get().then((q) => {
        let n = 0;
        q.docs.forEach((m) => { const en = (m.exists && m.data().entries) || {}; Object.keys(en).forEach((k) => { if (en[k]) n++; }); });
        go(n);
      });
    }).catch(() => openHousehold(hid));
  }
  /* The empty household someone started by mistake goes once they've joined their partner's. One with spends in it is
     left alone. */
  function dropEmpty(hid) {
    const base = HOUSE(hid);
    return Promise.all(['hh', 'months'].map((c) => S.root.collection(base + '/' + c).get().then((q) => q.docs.filter((d) => d.exists).map((d) => ['delete', base + '/' + c + '/' + d.id]))))
      .then((r) => eachWrite(r[0].concat(r[1]))).then(() => S.root.doc(base).delete()).catch(noop);
  }
  function startLegacy() {
    S.db = S.root;
    subHH(); subMonths();
  }
  let houseUnsub = null, sharedUnsub = null;
  function openHousehold(hid) {
    S.hid = hid; S.gate = null; S.houseGone = false; lsSet('hh.hid', hid);
    S.db = FirebaseDB(window.firebase.firestore(), 'households/' + hid + '/');
    if (houseUnsub) houseUnsub();
    houseUnsub = S.db.doc(HOUSE(hid)).onSnapshot((snap) => {
      if (snap.metadata && snap.metadata.fromCache && !snap.exists) return;
      if (!snap.exists) { S.house = null; S.houseGone = true; safeRender(); return; }
      S.house = snap.data() || {};
      lsSet('hh.pilot', JSON.stringify(Object.assign({}, S.house.pilot && typeof S.house.pilot === 'object' ? S.house.pilot : {}, S.house.legacy === true ? { _ours: true } : {})));
      syncLabel();
      const t = today();
      if (S.house.active !== t && !S.readOnly) S.db.doc(HOUSE(hid)).update({ active: t }).catch(noop);
      safeRender();
    }, (e) => { if (e && e.denied) { S.house = null; S.houseGone = true; } safeRender(); });
    if (!sharedUnsub) {
      sharedUnsub = S.db.doc('/shared/web').onSnapshot((snap) => {
        if (snap.metadata && snap.metadata.fromCache && !snap.exists) return;
        S.webDoc = snap.exists ? snap.data() : null; S.sharedLoaded = true;
        seedShared(); safeRender();
      }, noop);
    }
    /* Only the owner's login may read admin/; the answer says whether this is the owner. */
    S.db.doc('/admin/flag').get().then(() => { S.isAdmin = true; loadNotes(); }, () => { S.isAdmin = false; })
      .then(() => { S.adminChecked = true; seedShared(); webPending(); safeRender(); });
    subHH(); subMonths();
  }
  /* No household yet. One of the two original logins moves the old data across first; anyone else starts their own
     or joins their partner's with a code. */
  function noHousehold() {
    const code = lsGet('hh.join');
    /* Only a clear no means this isn't one of the original two. Offline or any other hiccup asks to try again, so
       neither of them starts an empty household by mistake. */
    const hiccup = () => { S.gate = { step: 'retry', busy: false, error: null }; safeRender(); };
    S.root.doc('/hh/migrated').get().then((snap) => {
      const m = snap.exists ? snap.data() : null;
      if (m && typeof m.hid === 'string') { m.by === S.myId ? moveLegacy(m.hid) : joinLegacy(m.hid); return; }
      S.root.doc('/hh/settings').get().then((s) => { if (s.exists) moveLegacy(null); else gateStart(code); }, hiccup);
    }, (e) => { if (e && e.denied) gateStart(code); else hiccup(); });
  }
  function gateStart(code) {
    S.gate = { step: code ? 'join' : 'start', code: code || '', label: '', busy: false, error: null };
    if (code) lookInvite();
    safeRender();
  }
  function lookInvite() {
    const G = S.gate, code = String(G.code || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (code.length < 10) { G.error = 'That code looks too short. Check it and try again.'; safeRender(); return; }
    G.code = code; G.busy = true; G.error = null; safeRender();
    S.root.doc('/invites/' + code).get().then((snap) => {
      const d = snap.exists ? snap.data() : null;
      G.busy = false;
      if (!d || typeof d.hid !== 'string') { G.error = 'That code didn\'t work. Ask your partner to send a new one.'; G.step = 'join'; }
      else if (d.usedBy) { G.error = 'That code has already been used. Ask your partner for a new one.'; G.step = 'join'; }
      else if (!(Date.now() - Number(d.at) < INVITE_DAYS * 864e5)) { G.error = 'That code has run out. Ask your partner for a new one.'; G.step = 'join'; }
      else { G.step = 'confirm'; G.hid = d.hid; G.label = String(d.label || '').slice(0, 60); }
      safeRender();
    }, () => { G.busy = false; G.error = 'That code didn\'t work. Check you\'re online and try again.'; safeRender(); });
  }
  const INVITE_DAYS = 14;
  function startHousehold() {
    const G = S.gate, hid = newCode(16), t = today();
    G.busy = true; G.error = null; safeRender();
    S.root.batch([
      ['set', HOUSE(hid), { owner: S.myId, members: [S.myId], emails: [myEmail()], label: '', createdAt: Date.now(), active: t }],
      ['set', '/users/' + S.myId, { hid, at: Date.now() }]
    ]).then(() => { lsSet('hh.join', ''); S.guideNew = true; openHousehold(hid); }, () => {
      G.busy = false; G.error = 'Your household couldn\'t be started. Check you\'re online and try again.'; safeRender();
    });
  }
  function joinHousehold() {
    const G = S.gate;
    G.busy = true; G.error = null; safeRender();
    S.root.batch([
      ['set', '/users/' + S.myId, { hid: G.hid, via: G.code, at: Date.now() }],
      ['merge', HOUSE(G.hid), { members: { union: [S.myId] }, emails: { union: [myEmail()] } }],
      ['merge', '/invites/' + G.code, { usedBy: S.myId }]
    ]).then(() => {
      lsSet('hh.join', '');
      (G.from && !G.spends ? dropEmpty(G.from) : Promise.resolve()).then(() => openHousehold(G.hid));
    }, () => {
      G.busy = false; G.step = 'join';
      G.error = 'That code didn\'t work. It may have been used, or the household already has two people. Ask your partner for a new one.';
      safeRender();
    });
  }
  /* The original two: the first to open the new version moves everything into a household and the other joins it. */
  function moveLegacy(hid) {
    S.gate = { step: 'moving', busy: true, error: null };
    safeRender();
    const fresh = !hid;
    if (fresh) hid = newCode(16);
    const claim = fresh ? S.root.doc('/hh/migrated').set({ hid, by: S.myId, at: Date.now() }) : Promise.resolve();
    claim.then(() => copyLegacy(hid, fresh), (e) => {
      /* The other phone got there first. */
      if (e && e.denied) return S.root.doc('/hh/migrated').get().then((s) => { const m = s.data() || {}; if (m.hid) joinLegacy(m.hid); else throw e; });
      throw e;
    }).catch(() => { S.gate = { step: 'moving', busy: false, error: 'Moving your household didn\'t finish. Check you\'re online and try again.' }; safeRender(); });
  }
  const HH_DOCS = ['settings', 'tab', 'rules', 'import', 'photos', 'news', 'deals', 'push', 'ai'];
  function copyLegacy(hid, fresh) {
    const base = HOUSE(hid);
    let had = {};
    const made = fresh ? Promise.resolve(false) : S.root.doc(base).get().then((s) => s.exists, () => false);
    return made.then((exists) => {
      /* Picking up a move that stopped part way: only what isn't there yet, so nothing either of you has saved since
         gets written over. */
      if (exists) {
        return Promise.all([S.root.collection(base + '/hh').get(), S.root.collection(base + '/months').get()]).then((q) => {
          q[0].docs.forEach((d) => { if (d.exists) had['hh/' + d.id] = true; });
          q[1].docs.forEach((d) => { if (d.exists) had['months/' + d.id] = true; });
        });
      }
      return S.root.doc(base).set({ owner: S.myId, members: [S.myId], emails: [myEmail()], label: '', createdAt: Date.now(), active: today(), legacy: true,
        pilot: { splitwise: true, insights: true } });
    }).then(() => Promise.all([S.root.collection('/hh').get(), S.root.collection('/months').get()])).then((r) => {
      const ops = [];
      let web = null;
      r[0].docs.forEach((d) => {
        if (HH_DOCS.indexOf(d.id) < 0 || !d.exists) return;
        const data = d.data();
        if (d.id === 'deals' && data && data.web) web = data.web;
        if (!had['hh/' + d.id]) ops.push(['set', base + '/hh/' + d.id, data]);
      });
      r[1].docs.forEach((d) => { if (d.exists && /^\d{4}-\d{2}$/.test(d.id) && !had['months/' + d.id]) ops.push(['set', base + '/months/' + d.id, d.data()]); });
      /* The website specials become everyone's, if this login is the one that may share them. */
      return eachWrite(ops).then(() => (web ? S.root.doc('/shared/web').set(web).catch(noop) : null));
    }).then(() => S.root.doc('/users/' + S.myId).set({ hid, at: Date.now() })).then(() => openHousehold(hid));
  }
  /* Writes in small groups, each one on its own: the rules check every write against the household, and a batch
     may only make 20 such checks in all. */
  function eachWrite(ops) {
    let p = Promise.resolve();
    for (let i = 0; i < ops.length; i += 8) {
      const part = ops.slice(i, i + 8);
      p = p.then(() => Promise.all(part.map((o) => (o[0] === 'delete' ? S.root.doc(o[1]).delete() : S.root.doc(o[1]).set(o[2])))));
    }
    return p;
  }
  function joinLegacy(hid) {
    S.gate = { step: 'moving', busy: true, error: null };
    safeRender();
    S.root.batch([
      ['set', '/users/' + S.myId, { hid, at: Date.now() }],
      ['merge', HOUSE(hid), { members: { union: [S.myId] }, emails: { union: [myEmail()] } }]
    ]).then(() => openHousehold(hid), () => {
      /* Not moved across yet: give the other phone a moment and try again. */
      S.gate = { step: 'moving', busy: false, error: 'Your household is still moving across. Give it a minute, then try again.' };
      safeRender();
    });
  }
  function startPreview() {
    if (S.mode === 'db' || S.mode === 'preview') return;
    S.mode = 'preview'; S.db = MemoryDB(); S.idResolved = true;
    subHH(); subMonths();
  }
  function markLive(which, snap) {
    if (snap && snap.metadata && snap.metadata.fromCache) return;
    S.live[which] = true;
    if (S.live.hh && S.live.months) { S.slow = false; clearTimeout(slowTimer); }
  }
  const retried = {};
  function subError(which, e, again) {
    S.hhLoaded = true; S.monthsLoaded = true;
    if (e && e.denied) { S.denied = true; safeRender(); return; }
    if (e && e.code === 'unavailable' && !retried[which]) { retried[which] = true; setTimeout(again, 3000); }
    else S.offline = true;
    safeRender();
  }
  /* Firestore can answer first from an empty local cache. Treating that as "nothing saved" would show setup again,
     so wait for the server's answer instead. */
  const waitForServer = (snap) => S.mode === 'firebase' && !!(snap && snap.metadata && snap.metadata.fromCache) && !(snap.docs && snap.docs.length);
  function subHH() {
    S.db.collection('hh').onSnapshot((snap) => {
      if (waitForServer(snap)) return;
      const got = {};
      snap.docs.forEach((d) => { if (d.exists) { got[d.id] = d.data(); knownDocs['hh/' + d.id] = true; } });
      S.settings = got.settings && typeof got.settings === 'object' ? got.settings : null;
      S.tab = got.tab && typeof got.tab === 'object' ? got.tab : null;
      S.rules = got.rules && typeof got.rules === 'object' ? got.rules : null;
      S.imp = got.import && typeof got.import === 'object' ? got.import : null;
      S.photos = got.photos && typeof got.photos === 'object' ? got.photos : null;
      S.newsDoc = got.news && typeof got.news === 'object' ? got.news : null;
      S.dealsDoc = got.deals && typeof got.deals === 'object' ? got.deals : null;
      S.pushDoc = got.push && typeof got.push === 'object' ? got.push : null;
      S.aiDoc = got.ai && typeof got.ai === 'object' ? got.ai : null;
      applyPhotos();
      parseStaged();
      S.hhLoaded = true; S.offline = false;
      markLive('hh', snap); resolveMe(); syncLabel(); ensureRent(); ensureEditor(); pushCheck(); refreshDeals(); seedShared(); webPending(); updateSplash(); safeRender();
    }, (e) => subError('hh', e, subHH));
  }
  function subMonths() {
    S.db.collection('months').onSnapshot((snap) => {
      if (waitForServer(snap)) return;
      const m = {};
      snap.docs.forEach((d) => { if (d.exists) { m[d.id] = d.data(); knownDocs['months/' + d.id] = true; } });
      S.months = m; S.monthsLoaded = true; S.offline = false;
      rebuild(); markLive('months', snap); ensureRent(); safeRender();
    }, (e) => subError('months', e, subMonths));
  }
  /* The household's name in the owner's list and on an invite: your two first names. */
  function houseLabel() {
    const C = cfg(), a = String(C.names.a || '').trim(), b = String(C.names.b || '').trim();
    return (a && b ? a + ' & ' + b : a || b || '').slice(0, 60);
  }
  function syncLabel() {
    if (!S.hid || !S.house || !S.settings || S.readOnly) return;
    const l = houseLabel();
    if (l && S.house.label !== l) { S.house.label = l; S.db.doc(HOUSE(S.hid)).update({ label: l }).catch(noop); }
  }
  /* Staged Splitwise files carry a fingerprint of the original export; a copy that doesn't match is not used. */
  const normText = (t) => String(t).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\s+$/, '');
  function parseStaged() {
    const imp = S.imp;
    if (!imp || imp.status !== 'ready' || !Array.isArray(imp.files)) { S.impParsed = null; S.impKey = null; S.impBad = false; return; }
    const key = String(imp.createdAt) + ':' + imp.files.length;
    if (key === S.impKey) {
      if (S.impParsed) { S.impParsed.rates = imp.rates && typeof imp.rates === 'object' ? imp.rates : {}; S.impParsed.rateNote = String(imp.rateNote || '').slice(0, 120); }
      return;
    }
    S.impKey = key;
    const groups = [];
    let bad = false;
    imp.files.forEach((f) => {
      const text = String((f && f.text) || '');
      if (f && f.check && L.hash(normText(text)) !== f.check) { bad = true; return; }
      const g = L.parseSplitwise(L.parseCSV(text));
      if (g.error) bad = true; else groups.push(g);
    });
    S.impBad = bad;
    S.impParsed = !bad && groups.length ? { groups, rates: imp.rates && typeof imp.rates === 'object' ? imp.rates : {}, rateNote: String(imp.rateNote || '').slice(0, 120) } : null;
  }
  function resolveMe() {
    if (!S.idResolved || !S.settings) return;
    const m = cfg().members;
    if (S.myId) {
      S.me = m.a === S.myId ? 'a' : m.b === S.myId ? 'b' : null;
    } else {
      const ls = lsGet('hh.me');
      S.me = ls === 'a' || ls === 'b' ? ls : null;
    }
  }
  function claim(slot) {
    if (slot !== 'a' && slot !== 'b') return;
    S.me = slot; lsSet('hh.me', slot);
    updateSplash();
    if (S.myId && S.settings && !S.readOnly) {
      const m = cfg().members, patch = {};
      patch[slot] = S.myId;
      if (m[other(slot)] === S.myId) patch[other(slot)] = null;
      upsert('hh/settings', { members: patch }, defaults());
    }
    ensureRent();
    if (S.view === 'custom' && S.draft) { /* keep draft */ }
    render();
  }

  /* ---------- rendering ---------- */
  function focusKey() {
    const a = document.activeElement;
    if (!a || a === document.body || !root.contains(a)) return null;
    if (a.id) return '#' + CSS.escape(a.id);
    const act = a.getAttribute('data-act');
    if (!act) return null;
    const arg = a.getAttribute('data-arg');
    return '[data-act="' + CSS.escape(act) + '"]' + (arg != null ? '[data-arg="' + CSS.escape(arg) + '"]' : '');
  }
  function buildHtml() {
    const ready = S.hhLoaded && S.monthsLoaded && S.idResolved;
    const bn = '<div data-live="banners">' + banners() + '</div>';
    if (S.mode === 'firebase') { const gate = authGate(); if (gate) return bn + gate + dialogHtml(); }
    if (!ready) return viewLoading();
    if (!S.settings) {
      if (S.hid && !S.house) return bn + viewLoading();
      return bn + (S.readOnly ? viewNotSetUp() : S.hid && S.house.owner !== S.myId ? viewWaitSetup() : viewSetup()) + dialogHtml();
    }
    if (!S.me) { const w = welcomeFor(); return bn + (w ? viewWelcome(w, false) : viewWho()) + dialogHtml(); }
    if (S.welcomePreview) return bn + viewWelcome(other(S.me), true) + dialogHtml();
    if (S.openCards) cardsPending();
    if (!S.dialog && !S.newsShown && !S.readOnly && S.view === 'home' && S.live.hh) {
      const due = newsDue();
      if (due) { S.newsShown = true; S.dialog = { type: 'news', id: due.id }; }
    }
    const nav = ['home', 'cal', 'search', 'trips', 'trip', 'deals', 'tcn', 'out', 'insights', 'settings', 'upload', 'custom', 'profile', 'newsedit', 'recap', 'tab', 'help', 'admin', 'feedback'].indexOf(S.view) >= 0;
    const sw = S.view === 'insights' || S.view === 'recap' ? (S.insMode === 'year' ? 'insyear' : 'recapmove') : S.view === 'cal' ? 'calmove' : '';
    const dlg = dialogHtml(), behind = dlg ? ' inert' : '';
    return bn + '<main class="main v-' + esc(S.view) + (nav ? '' : ' no-nav') + '" style="' + meVars() + '"' + (sw ? ' data-swipe="' + sw + '"' : '') + behind + '>' + viewFor(S.view) + '</main>' +
      (nav ? '<div data-live="nav"' + behind + '>' + cardTab() + navBar() + '</div>' : '') + dlg;
  }
  /* While someone types, refresh only the marked live regions that don't hold the field in use. */
  function patchLive(active) {
    const regions = root.querySelectorAll('[data-live]');
    if (!regions.length) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = dress(buildHtml());
    regions.forEach((el) => {
      if (el.contains(active)) return;
      const fresh = tmp.querySelector('[data-live="' + el.getAttribute('data-live') + '"]');
      if (fresh) el.replaceWith(fresh);
    });
  }
  let shownWelcome = null;
  /* In December every screen wears Christmas: a string of fairy lights under the page's heading (or at the top of a
     screen without one, like signing in), the other big totals in pine green with lights, and lights along the top of
     a dialog. Done here, on the finished page, so each screen gets it without its own code. */
  const GARLAND = () => '<div class="garland" aria-hidden="true">' + LIGHTS + '</div>';
  const XSCENE = { home: 'snowman', cal: 'gingerbread', out: 'reindeer', deals: 'presents', insights: 'tree', settings: 'stocking' };
  function dress(html) {
    if (!xmasOn()) return html;
    /* A screen that already hangs its own lights (Home, Out and about, Deals' week card) gets no second string. */
    const ownLights = html.indexOf('class="lights"') >= 0;
    let out = html.replace(/<section class="hero"([^>]*)><span class="blob" aria-hidden="true"><\/span>/g,
      (m, rest) => '<section class="hero xmas"' + rest + '>' + LIGHTS + '<span class="snow" aria-hidden="true"></span>');
    if (!(S.dialog && S.dialog.type === 'wallet')) out = out.replace(/(<div class="dialog" [^>]*>)/, '$1<div class="dlg-garland" aria-hidden="true">' + LIGHTS + '</div>');
    /* Snow on the tops of the big headings' letters: the heading's words, copied into data-snow for the white top. */
    out = out.replace(/<h1 class="title"([^>]*)>([^<]+)<\/h1>/g, (m, a, t) => '<h1 class="title"' + a + ' data-snow="' + t + '">' + t + '</h1>')
      .replace(/(<div class="card-head"><h2)([^>]*)>([^<]+)<\/h2>/g, (m, a, b, t) => a + b + ' data-snow="' + t + '">' + t + '</h2>');
    /* Home's card is Christmas Eve: the moon, and a sleigh that flies in when Home opens. */
    if (XART.moon && XART.sleigh) out = out.replace(/(<section id="homeHero" class="stage xmas"[^>]*>)/, '$1<span class="xart xmoon" aria-hidden="true">' + XART.moon + '</span><span class="xart xsleigh" aria-hidden="true">' + XART.sleigh + '</span>');
    /* Each main page ends on a snowy hill with its own character. */
    const who = XSCENE[S.view];
    if (who && XART.hills && XART[who]) out = out.replace(/<\/main>/, '<div class="xscene xs-' + who + '" aria-hidden="true"><span class="xs-c">' + XART[who] + '</span><span class="xs-h">' + XART.hills + '</span></div></main>');
    if (ownLights || /class="(hero|stage|out-hero) xmas"/.test(out)) return out;
    let done = false;
    out = out.replace(/<header class="top[^"]*"[^>]*>[\s\S]*?<\/header>/, (m) => { done = true; return m + GARLAND(); });
    if (!done) out = out.replace(/<div class="(setup|welcome)[^"]*"[^>]*>/, (m) => m + GARLAND());
    return out;
  }
  function render() {
    if (S.vt) { S.vtWait = true; return; }
    const key = focusKey();
    applyScheme();
    const html = dress(buildHtml());
    S.pendingRender = false;
    /* An unchanged welcome page is left alone, so data arriving doesn't restart its entrance. */
    if (shownWelcome !== null && html === shownWelcome && root.querySelector('.welcome')) return;
    shownWelcome = html.indexOf('<div class="welcome') >= 0 ? html : null;
    const sk = screenKey(), now = performance.now();
    const order = ['home', 'cal', 'out', 'deals'], oa = order.indexOf(String(S.enterKey).split('|')[0]), ob = order.indexOf(sk.split('|')[0]);
    if (sk !== S.enterKey && !S.enterDir && oa >= 0 && ob >= 0 && oa !== ob && !document.documentElement.getAttribute('data-vt')) S.enterDir = ob > oa ? 1 : -1;
    const navWas = root.querySelector('.nav-i.on'), nx = navWas ? navWas.getBoundingClientRect().left : null;
    if (sk !== S.enterKey) { S.enterKey = sk; S.enterAt = now; S.enterDirNow = S.enterDir; }
    S.enterDir = 0;
    const since = now - S.enterAt, entering = sk !== 'pre' && since < 1400 && !reduceMotion();
    root.classList.toggle('enter', entering);
    root.classList.toggle('from-r', entering && S.enterDirNow > 0);
    root.classList.toggle('from-l', entering && S.enterDirNow < 0);
    root.style.setProperty('--enter', (entering ? -Math.round(since) : 0) + 'ms');
    root.innerHTML = html;
    const navNow = root.querySelector('.nav-i.on');
    if (navNow && nx !== null && !reduceMotion()) { const dx = nx - navNow.getBoundingClientRect().left, m = navNow.querySelector('.nav-m'); if (m && Math.abs(dx) > 1) m.animate([{ transform: 'translateX(' + dx + 'px)' }, { transform: 'none' }], { duration: 320, easing: EASE }); }
    if (S.stripNow && S.view === 'home') { const keep = S.stripNow; clearTimeout(S.stripT); S.stripT = setTimeout(() => { S.stripShown = keep; }, 1200); }
    sheetHooks();
    scanAwake();
    runCounts();
    outStripKeep();
    if (S.dialog && !S.dialog.focused) {
      S.dialog.focused = true;
      const f = root.querySelector('.dialog input:not([type="file"]), .dialog textarea') || root.querySelector('.dialog .btn-primary, .dialog .btn-danger, .dialog .op-close, .ystory .ys-next');
      /* A button low in a long sheet takes the focus without scrolling the sheet down to it, so the sheet opens at its
         top, with its title, X and grabber in view. A field still scrolls into view, to type in. */
      if (f) f.focus(f.tagName === 'BUTTON' ? { preventScroll: true } : undefined);
    } else if (key) {
      /* Not a drop-down: on iPhone, focusing one opens its picker again straight after you've picked. */
      const el = root.querySelector(key);
      if (el && el.tagName !== 'SELECT') el.focus({ preventScroll: true });
    }
  }
  /* ---------- motion ---------- */
  /* Each screen plays its entrance once. A redraw from syncing data keeps --enter at minus the time since the screen
     opened, so animations carry on from where they were instead of starting again. Numbers count from what you last
     saw to the new value, so coming back to Home after adding a spend shows the change. Reduced motion turns it all off. */
  const reduceMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  function screenKey() {
    if (!S.settings || !S.me || S.welcomePreview) return 'pre';
    let k = S.view === 'recap' ? 'insights' : S.view;
    if (k === 'insights') k += '|' + S.insMode + '|' + S.recapOffset + '|' + S.insYearOff;
    if (k === 'cal' && S.cal) k += '|' + S.cal.y + '-' + S.cal.m;
    return k;
  }
  let countRaf = 0;
  function runCounts() {
    cancelAnimationFrame(countRaf);
    const jobs = Array.from(root.querySelectorAll('[data-count]')).map((el) => {
      const to = Number(el.getAttribute('data-count')) || 0, key = el.getAttribute('data-ck') || '';
      return { el, to, key, from: Object.prototype.hasOwnProperty.call(S.countsShown, key) ? S.countsShown[key] : 0, fmt: el.getAttribute('data-fmt') === 'c' ? L.fmt : L.fmtRound };
    });
    if (!jobs.length) return;
    if (!root.classList.contains('enter')) { jobs.forEach((j) => { S.countsShown[j.key] = j.to; }); return; }
    const step = () => {
      const p = Math.min(1, (performance.now() - S.enterAt) / 850), k = 1 - Math.pow(1 - p, 3);
      jobs.forEach((j) => { if (j.from !== j.to && j.el.isConnected) j.el.textContent = j.fmt(Math.round(j.from + (j.to - j.from) * k)); });
      if (p < 1) countRaf = requestAnimationFrame(step);
      else jobs.forEach((j) => { S.countsShown[j.key] = j.to; });
    };
    step();
  }
  /* Swipe sideways to change month (or year) in Insights and the Calendar. Charts and fields keep their own touch. */
  let swipe = null;
  document.addEventListener('pointerdown', (ev) => {
    swipe = null;
    if (ev.pointerType !== 'touch' || !ev.target.closest) return;
    const z = ev.target.closest('[data-swipe]');
    if (!z || !root.contains(z) || ev.target.closest('.pace, .cols-plot, input, textarea, select, .specials, .lc-code') || (ev.target.closest('.dialog') && !z.closest('.dialog'))) return;
    swipe = { x: ev.clientX, y: ev.clientY, t: Date.now(), act: z.getAttribute('data-swipe') };
  });
  document.addEventListener('pointerup', (ev) => {
    const s = swipe;
    swipe = null;
    if (!s || ev.pointerType !== 'touch') return;
    const dx = ev.clientX - s.x, dy = ev.clientY - s.y;
    if (Math.abs(dx) < 60 || Math.abs(dy) > 45 || Date.now() - s.t > 800) return;
    const fn = ACT[s.act];
    if (fn) fn(dx < 0 ? '1' : '-1');
  });
  document.addEventListener('pointercancel', () => { swipe = null; });

  /* Re-render for data that arrived on its own. Waits while someone is typing or pressing,
     so a live update never swaps a button out from under a tap. */
  let pointerDown = false;
  function safeRender() {
    if (pointerDown) { S.pendingRender = true; setTimeout(flushPending, 60); return; }
    const a = document.activeElement;
    if (a && root.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'file' && a.type !== 'date') {
      S.pendingRender = true; patchLive(a); return;
    }
    render();
  }
  function flushPending() {
    if (!S.pendingRender) return;
    if (pointerDown) { setTimeout(flushPending, 60); return; }
    safeRender();
  }
  function viewFor(v) {
    switch (v) {
      case 'cal': return viewCal();
      case 'search': return viewSearch();
      case 'trips': return viewTrips();
      case 'trip': return viewTrip();
      case 'deals': return dealsView();
      case 'out': return viewOut();
      case 'tcn': return viewTcn();
      case 'add': return S.add ? viewAdd() : viewHome();
      case 'tab': return viewTab();
      case 'upload': return viewUpload();
      case 'recap':
      case 'insights': return pilot('insights') ? viewInsights() : viewHome();
      case 'help': return viewHelp();
      case 'feedback': return inHouse() ? viewFeedback() : viewSettings();
      case 'admin': return S.isAdmin ? viewAdmin() : viewSettings();
      case 'settings': return viewSettings();
      case 'profile': return viewProfile();
      case 'newsedit': return viewNewsEdit();
      case 'custom': return viewCustom();
      default: return viewHome();
    }
  }
  function banners() {
    let b = '';
    if (S.mode === 'preview') b += '<div class="banner">Preview only. Nothing here is saved. ' + (window.HH_FIREBASE ? 'Add your Firebase settings to firebase-config.js to save and share.' : 'Open the published app to save and share.') + '</div>';
    if (S.readOnly === 'rules') b += '<div class="banner ro">' + (S.mode === 'firebase' ? 'This login can look, but changes won\'t save.' : 'You can look, but changes won\'t save from this account. Ask whoever shared this to make you an Editor.') + '</div>';
    if (S.readOnly === 'off') b += '<div class="banner ro">Changes can\'t be saved right now.</div>';
    if (S.offline) b += '<div class="banner">Your data can\'t be reached right now. What you see may be out of date.</div>';
    else if (S.slow) b += '<div class="banner">Still connecting. What you see may be out of date.</div>';
    return b;
  }
  function av(p, small) {
    const cls = 'av' + (small === 'xl' ? ' xl' : small ? ' sm' : '');
    if (p === 'both' || p === 'mixed') return '<span class="' + cls + ' av-duo" aria-hidden="true"><i style="background:' + colOf('a').main + '"></i><i style="background:' + colOf('b').main + '"></i></span>';
    const c = colOf(p), ph = hasPhoto(p);
    return '<span class="' + cls + (ph ? ' ph ph-' + p : '') + '" style="background-color:' + c.main + ';color:' + c.on + '" aria-hidden="true">' + (ph ? '' : esc(initial(nm(p)))) + '</span>';
  }
  const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  const hasPhoto = (p) => !!(S.photos && typeof S.photos[p] === 'string' && S.photos[p].length < 80000 && PHOTO_RE.test(S.photos[p]));
  let photoCss = null;
  const pc = (n) => Math.round(n * 100) / 100 + '%';
  function applyPhotos() {
    /* A photo with the face small or off to one side is zoomed in on the face (see checkFaces). */
    const css = ['a', 'b'].filter(hasPhoto).map((p) => {
      const fr = faceOf(S.photos[p]), f = fr && fr.f;
      return '.av.ph-' + p + '{background-image:url("' + S.photos[p] + '")' +
        (f ? ';background-size:' + pc(100 / f[2]) + ';background-position:' + pc(f[0] / (1 - f[2]) * 100) + ' ' + pc(f[1] / (1 - f[2]) * 100) : '') + '}';
    }).join('');
    checkFaces();
    if (css === photoCss) return;
    photoCss = css;
    let el = document.getElementById('hhPhotos');
    if (!el) { el = document.createElement('style'); el.id = 'hhPhotos'; document.head.appendChild(el); }
    el.textContent = css;
  }
  /* A canvas as a JPEG under `cap` characters: the quality steps down until it fits, or null if it never does. */
  function jpegUnder(c, cap, q) {
    let out = c.toDataURL('image/jpeg', q);
    while (out.length > cap && q > 0.5) { q -= 0.06; out = c.toDataURL('image/jpeg', q); }
    return out.length <= cap ? out : null;
  }
  /* Photos are saved at up to 512px (never bigger than the photo itself, and never under 256), so the loading screen's
     picture stays sharp on a phone's screen. Kept under PHOTO_CAP characters: inside what every version of the app
     takes, so a phone that hasn't updated yet still shows it. */
  const PHOTO_CAP = 78000;
  /* A square around the face, as a small JPEG that fits in the shared data. With no face found, or if the face finder
     can't be reached in 15 seconds, a square from the middle of the photo, as before (and the phones look for the face
     again later, see checkFaces). */
  function readPhoto(file) {
    let url = '';
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type || 'image/')) { reject(new Error('type')); return; }
      const img = new Image();
      url = URL.createObjectURL(file);
      img.onload = () => (Math.min(img.naturalWidth, img.naturalHeight) ? resolve(img) : reject(new Error('empty')));
      img.onerror = () => reject(new Error('decode'));
      img.src = url;
    }).then((img) => {
      const late = new Promise((res) => setTimeout(() => res(undefined), window.HH_FACE_LIMIT != null ? Number(window.HH_FACE_LIMIT) : 15000));
      return Promise.race([faceFrame(img).catch(() => undefined), late]).then((fr) => {
        const w = img.naturalWidth, h = img.naturalHeight, side = Math.min(w, h), sq = fr || { x: (w - side) / 2, y: (h - side) / 2, s: side };
        let out = null;
        for (let n = Math.min(512, Math.max(256, Math.round(sq.s))); !out; n = Math.max(256, Math.round(n * 0.85))) {
          const c = document.createElement('canvas');
          c.width = c.height = n;
          const g = c.getContext('2d');
          g.imageSmoothingQuality = 'high';
          g.drawImage(img, sq.x, sq.y, sq.s, sq.s, 0, 0, n, n);
          out = jpegUnder(c, PHOTO_CAP, 0.86) || (n === 256 ? c.toDataURL('image/jpeg', 0.4) : null);
        }
        lsSet(PHOTO_NEW, printOf(out));
        /* Framed already, or no face in it: nothing more to look for. */
        if (fr !== undefined) faceSet(out, { f: 0 });
        return out;
      });
    }).then((out) => { URL.revokeObjectURL(url); return out; }, (e) => { if (url) URL.revokeObjectURL(url); throw e; });
  }
  function segBtn(act, val, pressed, label, person) {
    let style = '';
    if (pressed && person) { const c = colOf(person); style = ' style="background:' + c.main + ';color:' + c.on + '"'; }
    return '<button type="button" data-act="' + act + '" data-arg="' + esc(val) + '" aria-pressed="' + (pressed ? 'true' : 'false') + '"' + style + '>' + esc(label) + '</button>';
  }
  function navBar() {
    const on = (v) => S.view === v || (v === 'deals' && S.view === 'tcn') || (v === 'cal' && (S.view === 'search' || S.view === 'trips' || S.view === 'trip'));
    const item = (v, ic, label, extra) => '<button class="nav-i' + (on(v) ? ' on' : '') + '" data-act="go" data-arg="' + v + '"' + (on(v) ? ' aria-current="page"' : '') + '>' + (on(v) ? '<i class="nav-m" aria-hidden="true"></i>' : '') + icon(ic) + '<span>' + label + '</span>' + (extra || '') + '</button>';
    const fresh = notices().some((x) => x.kind === 'sp');
    /* Two each side of the +. With Out and about, it sits before Deals, and Insights moves to Home and Settings. */
    const deals = item('deals', 'tag', 'Deals', fresh ? '<span class="dot-badge" aria-hidden="true"></span><span class="sr">, new specials</span>' : '');
    const right = pilot('out') ? item('out', festive() ? 'tree' : 'star', 'Out') + deals : deals + (pilot('insights') ? item('insights', 'chart', 'Insights') : item('settings', 'gear', 'Settings'));
    return '<nav class="nav" aria-label="Main">' + item('home', 'home', 'Home') + item('cal', 'cal', 'Calendar') +
      (S.readOnly ? '' : '<button class="nav-add" data-act="add" aria-label="Add a spend' + (snapReady() ? ' or capture a receipt' : '') + '">' + icon('plus') + '</button>') +
      right + '</nav>';
  }
  /* While it opens: the other one of us rotating, or the blob before there's a photo. Each redraw picks the turn up
     where it was rather than starting it again. The picture fits a circle the box can hold, so it never pokes out as it
     goes round, and its shadow stays underneath. */
  function viewLoading() {
    const sp = splashGet();
    const pic = sp ? '<div class="twirl' + (sp.cut ? ' cut' : '') + '" aria-hidden="true"><div class="twirl-turn" style="animation-delay:-' + Math.round(performance.now() % TWIRL_MS) + 'ms">' +
      '<img class="twirl-pic" src="' + esc(sp.src) + '" alt=""></div></div>' : '<div class="blob" aria-hidden="true"></div>';
    const xm = xmasOn();
    const star = xm ? '<svg class="xmas-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>' : '';
    return '<div class="loading' + (xm ? ' xmas' : '') + '">' + (xm ? LIGHTS + '<span class="snow" aria-hidden="true"></span>' : '') + star + pic + '<p class="title sm">Opening your household</p>' +
      (S.slow ? '<p class="muted">This is taking a while. Check your connection.</p>' : '<p class="muted">' + (xm ? 'Merry Christmas, you two' : 'Just a moment') + '</p>') + '</div>';
  }
  /* ---------- the loading screen's photo ---------- */
  /* The loading screen shows the other one of us: each phone shows the other person. It shows before sign-in
     and the data, so each phone keeps the picture in its own storage: the other one's photo straight away, then a
     cut-out of just them once the phone has made one. It's kept with a fingerprint of the photo, so a new photo is
     picked up, and cleared on signing out. */
  /* The old small photos (256px or less, saved before photos went to 512px), for the nudge on your Profile card. A
     photo this phone saved itself never counts, even from a small original. */
  const PHOTO_NEW = 'hh.photoNew', photoPx = {};
  function photoSmall(p) {
    if (!hasPhoto(p)) return false;
    const url = S.photos[p], k = printOf(url);
    if (lsGet(PHOTO_NEW) === k) return false;
    if (photoPx[k] === undefined) {
      photoPx[k] = 0;
      const img = new Image();
      img.onload = () => { photoPx[k] = img.naturalWidth || 0; if (photoPx[k] && photoPx[k] < 300 && S.view === 'profile') safeRender(); };
      img.src = url;
    }
    return photoPx[k] > 0 && photoPx[k] < 300;
  }
  const SPLASH = 'hh.splash', SPLASH_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, TWIRL_MS = 2200;
  const FACES = 'hh.faces', faceTried = {}, faceDone = {};
  let facing = false;
  function splashGet() {
    try {
      const v = JSON.parse(lsGet(SPLASH) || 'null');
      return v && (v.p === 'a' || v.p === 'b') && typeof v.src === 'string' && v.src.length < 400000 && SPLASH_RE.test(v.src) ? v : null;
    } catch (e) { return null; }
  }
  const splashSet = (v) => lsSet(SPLASH, v ? JSON.stringify(v) : '');
  /* A short fingerprint of a photo, to tell when it changes. */
  function printOf(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36) + s.length.toString(36);
  }
  let splashKey = '', cutting = false;
  function updateSplash() {
    if (S.mode !== 'firebase' || !S.hhLoaded || (S.me !== 'a' && S.me !== 'b')) return;
    const o = other(S.me), url = hasPhoto(o) ? S.photos[o] : '', fr = url ? faceOf(url) : null, h = url ? printOf(url) + (fr ? '.' + printOf(fr.src) : '') : '';
    if (o + h === splashKey) return;
    splashKey = o + h;
    if (!url) { splashSet(null); return; }
    let sp = splashGet();
    if (!sp || sp.p !== o || sp.h !== h) { sp = { p: o, h, src: fr ? fr.src : url, cut: false, tries: 0, at: 0 }; splashSet(sp); }
    /* Until the phone has looked for the face, it waits to cut them out, so it cuts out the face rather than the whole photo. */
    if (fr === undefined && !faceDone[printOf(url)]) { splashKey = ''; return; }
    /* A cut-out that didn't work is tried again a day later, three times at most. Nobody found in the photo won't change, so that's it for that photo. */
    if (sp.cut || cutting || sp.tries >= 3 || Date.now() - (sp.at || 0) < 864e5) return;
    cutting = true;
    const src = sp.src;
    setTimeout(() => cutOut(src).then((png) => {
      const now = splashGet();
      if (now && now.h === h) splashSet({ p: o, h, src: png, cut: true });
    }, (e) => {
      const now = splashGet();
      if (now && now.h === h) splashSet(Object.assign(now, { tries: e && e.message === 'nobody' ? 3 : (now.tries || 0) + 1, at: Date.now() }));
    }).then(() => { cutting = false; }), window.HH_CUTOUT_WAIT != null ? Number(window.HH_CUTOUT_WAIT) : 3000);
  }
  /* Finds the person in a photo on this phone, so the photo never leaves it: Google's MediaPipe, fetched from a CDN only
     when a cut-out is needed (a new photo), gives how sure it is that each pixel is the person. Tests swap in window.HH_CUTOUT. */
  const MP_LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.2';
  const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
  function personMask(img) {
    if (typeof window.HH_CUTOUT === 'function') return Promise.resolve().then(() => window.HH_CUTOUT(img));
    return import(MP_LIB + '/vision_bundle.mjs')
      .then((v) => v.FilesetResolver.forVisionTasks(MP_LIB + '/wasm').then((files) => v.ImageSegmenter.createFromOptions(files, {
        baseOptions: { modelAssetPath: MP_MODEL, delegate: 'CPU' }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false })))
      .then((seg) => {
        try {
          /* Two masks come back, the background's then the person's. */
          const r = seg.segment(img), ms = r.confidenceMasks || [], m = ms[ms.length > 1 ? 1 : 0];
          const out = m ? { w: m.width, h: m.height, data: Float32Array.from(m.getAsFloat32Array()) } : null;
          r.close();
          return out;
        } finally { seg.close(); }
      });
  }
  /* The photo with everything but the person see-through, a soft edge, and cropped to them with a little room. */
  function cutOut(url) {
    return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('image')); img.src = url; })
      .then((img) => personMask(img).then((mk) => {
        if (!mk || !(mk.w > 0) || !(mk.h > 0) || !mk.data || mk.data.length < mk.w * mk.h) throw new Error('nobody');
        const W = img.naturalWidth, H = img.naturalHeight, c = document.createElement('canvas');
        c.width = W; c.height = H;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        const px = g.getImageData(0, 0, W, H), d = px.data, a = new Float32Array(W * H);
        /* The outline comes back smaller than the photo, so it's blended between its points for a smooth edge. */
        const mv = (i, j) => mk.data[Math.max(0, Math.min(mk.h - 1, j)) * mk.w + Math.max(0, Math.min(mk.w - 1, i))];
        const at = (x, y) => {
          const fx = (x + 0.5) * mk.w / W - 0.5, fy = (y + 0.5) * mk.h / H - 0.5, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
          return (mv(i, j) * (1 - u) + mv(i + 1, j) * u) * (1 - v) + (mv(i, j + 1) * (1 - u) + mv(i + 1, j + 1) * u) * v;
        };
        /* In case a mask comes back the other way round: the top corners of a portrait are background. */
        const flip = (at(1, 1) + at(W - 2, 1)) / 2 > at(W >> 1, Math.round(H * 0.6));
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = flip ? 1 - at(x, y) : at(x, y); a[y * W + x] = Math.min(1, Math.max(0, (v - 0.3) / 0.4)); }
        let n = 0, x0 = W, y0 = H, x1 = -1, y1 = -1;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          let t = 0, k = 0;
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const xx = x + i, yy = y + j; if (xx >= 0 && yy >= 0 && xx < W && yy < H) { t += a[yy * W + xx]; k++; } }
          const v = t / k;
          d[(y * W + x) * 4 + 3] = Math.round(v * 255);
          if (v > 0.5) n++;
          if (v > 0.1) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        }
        /* Hardly any of it a person, or nearly all of it: that's not a cut-out, so the round photo stays. */
        if (n < W * H * 0.04 || n > W * H * 0.97) throw new Error('nobody');
        g.putImageData(px, 0, 0);
        const pad = Math.round(Math.max(W, H) * 0.05);
        x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
        /* Kept on this phone only: a PNG if it fits, a WebP (where the phone makes them) if not, else a step smaller. */
        const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
        for (let k = Math.min(1, 512 / Math.max(cw, ch)); k > 0.3; k *= 0.85) {
          const o = document.createElement('canvas');
          o.width = Math.max(1, Math.round(cw * k)); o.height = Math.max(1, Math.round(ch * k));
          const og = o.getContext('2d');
          og.imageSmoothingQuality = 'high';
          og.drawImage(c, x0, y0, cw, ch, 0, 0, o.width, o.height);
          const png = o.toDataURL('image/png');
          if (SPLASH_RE.test(png) && png.length < 400000) return png;
          const wp = o.toDataURL('image/webp', 0.9);
          if (/^data:image\/webp/.test(wp) && SPLASH_RE.test(wp) && wp.length < 400000) return wp;
        }
        throw new Error('size');
      }));
  }
  /* ---------- faces ---------- */
  /* Where the face is in a photo, found on this phone too: MediaPipe's face finder, fetched only when a photo needs it.
     It looks at the whole photo, then, if no face turns up, at nine closer squares of it, as a face far from the camera
     is too small to find in the whole photo. The biggest face wins. Gives a square around it, with room for hair and a
     little neck, in the photo's pixels, or null for no face. Tests swap in window.HH_FACE. */
  const MP_FACE = ['https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite',
    'https://huggingface.co/litert-community/MediaPipe-FaceDetector-BlazeFace-Short-Range/resolve/main/blaze_face_short_range.tflite'];
  let faceDet = null;
  function faceDetector() {
    if (!faceDet) {
      faceDet = import(MP_LIB + '/vision_bundle.mjs').then((v) => v.FilesetResolver.forVisionTasks(MP_LIB + '/wasm').then((files) => {
        const make = (i) => v.FaceDetector.createFromOptions(files, { baseOptions: { modelAssetPath: MP_FACE[i], delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: 0.55 })
          .catch((e) => { if (i + 1 < MP_FACE.length) return make(i + 1); throw e; });
        return make(0);
      }));
      faceDet.catch(() => { faceDet = null; });
    }
    return faceDet;
  }
  function facesIn(cv) {
    if (typeof window.HH_FACE === 'function') return Promise.resolve().then(() => window.HH_FACE(cv));
    return faceDetector().then((fd) => ((fd.detect(cv) || {}).detections || []).filter((d) => d && d.boundingBox).map((d) => ({
      x: d.boundingBox.originX, y: d.boundingBox.originY, w: d.boundingBox.width, h: d.boundingBox.height, score: d.categories && d.categories[0] ? d.categories[0].score : 1 })));
  }
  function faceFrame(img) {
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    if (!(W > 0) || !(H > 0)) return Promise.resolve(null);
    const view = (x, y, w, h, px) => {
      const c = document.createElement('canvas'), k = Math.min(px / Math.max(w, h), 4);
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
      return { c, x, y, k: c.width / w };
    };
    const look = (v) => facesIn(v.c).then((fs) => (Array.isArray(fs) ? fs : [])
      .filter((f) => f && f.w > 0 && f.h > 0 && isFinite(f.x) && isFinite(f.y) && !(f.score < 0.55))
      .map((f) => ({ x: v.x + f.x / v.k, y: v.y + f.y / v.k, w: f.w / v.k, h: f.h / v.k })));
    const t = Math.min(W, H) / 2, tiles = [];
    [0, 0.5, 1].forEach((fy) => [0, 0.5, 1].forEach((fx) => tiles.push([(W - t) * fx, (H - t) * fy])));
    return look(view(0, 0, W, H, Math.min(1024, Math.max(W, H))))
      .then((fs) => (fs.length ? fs : tiles.reduce((p, xy) => p.then((all) => look(view(xy[0], xy[1], t, t, 256)).then((more) => all.concat(more))), Promise.resolve([]))))
      .then((fs) => {
        if (!fs.length) return null;
        const f = fs.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a)), m = Math.max(f.w, f.h), s = Math.min(W, H, m * 2.2);
        const cx = f.x + f.w / 2, cy = f.y + f.h / 2 - m * 0.18;
        return { x: Math.max(0, Math.min(W - s, cx - s / 2)), y: Math.max(0, Math.min(H - s, cy - s / 2)), s };
      });
  }
  /* Photos saved before the app looked for faces (or when it couldn't reach the face finder): each phone looks once,
     and keeps where the face is, with a close-up for the loading screen, against a fingerprint of the photo. A face
     that's small or off to one side is zoomed in on; nothing changes in the shared photo. Cleared on signing out. */
  function facesGet() {
    try { const v = JSON.parse(lsGet(FACES) || 'null'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; }
  }
  /* undefined: not looked at yet; null: leave the photo as it is; otherwise the face's square (as parts of the photo) and the close-up. */
  function faceOf(url) {
    const v = facesGet()[printOf(url)];
    if (!v || typeof v !== 'object') return undefined;
    const f = v.f;
    const ok = Array.isArray(f) && f.length === 3 && f.every((n) => typeof n === 'number' && n >= 0 && n <= 1) && f[2] >= 0.15 && f[2] < 0.86 &&
      f[0] + f[2] <= 1.001 && f[1] + f[2] <= 1.001 && typeof v.src === 'string' && v.src.length < 120000 && SPLASH_RE.test(v.src);
    return ok ? { f, src: v.src } : null;
  }
  function faceSet(url, v) {
    const all = facesGet(), keep = {}, live = ['a', 'b'].filter(hasPhoto).map((p) => printOf(S.photos[p]));
    Object.keys(all).forEach((k) => { if (live.indexOf(k) >= 0) keep[k] = all[k]; });
    keep[printOf(url)] = v;
    lsSet(FACES, JSON.stringify(keep));
  }
  function checkFaces() {
    if (facing || S.mode !== 'firebase') return;
    const first = S.me === 'a' || S.me === 'b' ? [other(S.me), S.me] : ['a', 'b'];
    const url = first.filter(hasPhoto).map((p) => S.photos[p]).filter((u) => faceOf(u) === undefined && !faceTried[printOf(u)])[0];
    if (!url) return;
    const k = printOf(url);
    facing = true; faceTried[k] = true;
    setTimeout(() => new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = () => rej(new Error('image')); img.src = url; })
      .then((img) => faceFrame(img).then((fr) => {
        const W = img.naturalWidth, H = img.naturalHeight;
        if (!fr || Math.abs(W - H) > 2 || fr.s >= Math.min(W, H) * 0.86) { faceSet(url, { f: 0 }); return; }
        const c = document.createElement('canvas'), n = Math.max(192, Math.min(512, Math.round(fr.s)));
        c.width = c.height = n;
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, fr.x, fr.y, fr.s, fr.s, 0, 0, n, n);
        faceSet(url, { f: [fr.x / W, fr.y / H, fr.s / W], src: jpegUnder(c, 110000, 0.88) || c.toDataURL('image/jpeg', 0.5) });
      }))
      .catch(() => { /* the face finder couldn't be reached: the next time the app opens */ })
      .then(() => { faceDone[k] = true; facing = false; photoCss = null; applyPhotos(); splashKey = ''; updateSplash(); }),
    window.HH_FACE_WAIT != null ? Number(window.HH_FACE_WAIT) : 2000);
  }
  function viewNotSetUp() {
    return '<div class="setup"><h1>Not set up yet</h1><p class="lead">Once this is set up, your shared spends will show here.</p></div>';
  }

  /* ---------- home ---------- */
  function viewHome() {
    const C = cfg(), t = today(), p = curPeriod(), all = spendsIn(p), bt = L.budgetTotals(all, C.budgetSkip), spent = C.budget ? bt.towards : bt.all;
    const daysLeft = L.daysBetweenInclusive(t, p.end);
    const xm = xmasOn(), cd = xm ? outCountdown(t) : '';
    let story = '';
    const left = C.budget ? C.budget - spent : 0, over = left < 0, perDay = C.budget && !over && daysLeft > 0 ? Math.floor(left / daysLeft / 100) * 100 : 0;
    const days = daysLeft === 1 ? 'today' : 'the next ' + daysLeft + ' days';
    /* The month as a picture: a column a day in our two colours, on the phone's own colour. One number, one sentence. */
    const hero = '<section id="homeHero" class="stage' + (xm ? ' xmas' : '') + '" aria-label="' + (C.budget ? 'Budget' : 'Spending') + '">' + (xm ? LIGHTS + '<span class="snow" aria-hidden="true"></span>' : '') +
      '<p class="stage-v' + (over ? ' over' : '') + '" data-count="' + Math.abs(C.budget ? left : spent) + '" data-ck="home-left">' + L.fmtRound(Math.abs(C.budget ? left : spent)) + '</p>' +
      '<p class="stage-say">' + (!C.budget ? 'spent so far, with ' + daysLeft + (daysLeft === 1 ? ' day' : ' days') + ' to go'
        : over ? 'over budget, with ' + daysLeft + (daysLeft === 1 ? ' day' : ' days') + ' to go' : 'left for ' + days + (daysLeft > 1 ? ', about <strong>' + L.fmtRound(perDay) + ' a day</strong>' : '')) + '</p>' +
      monthStrip(p, t, all, C) +
      (C.budget ? '<p class="stage-of">Spent ' + L.fmt(spent) + ' of ' + L.fmtRound(C.budget) + (bt.marked ? ', plus ' + L.fmt(bt.marked) + ' not in the budget' : '') + (C.budgetSkip.length ? '. Not counting ' + esc(listNames(C.budgetSkip)) : '') + '</p>'
        : pilot('insights') ? '<button class="link" data-act="go" data-arg="custom">Set a monthly budget</button>' : '') + '</section>';
    /* Through December this year's story so far, and all January last year's, waits under the main card. */
    const mo = t.slice(5, 7), ysY = mo === '12' ? Number(t.slice(0, 4)) : mo === '01' ? Number(t.slice(0, 4)) - 1 : 0;
    if (ysY && pilot('insights') && S.entries.some((e) => L.isSpend(e) && e.date.slice(0, 4) === String(ysY))) story = homeRow('yearstory', ysY, 'star', mo === '12' ? 'Our ' + ysY + ' so far' : 'Our ' + ysY + ' is ready', 'Your year together, one tap at a time', 'hl-story');
    /* The greeting runs the full width, so the countdown fits on its line; the month and the two of you sit under it. */
    let out = '<header class="top home-top' + (xm ? ' xmas' : '') + '"><div><h1 class="title">' + esc(L.periodLabel(p, t)) + '</h1>' + (cd ? '<p class="xmas-cd">' + esc(cd) + '</p>' : '') + '</div>' +
      '<button class="icon-btn" data-act="go" data-arg="settings" aria-label="Settings">' + icon('gear') + '</button></header>' + hero + notices().map(noticeHtml).join('') + stagedCard();

    /* Home keeps to the day to day: who owes who straight under the budget, then one short list of what's waiting for
       us and what's on (things to do first), then Insights in short with the bills coming up. */
    out += balanceCard() + guideCard();
    const items = tabItems(), rows = [];
    if (S.tab && S.tab.open) rows.push(homeRow('go', 'tab', 'sun', items.length + (items.length === 1 ? ' spend' : ' spends') + ' · ' + L.fmt(sumAmt(items)), 'Day tab open', 'attn'));
    const n = pendingAll().length;
    if (n) rows.push(homeRow('go', 'upload', n, 'Check ' + n + (n === 1 ? ' spend' : ' spends'), hasCard() ? 'From ' + poss(nm(holder())) + ' card' : 'From card statements', 'attn'));
    const waiting = isEditor() && !S.readOnly && rel().length ? noteFor(rel()[0].id) : null;
    if (waiting && waiting.status === 'draft') rows.push(homeRow('go', 'newsedit', 'pencil', 'Note for ' + nm(other(S.me)), 'Claude\'s draft for ' + dateY(waiting.date) + ' is ready', 'attn'));
    rows.push(outHomeCard(), story);
    const list = rows.filter(Boolean);
    if (list.length) out += '<section class="card home-list" aria-label="For you two">' + list.join('') + '</section>';
    if (C.home.recap !== false && pilot('insights')) out += homeInsights(p, t, C.home.soon !== false);
    else if (C.home.soon !== false) out += comingUpCard();
    if (!S.entries.length) {
      out += '<section class="card note-card"><h2>Start with one spend</h2><p>Tap the plus to add what you spent today, or bring in ' + (hasCard() ? esc(poss(nm(holder()))) + ' card statement' : 'a card statement') + ' from Settings, under Upload.</p></section>';
    }
    return out;
  }
  /* Insights in short, on Home: this month so far against the same stretch of last month, the top three categories,
     and the way into the full page. */
  /* This month on Home, in one card: how it's going against last month, one chart of where it's gone (the top three
     categories) with the bills still to come before the month ends hatched on the same scale, then what's coming up. */
  function homeInsights(p, t, soon) {
    const list = spendsIn(p), total = sumAmt(list);
    const elapsed = Math.min(L.daysBetweenInclusive(p.start, p.end), L.daysBetweenInclusive(p.start, t));
    const prevP = L.shiftPeriod(p, -1), cutEnd = L.addDays(prevP.start, elapsed - 1);
    const prevTotal = sumAmt(spendsIn({ start: prevP.start, end: cutEnd < prevP.end ? cutEnd : prevP.end })), diff = total - prevTotal;
    const prevName = esc(L.periodLabel(prevP, t));
    const line = !total ? 'Nothing shared yet this month.'
      : L.fmtRound(total) + ' so far · ' + (!prevTotal ? 'nothing by this time in ' + prevName : Math.abs(diff) < 100 ? 'about the same as this time in ' + prevName
        : '<strong class="' + (diff < 0 ? 'less' : 'more') + '">' + L.fmtRound(Math.abs(diff)) + (diff < 0 ? ' less' : ' more') + '</strong> than this time in ' + prevName);
    const cats = byCat(list), top = Object.keys(cats).sort((a, b) => cats[b] - cats[a]).slice(0, 3);
    const rows = soon ? comingUpRows() : [];
    const toCome = rows.filter((r) => !r.rent && r.when <= p.end).reduce((a, r) => a + r.amount, 0);
    const approx = rows.some((r) => !r.rent && r.when <= p.end && r.approx);
    const bars = top.map((c, i) => ({ n: esc(c), v: cats[c], cls: 'c' + i })).concat(toCome ? [{ n: 'Bills to come', v: toCome, cls: 'tocome', approx }] : []);
    const max = bars.length ? Math.max(...bars.map((b) => b.v)) : 1;
    const add = S.readOnly || !soon ? '' : '<button class="link sm" data-act="billsopen">Add a bill</button>';
    return '<section class="card bold home-ins' + (soon ? ' soon' : '') + '" id="homeIns" aria-labelledby="homeInsH"><div class="card-head"><h2 id="homeInsH">This month</h2>' +
      '<button class="link sm" data-act="go" data-arg="insights">See all insights</button></div>' +
      '<p class="home-ins-line">' + line + '</p>' +
      (bars.length ? '<ul class="home-ins-cats">' + bars.map((b) => '<li' + (b.cls === 'tocome' ? ' class="tocome"' : '') + '><span class="hi-n">' + b.n + '</span><span class="hi-bar" aria-hidden="true"><i class="' + b.cls + '" style="width:' + Math.max(4, Math.round(b.v / max * 100)) + '%"></i></span>' +
        '<span class="hi-a">' + (b.approx ? '<span class="sr">about </span><span aria-hidden="true">~</span>' : '') + L.fmtRound(b.v) + '</span></li>').join('') + '</ul>' : '') +
      (soon ? '<div class="home-soon"><h3 class="home-soon-h">Coming up</h3>' + (rows.length ? soonListHtml(rows, t)
        : '<p class="muted">Bills that repeat in your spends show up here before they\'re due.</p>') + '</div>' : '') +
      '<p class="home-ins-links"><button class="link sm" data-act="go" data-arg="recap">How ' + prevName + ' went</button>' + add + '</p></section>';
  }
  /* One line of Home's list: an icon or a count, what it is, and a word on it. */
  function homeRow(act, arg, ic, title, sub, cls) {
    return '<button class="hl-row' + (cls ? ' ' + cls : '') + '" data-act="' + act + '" data-arg="' + esc(String(arg)) + '"><span class="hl-ic" aria-hidden="' + (typeof ic !== 'number') + '">' + (typeof ic === 'number' ? ic : icon(ic)) + '</span>' +
      '<span class="hl-t"><span class="row-t">' + esc(title) + '</span><span class="k">' + esc(sub) + '</span></span>' + icon('arrow') + '</button>';
  }
  /* Who owes who, as the two of you: the one who owes, how much, and settling it. */
  function balanceCard() {
    const b = balance(), was = S.balWas;
    S.balWas = b.state === 'square' ? 'square' : 'owes';
    if (b.state === 'square') return '<section class="card owe square' + (was === 'owes' ? ' just' : '') + '"><span class="duo" aria-hidden="true">' + av('a') + av('b') + '</span><p class="owe-t"><strong>All square</strong><span class="k">Nobody owes anybody</span></p></section>';
    const near = tripNear(), inc = near && S.entries.some((e) => e.trip === near.id && L.isSpend(e));
    return '<section class="card bal owe">' + av(b.from) + '<p class="owe-t"><span class="k">' + (b.from === S.me ? 'You owe ' + esc(nm(b.to)) : esc(nm(b.from)) + ' owes you') + '</span><strong class="v">' + L.fmt(b.amount) + '</strong>' + (inc ? '<span class="k bal-inc">Includes ' + esc(near.name) + '</span>' : '') + '</p>' +
      (S.readOnly ? '' : '<button class="btn btn-secondary btn-small" data-act="settle">Settle up</button>') + '</section>';
  }
  /* The month, a column for each day: who paid, in our own colours, then the bills still to come, hatched. A day far
     above the rest is cut short, with a gap to say so. Press or slide along it to read a day. */
  function monthStrip(p, t, all, C) {
    const D = {}, n = L.daysBetweenInclusive(p.start, p.end), F = {};
    all.forEach((e) => { if (C.budget && !L.inBudget(e, C.budgetSkip)) return; const d = D[e.date] = D[e.date] || { a: 0, b: 0 }, pd = e.paid || {}; const a = e.payer === 'b' ? 0 : e.payer === 'a' ? e.amount : (pd.a || 0); d.a += a; d.b += e.amount - a; });
    comingUpRows().forEach((r) => { if (!r.rent && r.when > t && r.when <= p.end) F[r.when] = (F[r.when] || 0) + r.amount; });
    const tot = Object.keys(D).map((k) => D[k].a + D[k].b).concat(Object.keys(F).map((k) => F[k])).sort((x, y) => y - x);
    const cap = tot.length > 3 && tot[0] > tot[2] * 1.6 ? tot[2] * 1.35 : tot[0] || 1, shown = S.stripShown || {}, now = {};
    let sa = 0, sb = 0, cols = '';
    for (let i = 0; i < n; i++) {
      const d = L.addDays(p.start, i), x = D[d] || { a: 0, b: 0 }, v = x.a + x.b, f = F[d] || 0, h = Math.min(1, (v || f) / cap), px = v || f ? Math.max(5, Math.round(h * 100)) : 0;
      sa += x.a; sb += x.b; now[d] = v ? px : 0;
      const was = shown[d] || 0;
      cols += '<i class="sc' + (d === t ? ' now' : d > t ? ' fut' : '') + (f && !v ? ' bill' : '') + (v > cap || (!v && f > cap) ? ' over' : '') + '" data-d="' + d + '">' +
        (px ? '<b class="' + (v && was !== px ? 'mv' : '') + '" style="height:' + px + '%;--f:' + (was / px).toFixed(3) + ';--n:' + (S.stripShown ? 0 : i) + '">' + (v ? (x.a ? '<u class="pa" style="flex:' + x.a + '"></u>' : '') + (x.b ? '<u class="pb" style="flex:' + x.b + '"></u>' : '') : '') + '</b>' : '<s></s>') + '</i>';
    }
    S.stripNow = now;
    return '<div class="strip" data-strip role="img" aria-label="' + esc('Each day of ' + L.periodLabel(p, t) + '. ' + nm('a') + ' paid ' + L.fmt(sa) + ', ' + nm('b') + ' paid ' + L.fmt(sb)) + '" style="--pa:' + colOf('a').main + ';--pb:' + colOf('b').main + '">' + cols + '</div>' +
      '<div class="strip-say" id="stripSay" style="--pa:' + colOf('a').main + ';--pb:' + colOf('b').main + '"><span class="pd pa"></span>' + esc(nm('a')) + ' paid ' + L.fmtRound(sa) + '<span class="pd pb"></span>' + esc(nm('b')) + ' paid ' + L.fmtRound(sb) + '</div>';
  }
  function stripRead(x) {
    const cs = Array.from(root.querySelectorAll('.strip .sc')), say = document.getElementById('stripSay');
    if (!cs.length || !say) return;
    const c = cs.filter((k) => k.getBoundingClientRect().right >= x)[0] || cs[cs.length - 1], d = c.getAttribute('data-d');
    if (c.classList.contains('on')) return;
    cs.forEach((k) => k.classList.toggle('on', k === c)); c.parentNode.classList.add('reading');
    const list = spendsIn(curPeriod()).filter((e) => e.date === d).sort((a, b) => b.amount - a.amount), bill = comingUpRows().filter((r) => !r.rent && r.when === d && d > today())[0];
    say.innerHTML = '<button class="strip-day" data-act="pickday" data-arg="' + d + '"><strong>' + esc(L.fmtDay(d)) + '</strong> ' + (list.length ? L.fmt(sumAmt(list)) + ' · ' + esc(list[0].title) + (list.length > 1 ? ' and ' + (list.length - 1) + ' more' : '') : bill ? esc(bill.name) + ', about ' + L.fmtRound(bill.amount) : d > today() ? 'Still to come' : 'Nothing spent') + icon('arrow') + '</button>';
  }
  let stripOn = false;
  document.addEventListener('pointerdown', (ev) => { stripOn = !!(ev.target.closest && ev.target.closest('[data-strip]')); if (stripOn) stripRead(ev.clientX); });
  document.addEventListener('pointermove', (ev) => { if (stripOn) stripRead(ev.clientX); });
  ['pointerup', 'pointercancel'].forEach((k) => document.addEventListener(k, () => { stripOn = false; }));
  function weekCard() {
    const t = today(), days = [];
    for (let i = 6; i >= 0; i--) days.push(L.addDays(t, -i));
    const tot = {};
    S.entries.forEach((e) => { if (isDaily(e)) tot[e.date] = (tot[e.date] || 0) + e.amount; });
    const max = Math.max(1, ...days.map((d) => tot[d] || 0));
    const bars = days.map((d) => {
      const v = tot[d] || 0, h = v ? 10 + Math.round(86 * v / max) : 8;
      return '<button class="bar' + (d === t ? ' today' : '') + '" data-act="pickday" data-arg="' + d + '" aria-label="' + esc(L.fmtDayLong(d)) + ', ' + (v ? L.fmt(v) : 'nothing shared') + '">' +
        '<span class="bar-v">' + (v ? L.fmtShort(v) : '') + '</span><span class="bar-f' + (v ? '' : ' zero') + '" style="height:' + h + 'px"></span>' +
        '<span class="bar-d">' + L.DAYS[L.parseYmd(d).getDay()] + '</span></button>';
    }).join('');
    const total = days.reduce((s, d) => s + (tot[d] || 0), 0);
    return '<section class="card"><div class="card-head"><h2>Last 7 days</h2><span class="amt">' + L.fmt(total) + '</span></div><div class="bars">' + bars + '</div></section>';
  }
  function goalTile() {
    const g = cfg().goal;
    if (!g.name) return '<button class="card tile tile-empty" data-act="go" data-arg="custom"><span class="k">Our goal</span><span class="tile-t">Set a shared goal</span></button>';
    const pct = g.target ? Math.min(100, Math.round(g.saved / g.target * 100)) : 0;
    return '<section class="card tile"><p class="k">Our goal</p><p class="tile-t">' + esc(g.name) + '</p><p class="tile-s">' + L.fmtRound(g.saved) + (g.target ? ' of ' + L.fmtRound(g.target) : ' saved') + '</p>' +
      (g.target ? '<div class="meter sm" role="img" aria-label="' + pct + ' percent saved"><span style="width:' + pct + '%;background:var(--fern)"></span></div>' : '') + '</section>';
  }
  function spotTile() {
    const sp = cfg().spot, txt = String(sp.text || '').trim();
    if (!txt) return '<button class="card tile tile-empty spot" data-act="go" data-arg="custom"><span class="k">Your spot</span><span class="tile-t">Add a note or a countdown</span></button>';
    if (sp.type === 'countdown' && /^\d{4}-\d{2}-\d{2}$/.test(sp.date || '')) {
      const n = L.daysBetweenInclusive(today(), sp.date) - 1;
      if (n > 0) return '<section class="card tile spot"><p class="k">Your spot</p><p class="tile-big">' + n + '</p><p class="tile-s">' + (n === 1 ? 'day until ' : 'days until ') + esc(txt) + '</p></section>';
      return '<section class="card tile spot"><p class="k">Your spot</p><p class="tile-t">' + (n === 0 ? 'Today: ' : '') + esc(txt) + '</p>' + (n < 0 ? '<p class="tile-s">Pick a new date in Customise</p>' : '') + '</section>';
    }
    return '<section class="card tile spot"><p class="k">Your spot</p><p class="tile-t note">' + esc(txt) + '</p></section>';
  }

  /* ---------- calendar ---------- */
  function initCal(d) {
    const s = d || today(), dd = L.parseYmd(s);
    S.cal = { y: dd.getFullYear(), m: dd.getMonth(), sel: s };
  }
  function viewCal() {
    if (!S.cal) initCal();
    const c = S.cal, t = today(), ym = ymKey(c.y, c.m), H = holder();
    const info = {}, tripAmt = {};
    S.entries.forEach((e) => {
      if (e.date.slice(0, 7) !== ym || e.kind === 'settlement' || e.kind === 'rent') return;
      const d = info[e.date] || (info[e.date] = { total: 0, man: false, imp: false, chk: false });
      if (e.status === 'check') d.chk = true;
      if (L.isSpend(e)) { d.total += e.amount; if (e.source === 'import') d.imp = true; else d.man = true; if (tripOf(e)) tripAmt[e.trip] = (tripAmt[e.trip] || 0) + e.amount; }
    });
    const monthTotal = Object.keys(info).reduce((s, k) => s + info[k].total, 0);
    const mFirst = ym + '-01', mLast = ym + '-' + L.pad(L.daysInMonth(c.y, c.m));
    const mTrips = cfg().trips.filter((x) => x.start <= mLast && x.end >= mFirst || tripAmt[x.id]);
    const tripTot = Object.keys(tripAmt).reduce((s, k) => s + tripAmt[k], 0);
    /* The key lists only what this month has (as the design has it), with added by you two always there. */
    const anyImp = Object.keys(info).some((k) => info[k].imp), anyChk = Object.keys(info).some((k) => info[k].chk);
    /* Sale days sit on the calendar too: a dot, and a warm day when we're keen on it. */
    const sby = {};
    saleDays(ym + '-01', ym + '-' + L.pad(L.daysInMonth(c.y, c.m))).forEach((o) => { (sby[o.date] = sby[o.date] || []).push(o); });
    const anySale = Object.keys(sby).length > 0;
    /* And nights out one of us is going to. */
    const xm = xmasOn();
    const gby = pilot('out') ? goingDays(ym + '-01', ym + '-' + L.pad(L.daysInMonth(c.y, c.m))) : {}, anyOut = Object.keys(gby).length > 0;
    const cells = L.monthGrid(c.y, c.m).map((d) => {
      if (!d) return '<span class="cal-day pad" aria-hidden="true"></span>';
      const i = info[d] || {}, sl = sby[d] || [], keen = sl.some((o) => o.keen), go = gby[d] || [];
      const xday = xm && d.slice(5) === '12-25', tr = tripOn(d);
      const cls = ['cal-day', xday ? 'xday' : '', tr ? 'trip' : '', tr && tr.start === d ? 'trip-s' : '', tr && tr.end === d ? 'trip-e' : '', i.total ? 'has' : '', sl.length ? 'sale' : '', keen && d >= t ? 'keen' : '', d === t ? 'today' : '', d === c.sel ? 'sel' : '', d > t ? 'future' : ''].filter(Boolean).join(' ');
      const label = L.fmtDayLong(d) + (i.total ? ', ' + L.fmt(i.total) + ' shared' : '') + (i.chk ? ', some to check' : '') + sl.map((o) => ', ' + o.sale.store + ' sale' + (o.keen ? ', keen' : '')).join('') +
        go.map((o) => ', going to ' + o.title).join('') + (xday ? ', Christmas Day' : '') + (tr ? ', in ' + tr.name : '');
      return '<button class="' + cls + '" data-act="selday" data-arg="' + d + '" aria-label="' + esc(label) + '" aria-pressed="' + (d === c.sel) + '">' +
        (xday ? '<span class="xstar" aria-hidden="true">' + icon('star') + '</span>' : '') +
        '<span class="n">' + L.parseYmd(d).getDate() + '</span><span class="v">' + (i.total ? L.fmtShort(i.total) : '') + '</span>' +
        '<span class="dots">' + (i.man ? '<i class="dot man"></i>' : '') + (i.imp ? '<i class="dot imp"></i>' : '') + (i.chk ? '<i class="dot chk"></i>' : '') + (sl.length ? '<i class="dot ' + (keen ? 'keen' : 'sale') + '"></i>' : '') + (go.length ? '<i class="dot out"></i>' : '') + '</span></button>';
    }).join('');
    const isThisMonth = ym === t.slice(0, 7);
    const pill = tripNear();
    return '<header class="top"><div>' + (pill ? '<button class="trip-pill" data-act="tripopen" data-arg="' + esc(pill.id) + '" aria-label="' + esc(tripShort(pill)) + ', open the trip">' + icon('case') + '<span>' + esc(tripShort(pill)) + '</span></button>'
      : '') + '<h1 class="title">Calendar</h1></div><div class="top-acts">' +
      (pilot('insights') ? '<button class="link" data-act="go" data-arg="recap">Insights</button>' : '') +
      '<button class="icon-btn" data-act="go" data-arg="search" aria-label="Search spends">' + icon('search') + '</button>' +
      '<button class="icon-btn" data-act="go" data-arg="trips" aria-label="Trips">' + icon('case') + '</button></div></header>' +
      '<section class="card cal bold"><div class="cal-head"><button class="icon-btn" data-act="calmove" data-arg="-1" aria-label="Previous month">' + icon('left') + '</button>' +
      '<h2>' + (xm ? '<span class="cal-star" aria-hidden="true">' + icon('star') + '</span>' : '') + L.MONTHS_FULL[c.m] + ' ' + c.y + '</h2><button class="icon-btn" data-act="calmove" data-arg="1" aria-label="Next month">' + icon('right') + '</button></div>' +
      '<div class="cal-dow" aria-hidden="true"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div>' +
      '<div class="cal-grid">' + cells + '</div>' +
      '<div class="legend"><span><i class="dot man"></i>Added by you two</span>' + (anyImp ? '<span><i class="dot imp"></i>From ' + esc(poss(nm(H))) + ' card</span>' : '') + (anyChk ? '<span><i class="dot chk"></i>To check</span>' : '') +
        (anySale ? '<span><i class="dot keen"></i>Sale day we\'re keen on</span><span><i class="dot sale"></i>Sale day</span>' : '') +
        (anyOut ? '<span><i class="dot out"></i>Going out</span>' : '') + mTrips.map((x) => '<span><i class="band" aria-hidden="true"></i>' + esc(x.name) + ', ' + esc(tripRange(x)) + '</span>').join('') + (xm && c.m === 11 ? '<span class="lg-xday">' + icon('star') + 'Christmas Day</span>' : '') + '</div>' +
      (tripTot ? '<div class="cal-foot split"><span>Day to day in ' + L.MONTHS_FULL[c.m] + '</span><span class="amt">' + L.fmt(monthTotal - tripTot) + '</span></div>' +
        Object.keys(tripAmt).map((k) => tripById(k) ? '<button class="cal-foot trip-foot" data-act="tripopen" data-arg="' + esc(k) + '"><span>' + icon('case') + esc(tripById(k).name) + '</span><span class="amt">' + L.fmt(tripAmt[k]) + '</span></button>' : '').join('')
        : '<div class="cal-foot"><span>Shared spend in ' + L.MONTHS_FULL[c.m] + '</span><span class="amt">' + L.fmt(monthTotal) + '</span></div>') +
      (isThisMonth ? '' : '<p style="margin-top:6px"><button class="link sm" data-act="caltoday">Back to this month</button></p>') + '</section>' +
      (c.sel && c.sel.slice(0, 7) === ym ? dayCard(c.sel) : '') + saleMonthCard(c);
  }
  function dayCard(d) {
    const order = { shared: 0, check: 1, dupe: 2, personal: 3 };
    const list = S.entries.filter((e) => e.date === d).sort((x, y) => (order[x.status] || 0) - (order[y.status] || 0) || (x.createdAt || 0) - (y.createdAt || 0));
    const shared = sumAmt(list.filter(L.isSpend)), sales = saleDays(d, d), t = today(), go = pilot('out') ? goingDays(d, d)[d] || [] : [];
    const tr = tripOn(d);
    return '<section class="card" id="dayCard"><div class="card-head"><h2>' + esc(L.fmtDayLong(d)) + '</h2><span class="amt">' + (shared ? L.fmt(shared) : '') + '</span></div>' +
      (tr ? '<p class="day-trip"><button class="link sm" data-act="tripopen" data-arg="' + esc(tr.id) + '">' + icon('case') + 'In ' + esc(tr.name) + ' · Day ' + L.daysBetweenInclusive(tr.start, d) + '</button></p>' : '') +
      (sales.length ? '<ul class="sale-list day-sales">' + sales.map((o) => saleRow(o, t)).join('') + '</ul>' : '') +
      (go.length ? '<ul class="out-day">' + go.map((o) => {
        const x = outItems().filter((i) => i.key === o.key)[0], dot = (h) => hm(h).replace(':', '.');
        const sub = x ? [x.start ? dot(x.start) + (x.end ? ' to ' + dot(x.end) : '') : '', x.where].filter(Boolean).join(' · ') : '';
        return '<li><button class="link" data-act="go" data-arg="out">' + icon('heart') + '<span>' + (o.who.length === 2 ? 'You\'re both going to ' : (o.who[0] === S.me ? 'You\'re going to ' : esc(nm(o.who[0])) + '\'s going to ')) + esc(o.title) + '</span></button>' +
          (sub ? '<p class="out-day-sub">' + esc(sub) + '</p>' : '') + '</li>';
      }).join('') + '</ul>' : '') +
      (L.parseYmd(d).getDay() === 3 && d >= t ? '<p class="hint">New Coles and Woolies specials start today.</p>' : '') +
      (list.length ? '<ul class="list">' + list.map((e) => entryRow(e, 'day')).join('') + '</ul>' : '<p class="muted" style="margin-bottom:14px">' + (sales.length || go.length ? 'No spends on this day yet.' : 'Nothing on this day yet.') + '</p>') +
      (S.readOnly ? '' : '<button class="btn btn-secondary btn-block" style="margin-top:12px" data-act="addon" data-arg="' + d + '">' + icon('plus') + 'Add a spend on this day</button>' +
        '<p class="dlg-extra"><button class="link sm" data-act="saleadd" data-arg="' + d + '">Add a sale day on this day</button></p>') + '</section>';
  }
  /* A spend's lines with their notes: typed lines, or a day tab's items with who paid when you both did. */
  function entryLines(e) {
    const was = (discOk(e.disc, e.amount, e.items) || {}).was;
    if (e.notes && e.items && e.notes.length === e.items.length) return (was || e.items).map((a, i) => ({ amount: a, note: e.notes[i] }));
    if (e.parts && e.parts.length > 1 && e.parts.some((x) => x.label)) return e.parts.map((x) => ({ amount: x.amount, note: (x.label || '') + (e.payer === 'mixed' ? ' · ' + nm(x.payer) : '') }));
    return null;
  }
  function entryRow(e, ctx) {
    const H = holder(), id = esc(e.id), inUpload = ctx === 'upload';
    if (e.kind === 'settlement') {
      const from = e.payer === 'a' || e.payer === 'b' ? e.payer : (e.paid && e.paid.a ? 'a' : 'b');
      return '<li class="entry"><div class="e-row"><span class="av settle" aria-hidden="true">' + icon('check') + '</span><div class="e-main"><p class="e-title">' + esc(nm(from)) + ' paid ' + esc(nm(other(from))) + '</p><p class="e-meta">Settling up</p></div>' +
        '<div class="e-right"><p class="e-amt">' + L.fmt(e.amount) + '</p>' + (S.readOnly ? '' : '<button class="link sm" data-act="delentry" data-arg="' + id + '">Remove</button>') + '</div></div></li>';
    }
    if (e.kind === 'rent') {
      const from = payerOf(e) === 'a' ? 'a' : 'b';
      return '<li class="entry"><div class="e-row"><span class="av rent" aria-hidden="true">' + icon('home') + '</span><div class="e-main"><p class="e-title">' + esc(e.title || 'Rent') + '</p>' +
        '<p class="e-meta">' + esc(nm(from)) + ' to ' + esc(nm(other(from))) + ' · ' + (e.source === 'splitwise' ? 'From Splitwise' : 'Weekly rent') + '</p></div>' +
        '<div class="e-right"><p class="e-amt">' + L.fmt(e.amount) + '</p>' + (S.readOnly ? '' : '<button class="link sm" data-act="delentry" data-arg="' + id + '">Remove</button>') + '</div></div></li>';
    }
    const src = e.source === 'import' ? 'From ' + poss(nm(e.payer === 'a' || e.payer === 'b' ? e.payer : H)) + ' card' : e.source === 'splitwise' ? 'From Splitwise' : e.source === 'tab' ? 'Day tab' : 'Added by ' + (e.by === 'a' || e.by === 'b' ? nm(e.by) : 'one of you');
    let sub = '';
    const lines = entryLines(e), dc = discOk(e.disc, e.amount, e.items);
    if (lines) sub = '<ul class="e-lines">' + lines.map((l) => '<li><span class="ln-n' + (l.note ? '' : ' muted') + '">' + esc(l.note || 'No note') + '</span><span class="ln-a">' + L.fmt(l.amount) + '</span></li>').join('') +
      (dc && dc.was ? '<li class="ln-off"><span class="ln-n">' + esc(dc.name) + '</span><span class="ln-a">\u2212' + L.fmt(dc.c) + '</span></li>' : '') + '</ul>';
    else if (e.parts && e.parts.length) sub = '<p class="e-sub">' + esc(e.parts.map((x) => (x.label ? x.label + ' ' : '') + L.fmt(x.amount)).join(', ')) + '</p>';
    else if (e.items && e.items.length > 1) sub = '<p class="e-sub">' + e.items.map(L.fmt).join(' + ') + '</p>';
    if (dc && !(lines && dc.was)) sub += '<p class="e-sub gift-tag">' + icon('tag') + esc(dc.name) + ' \u2212' + L.fmt(dc.c) + ', from ' + L.fmt(e.amount + dc.c) + '</p>';
    const gc = giftOk(e.gift);
    if (gc) sub += '<p class="e-sub gift-tag">' + icon('star') + 'Bill ' + L.fmt(gc.bill) + ' · ' + L.fmt(gc.saved) + ' saved with a gift card</p>';
    if (e.source === 'import' && e.raw) sub += '<p class="e-sub">' + esc(e.raw) + '</p>';
    if (e.orig && e.orig.currency) sub += '<p class="e-sub">' + esc(fmtForeign(e.orig)) + '</p>';
    let tag = '', actions = '';
    if (e.status === 'check') {
      tag = inUpload ? '' : '<span class="tag chk">To check</span>';
      if (!S.readOnly) actions = '<div class="e-actions"><button class="btn btn-small btn-secondary" data-act="mark" data-arg="' + id + '|shared">Shared</button><button class="btn btn-small btn-ghost" data-act="mark" data-arg="' + id + '|personal">Just ' + esc(poss(nm(H))) + '</button></div>';
    } else if (e.status === 'personal') {
      tag = '<span class="tag">Just ' + esc(poss(nm(H))) + '</span>';
      if (!S.readOnly) actions = '<div class="e-actions"><button class="btn btn-small btn-ghost" data-act="mark" data-arg="' + id + '|shared">Make it shared</button></div>';
    } else if (e.status === 'dupe') {
      const twin = e.dupOf && S.byId[String(e.dupOf).split(':')[0]];
      tag = '<span class="tag">' + (twin && twin.e ? 'Same as ' + esc(twin.e.title || 'a spend you added') : 'Already added by hand') + '</span>';
      if (!S.readOnly) actions = '<div class="e-actions"><button class="btn btn-small btn-ghost" data-act="mark" data-arg="' + id + '|shared">Count it too</button></div>';
    } else if (e.offBudget && cfg().budget && !tripOf(e)) tag = '<span class="tag">Not in budget</span>';
    const tr = tripOf(e), inTripPage = ctx === 'trip' || ctx === 'trip-before';
    if (tr && !inTripPage) tag += '<button class="tag trip" data-act="tripopen" data-arg="' + esc(tr.id) + '" aria-label="Open the ' + esc(tr.name) + ' trip">' + icon('case') + esc(tr.name) + '</button>';
    else if (!tr && e.kind === 'expense' && e.source === 'import' && !e.tripNo && e.status === 'check' && !S.readOnly) {
      const on = tripOn(e.date);
      if (on && actions) actions = actions.replace('<div class="e-actions">', '<div class="e-actions"><button class="btn btn-small btn-trip" data-act="tripline" data-arg="' + id + '|' + esc(on.id) + '">' + icon('case') + esc(on.name) + '</button>');
    }
    const dim = e.status === 'personal' || e.status === 'dupe';
    const inSearch = ctx === 'search';
    return '<li class="entry' + (dim ? ' dim' : '') + '"><div class="e-row">' + av(payerOf(e)) + '<div class="e-main"><p class="e-title">' + (inSearch ? searchMark(e.title || 'Spend') : esc(e.title || 'Spend')) + '</p>' +
      '<p class="e-meta">' + (inSearch ? '<button class="e-day" data-act="pickday" data-arg="' + esc(e.date) + '" aria-label="' + esc(L.fmtDayLong(e.date)) + ', show the day">' + esc(L.fmtDay(e.date)) + '</button> · ' : '') + esc(inUpload ? (e.category || 'Other') : (e.category || 'Other') + ' · ' + src) + '</p>' + sub + tag + '</div>' +
      '<div class="e-right"><p class="e-amt">' + L.fmt(e.amount) + '</p>' + (S.readOnly ? '' : '<button class="link sm" data-act="edit" data-arg="' + id + '">Edit</button>') + '</div></div>' + actions + '</li>';
  }

  /* ---------- search ---------- */
  /* Every spend, found by whatever you remember of it: its name, a line or note, the category, the bank's words, who
     paid, the month, or the amount. Words narrow it down (all of them must match); chips narrow it further. */
  const SEARCH_PAGE = 60;
  const sq = () => S.search || (S.search = { q: '', who: '', when: '', cat: '', more: 0 });
  const sNorm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '');
  function searchHay(e) {
    const H = holder(), lines = entryLines(e) || [], d = L.parseYmd(e.date), payer = payerOf(e);
    const bits = [e.title, e.category, e.raw, e.orig && e.orig.currency, L.MONTHS_FULL[d.getMonth()] + ' ' + d.getFullYear(),
      payer === 'a' || payer === 'b' ? nm(payer) : payer === 'mixed' ? nm('a') + ' ' + nm('b') : '',
      e.kind === 'rent' ? 'rent' : e.kind === 'settlement' ? 'settle paid back' : '',
      e.status === 'check' ? 'to check' : e.status === 'personal' ? 'just ' + nm(H) + ' personal' : e.status === 'dupe' ? 'duplicate' : '',
      e.source === 'import' ? 'card bank' : e.source === 'splitwise' ? 'splitwise' : e.source === 'tab' ? 'day tab' : '', tripOf(e) ? tripOf(e).name + ' trip' : ''];
    lines.forEach((l) => bits.push(l.note));
    (e.parts || []).forEach((x) => bits.push(x.label));
    return sNorm(bits.filter(Boolean).join(' '));
  }
  /* "42" finds $42.00 to $42.99, "42.5" finds $42.50 to $42.59, on the spend or any of its lines. */
  function searchAmt(e, w) {
    const v = w.replace(/^\$/, '').replace(/,/g, '');
    if (!/^\d+(\.\d{0,2})?$/.test(v)) return false;
    const amts = [e.amount].concat((entryLines(e) || []).map((l) => l.amount));
    return amts.some((c) => (Math.abs(c) / 100).toFixed(2).indexOf(v) === 0);
  }
  function searchCats() {
    const n = {};
    S.entries.forEach((e) => { if (e.kind === 'expense' && e.category) n[e.category] = (n[e.category] || 0) + 1; });
    return Object.keys(n).sort((x, y) => n[y] - n[x] || (x < y ? -1 : 1)).slice(0, 5);
  }
  function searchHits() {
    const Q = sq(), words = sNorm(Q.q).split(/\s+/).filter(Boolean), t = today();
    if (!words.length && !Q.who && !Q.when && !Q.cat) return null;
    return S.entries.filter((e) => {
      if (Q.who && payerOf(e) !== Q.who && !(payerOf(e) === 'mixed')) return false;
      if (Q.when === 'month' && e.date.slice(0, 7) !== t.slice(0, 7)) return false;
      if (Q.when === 'year' && e.date.slice(0, 4) !== t.slice(0, 4)) return false;
      if (Q.cat && e.category !== Q.cat) return false;
      if (!words.length) return true;
      const hay = searchHay(e);
      return words.every((w) => hay.indexOf(w) >= 0 || searchAmt(e, w));
    }).sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : (y.createdAt || 0) - (x.createdAt || 0)));
  }
  /* The words you typed, marked in a spend's name. */
  function searchMark(s) {
    const words = sNorm(sq().q).split(/\s+/).filter((w) => w.length > 1 && !/^\$?[\d.,]+$/.test(w));
    const src = String(s), low = sNorm(src);
    if (!words.length || low.length !== src.length) return esc(src);
    const hit = new Array(src.length).fill(false);
    words.forEach((w) => { for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + 1)) for (let k = i; k < i + w.length; k++) hit[k] = true; });
    let out = '', on = false;
    for (let i = 0; i < src.length; i++) {
      if (hit[i] !== on) { out += on ? '</mark>' : '<mark>'; on = hit[i]; }
      out += esc(src[i]);
    }
    return out + (on ? '</mark>' : '');
  }
  function searchResults() {
    const Q = sq(), hits = searchHits();
    if (!hits) {
      const recent = S.entries.filter((e) => e.kind === 'expense').sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : (y.createdAt || 0) - (x.createdAt || 0))).slice(0, 8);
      const n = S.entries.filter((e) => e.kind === 'expense').length;
      return '<p class="search-sum">Type anything you remember, or tap a chip. ' + n + (n === 1 ? ' spend' : ' spends') + ' to search.</p>' +
        (recent.length ? '<section class="card"><div class="card-head"><h2>Latest</h2></div><ul class="list">' + recent.map((e) => entryRow(e, 'search')).join('') + '</ul></section>' : '');
    }
    if (!hits.length) return '<section class="card empty search-none"><h2>Nothing matches</h2><p>' + (Q.q.trim() ? 'No spends have "' + esc(Q.q.trim()) + '"' + (Q.who || Q.when || Q.cat ? ' with those chips on.' : '. Try fewer words, or part of a word.') : 'No spends with those chips on.') + '</p>' +
      (Q.who || Q.when || Q.cat ? '<button class="btn btn-secondary btn-block" data-act="searchreset">Clear the chips</button>' : '') + '</section>';
    const shared = hits.filter(L.isSpend), total = shared.reduce((s, e) => s + e.amount, 0), show = hits.slice(0, SEARCH_PAGE + Q.more);
    let out = '<p class="search-sum"><strong>' + hits.length + (hits.length === 1 ? ' spend' : ' spends') + '</strong>' + (shared.length ? ' · ' + L.fmt(total) + ' shared' : '') + '</p>';
    const by = [];
    show.forEach((e) => { const k = e.date.slice(0, 7), g = by[by.length - 1]; if (g && g.k === k) g.list.push(e); else by.push({ k, list: [e] }); });
    by.forEach((g) => {
      const d = L.parseYmd(g.k + '-01'), mt = hits.filter((e) => e.date.slice(0, 7) === g.k && L.isSpend(e)).reduce((s, e) => s + e.amount, 0);
      out += '<section class="card"><div class="card-head"><h2>' + L.MONTHS_FULL[d.getMonth()] + ' ' + d.getFullYear() + '</h2><span class="amt">' + (mt ? L.fmt(mt) : '') + '</span></div><ul class="list">' + g.list.map((e) => entryRow(e, 'search')).join('') + '</ul></section>';
    });
    if (hits.length > show.length) out += '<button class="btn btn-secondary btn-block" data-act="searchmore">Show ' + Math.min(SEARCH_PAGE, hits.length - show.length) + ' more</button>';
    return out;
  }
  function viewSearch() {
    const Q = sq(), cats = searchCats();
    const chip = (key, val, label) => '<button class="chip sm" data-act="searchchip" data-arg="' + key + ':' + esc(val) + '" aria-pressed="' + (Q[key] === val) + '">' + esc(label) + '</button>';
    return '<header class="top"><div><button class="back-link" data-act="go" data-arg="cal">' + icon('left') + 'Calendar</button><h1 class="title">Search</h1></div></header>' +
      '<section class="card search-card"><label class="search-box"><span class="sr">Search spends</span>' + icon('search') +
      '<input class="input" type="search" id="searchQ" data-input="searchq" value="' + esc(Q.q) + '" placeholder="Coffee, Woolworths, 42.50" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">' +
      '<button type="button" class="search-x" data-act="searchclear" aria-label="Clear the search"' + (Q.q ? '' : ' hidden') + '>' + icon('close') + '</button></label>' +
      '<div class="search-chips" role="group" aria-label="Narrow it down">' + chip('when', 'month', 'This month') + chip('when', 'year', 'This year') + chip('who', 'a', nm('a') + ' paid') + chip('who', 'b', nm('b') + ' paid') +
      cats.map((c) => chip('cat', c, c)).join('') + '</div></section>' +
      '<div id="searchRes" aria-live="polite">' + searchResults() + '</div>';
  }
  /* Typing redraws only the results, so the box keeps its focus and the keyboard stays up. */
  function searchPatch() {
    const r = document.getElementById('searchRes'), x = document.querySelector('.search-x');
    if (r) r.innerHTML = searchResults();
    if (x) x.hidden = !sq().q;
  }

  /* ---------- trips ---------- */
  /* A trip is a stretch of days whose spends are kept apart from day to day: a name, the first and last day, a
     budget for the trip if you like, and a look the app wears on its days. Spends get there from the + (which
     starts on the trip during its days), from Edit, from a day tab or receipt on one of its days, or from the
     card statement when you say so. Anything dated before the first day counts as booked. */
  const TRIP_LOOKS = [['', 'None'], ['coast', 'Coast and vines'], ['beach', 'Beach'], ['city', 'City'], ['snow', 'Snow']];
  const lookName = (k) => (TRIP_LOOKS.filter((o) => o[0] === k)[0] || ['', 'None'])[1];
  function tripRange(x) {
    const a = L.parseYmd(x.start), b = L.parseYmd(x.end), y = today().slice(0, 4);
    const sameM = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
    const left = a.getDate() + (sameM ? '' : ' ' + L.MONTHS[a.getMonth()] + (a.getFullYear() !== b.getFullYear() ? ' ' + a.getFullYear() : ''));
    return (x.start === x.end ? '' : left + ' to ') + b.getDate() + ' ' + L.MONTHS[b.getMonth()] + (String(b.getFullYear()) !== y ? ' ' + b.getFullYear() : '');
  }
  /* Where today sits against a trip: before (and how many days to go), during (which day), or done. */
  function tripPhase(x, t) {
    t = t || today();
    const n = L.daysBetweenInclusive(x.start, x.end);
    if (t < x.start) return { k: 'before', n, to: L.daysBetweenInclusive(t, x.start) - 1 };
    if (t > x.end) return { k: 'done', n };
    return { k: 'during', n, day: L.daysBetweenInclusive(x.start, t), left: L.daysBetweenInclusive(t, x.end) };
  }
  function tripWhen(x) {
    const p = tripPhase(x);
    if (p.k === 'before') return p.to === 1 ? 'Starts tomorrow' : 'Starts in ' + p.to + ' days';
    if (p.k === 'done') return 'Done · ' + p.n + (p.n === 1 ? ' day' : ' days');
    return p.n === 1 ? 'On today' : 'Day ' + p.day + ' of ' + p.n;
  }
  /* The short form for the Calendar's pill and the + picker. */
  function tripShort(x) {
    const p = tripPhase(x);
    if (p.k === 'before') return x.name + (p.to === 1 ? ' tomorrow' : ' in ' + p.to + ' days');
    if (p.k === 'done') return x.name;
    return x.name + ' · Day ' + p.day;
  }
  /* The trip to point at around now: one on today, else the next to start within two weeks, else one that ended
     in the last two weeks. */
  function tripNear(t) {
    t = t || today();
    const T = cfg().trips;
    return T.filter((x) => x.start <= t && t <= x.end)[0] ||
      T.filter((x) => x.start > t && x.start <= L.addDays(t, 14))[0] ||
      T.filter((x) => x.end < t && x.end >= L.addDays(t, -14)).slice(-1)[0] || null;
  }
  function tripTotals(x) {
    const list = S.entries.filter((e) => e.trip === x.id && e.kind === 'expense'), shared = list.filter(L.isSpend), paid = { a: 0, b: 0 };
    shared.forEach((e) => { const pd = e.paid || {}; paid.a += pd.a || 0; paid.b += pd.b || 0; });
    const booked = sumAmt(shared.filter((e) => e.date < x.start)), there = sumAmt(shared.filter((e) => e.date >= x.start));
    return { list, shared, spent: booked + there, booked, there, paid, net: L.netBalances(shared) };
  }
  /* Card lines dated on a trip's days that aren't in it yet, and that nobody has said belong to day to day. */
  function tripLines(x) {
    return S.entries.filter((e) => e.kind === 'expense' && e.source === 'import' && !e.trip && !e.tripNo && (e.status === 'shared' || e.status === 'check') &&
      e.date >= x.start && e.date <= x.end);
  }
  /* Who owes who from one trip's spends on their own. */
  function tripOwes(T) {
    const n = T.net, me = S.me || 'a', v = n[me] || 0;
    if (Math.abs(v) < 1) return 'On this trip alone, you\'re square';
    return 'On this trip alone, ' + (v < 0 ? 'you owe ' + nm(other(me)) : nm(other(me)) + ' owes you') + ' ' + L.fmt(Math.abs(v));
  }
  /* Day to day or a trip: the + sheet, Edit, a receipt and a day tab all ask the same way. New spends see trips from
     two weeks either side; Edit reaches further back, for bookings made well before. */
  function tripPick(o) {
    const near = cfg().trips.filter((x) => x.id === o.trip || (o.edit
      ? L.addDays(x.start, -90) <= o.date && o.date <= L.addDays(x.end, 30)
      : L.addDays(x.start, -14) <= o.date && o.date <= L.addDays(x.end, 14)));
    if (!near.length) return '';
    const cur = tripById(o.trip), opts = [['none', 'Day to day']].concat(near.map((x) => [x.id, x.name]));
    const chips = opts.length > 3 || near.some((x) => x.name.length > 14);
    const b = (v) => '<button type="button"' + (chips ? ' class="chip"' : '') + ' data-act="' + o.act + '" data-arg="' + esc(v[0]) + '" aria-pressed="' + ((o.trip || 'none') === v[0]) + '">' +
      (v[0] === 'none' ? '' : icon('case')) + esc(v[1]) + '</button>';
    const pick = chips ? '<div class="chips trip-chips">' + opts.map(b).join('') + '</div>' : '<div class="seg trip-seg">' + opts.map(b).join('') + '</div>';
    let note = '';
    if (cur && o.auto) note = 'Picked for you: ' + tripShort(cur) + ', ' + tripRange(cur) + '. Tap Day to day to keep it out.';
    else if (o.edit) note = near.map((x) => x.name + ': ' + tripRange(x)).join('. ') + '.';
    return '<fieldset class="trip-pick"><legend class="sr">Day to day or a trip?</legend>' + pick + (note ? '<p class="hint trip-hint">' + esc(note) + '</p>' : '') + '</fieldset>';
  }
  const tripSwitch = (A) => tripPick({ date: A.date, trip: A.trip, auto: A.tripAuto, edit: !!A.id, act: 'addtrip' });
  const tripNote = () => '<p class="hint trip-note">' + icon('case') + '<span>' + (cfg().budget ? 'Trip spends stay out of the monthly budget and Insights. ' : pilot('insights') ? 'Trip spends stay out of Insights. ' : '') + 'They still count in who owes who.</span></p>';
  /* The trip a receipt or day tab should go to: what the + sheet has if it was picked by hand, else the trip on its day. */
  const autoTrip = (d) => (tripOn(d) || {}).id || null;

  /* Card lines from a trip's days: offered, never moved without a tap. */
  function tripLinesCard(x, where) {
    const lines = tripLines(x);
    if (!lines.length || S.readOnly) return '';
    const n = lines.length, open = S.tripReview === x.id, mon = L.MONTHS_FULL[L.parseYmd(x.start).getMonth()];
    const head = where === 'trip'
      ? (n === 1 ? '1 card line isn\'t in the trip yet' : n + ' card lines aren\'t in the trip yet')
      : (n === 1 ? '1 card line is from your ' : n + ' card lines are from your ') + x.name + ' days';
    const sub = where === 'trip' ? 'They\'re in day to day, so they count in ' + mon + '\'s budget.' : tripRange(x) + '. Move ' + (n === 1 ? 'it' : 'them') + ' to the trip so ' + (n === 1 ? 'it stays' : 'they stay') + ' out of ' + mon + '\'s budget?';
    return '<section class="card trip-lines" aria-labelledby="tl-' + esc(x.id) + '"><h2 id="tl-' + esc(x.id) + '">' + esc(head) + '</h2><p class="muted">' + esc(sub) + '</p>' +
      '<div class="trip-lines-acts"><button class="btn btn-trip" data-act="tripmoveall" data-arg="' + esc(x.id) + '">' + icon('case') + (n === 1 ? 'Move it' : 'Move all ' + n) + '</button>' +
      '<button class="btn btn-secondary" data-act="tripreview" data-arg="' + esc(x.id) + '" aria-expanded="' + open + '">' + (open ? 'Hide them' : 'One by one') + '</button></div>' +
      (open ? '<ul class="list trip-lines-list">' + lines.sort((a, b) => (a.date < b.date ? -1 : 1)).map((e) => '<li class="entry"><div class="e-row">' + av(payerOf(e)) +
        '<div class="e-main"><p class="e-title">' + esc(e.title || 'Spend') + '</p><p class="e-meta">' + esc(L.fmtDay(e.date)) + (e.status === 'check' ? ' · to check' : '') + '</p>' +
        (e.raw ? '<p class="e-sub">' + esc(e.raw) + '</p>' : '') + '</div><div class="e-right"><p class="e-amt">' + L.fmt(e.amount) + '</p></div></div>' +
        '<div class="e-actions"><button class="btn btn-small btn-trip" data-act="tripline" data-arg="' + esc(e.id) + '|' + esc(x.id) + '">' + icon('case') + esc(x.name) + '</button>' +
        '<button class="btn btn-small btn-ghost" data-act="tripnot" data-arg="' + esc(e.id) + '">Day to day</button></div></li>').join('') + '</ul>' : '') + '</section>';
  }
  function moveToTrip(ids, x) {
    const was = {}, byYm = {};
    ids.forEach((id) => {
      const r = S.byId[id];
      if (!r || !r.e) return;
      was[id] = { ym: r.ym, e: clone(r.e) };
      (byYm[r.ym] = byYm[r.ym] || {})[id] = Object.assign(clone(r.e), { trip: x.id, tripNo: null, status: r.e.status === 'check' ? 'shared' : r.e.status, updatedAt: Date.now() });
    });
    const n = Object.keys(was).length;
    if (!n) return;
    Promise.all(Object.keys(byYm).map((ym) => putEntries(ym, byYm[ym]))).then((oks) => {
      if (oks.some((ok) => !ok)) return;
      const first = was[Object.keys(was)[0]].e;
      toast(n === 1 ? 'Moved ' + (first.title || 'it') + ' to ' + x.name : 'Moved ' + n + ' card lines to ' + x.name, () => {
        const back = {};
        Object.keys(was).forEach((id) => { (back[was[id].ym] = back[was[id].ym] || {})[id] = was[id].e; });
        Promise.all(Object.keys(back).map((ym) => putEntries(ym, back[ym]))).then(() => toast('Put ' + (n === 1 ? 'it' : 'them') + ' back in day to day'));
      });
    });
  }

  function tripFormCard(F) {
    const C = cfg();
    const title = F.id ? 'Edit the trip' : F.fromGoal ? 'Make ' + C.goal.name + ' a trip' : 'New trip';
    return '<section class="card trip-form" aria-labelledby="tripFormH"><h2 id="tripFormH">' + esc(title) + '</h2>' +
      (F.fromGoal ? '<p class="hint">' + (C.goal.target ? 'Its ' + esc(L.fmtRound(C.goal.target)) + ' target becomes the trip budget. ' : '') + 'The goal goes once the trip is made.</p>' : '') +
      '<label class="field"><span>Name</span><input class="input" id="tripName" maxlength="30" autocomplete="off" placeholder="Weekend away" data-bind="tripForm.name" value="' + esc(F.name) + '"></label>' +
      '<div class="trip-dates"><label class="field"><span>First day</span><input class="input" type="date" id="tripStart" data-bind="tripForm.start" value="' + esc(F.start) + '"></label>' +
      '<label class="field"><span>Last day</span><input class="input" type="date" id="tripEnd" data-bind="tripForm.end" value="' + esc(F.end) + '"></label></div>' +
      '<label class="field"><span>Budget for the trip, if you want one</span><div class="money"><input class="input" id="tripBudget" inputmode="decimal" placeholder="1500" autocomplete="off" data-bind="tripForm.budget" data-enter="tripsave" value="' + esc(F.budget) + '"></div></label>' +
      '<p class="hint" style="margin:-8px 0 14px">Bookings made before the first day count towards it too.</p>' +
      '<fieldset><legend>The app\'s look on those days</legend><div class="chips trip-looks">' + TRIP_LOOKS.map((o) =>
        '<button type="button" class="chip look-chip look-' + (o[0] || 'none') + '" data-act="triplook" data-arg="' + (o[0] || 'none') + '" aria-pressed="' + ((F.look || '') === o[0]) + '"><i aria-hidden="true"></i>' + esc(o[1]) + '</button>').join('') + '</div>' +
      (C.tripLooks ? '' : '<p class="hint">Trip looks are off. Turn them on in Settings.</p>') + '</fieldset>' +
      (F.error ? '<p class="err-text" role="alert">' + esc(F.error) + '</p>' : '') +
      '<button class="btn btn-primary btn-block" data-act="tripsave">' + (F.id ? 'Save the trip' : 'Make the trip') + '</button>' +
      '<p class="after-card"><button class="link" data-act="tripcancel">Cancel</button></p></section>';
  }
  function goalTripForm() {
    const g = cfg().goal;
    return { id: null, fromGoal: true, name: g.name.slice(0, 30), start: '', end: '', budget: g.target ? centsToStr(g.target) : '', look: '', error: '' };
  }
  function viewTrips() {
    const C = cfg(), t = today();
    const F = S.tripForm && !S.tripForm.id ? S.tripForm : null;
    let out = '<header class="top"><div><button class="back-link" data-act="go" data-arg="cal">' + icon('left') + 'Calendar</button><h1 class="title">Trips</h1></div></header>';
    if (F) out += tripFormCard(F);
    else if (C.goal.name && !C.goalTripSkip && !S.readOnly) {
      out += '<section class="card trip-offer"><span class="trip-ic" aria-hidden="true">' + icon('case') + '</span><div class="trip-offer-t"><p><strong>Saving for ' + esc(C.goal.name) + '?</strong> Make it a trip' +
        (C.goal.target ? ', with its ' + esc(L.fmtRound(C.goal.target)) + ' target as the budget.' : '.') + '</p>' +
        '<p class="trip-offer-acts"><button class="btn btn-small btn-secondary" data-act="tripgoal">Make it a trip</button><button class="link sm" data-act="tripgoalno">Not now</button></p></div></section>';
    }
    const st = (x) => (x.end < t ? 2 : x.start > t ? 1 : 0);
    const list = C.trips.slice().sort((x, y) => st(x) - st(y) || (st(x) === 2 ? (x.start < y.start ? 1 : -1) : (x.start < y.start ? -1 : 1)));
    list.forEach((x) => { out += tripLinesCard(x, 'list'); });
    if (list.length) {
      out += '<ul class="trip-list">' + list.map((x) => {
        const T = tripTotals(x), s = st(x), left = x.budget ? x.budget - T.spent : 0;
        const state = !x.budget ? (T.spent ? '' : 'No budget yet')
          : left < 0 ? L.fmtRound(-left) + ' over' : s === 2 ? L.fmtRound(left) + ' under' : L.fmtRound(left) + ' left';
        const cls = x.budget && left < 0 ? ' over' : x.budget && s === 2 ? ' under' : '';
        return '<li><button class="card trip-row' + (s === 0 ? ' on' : '') + '" data-act="tripopen" data-arg="' + esc(x.id) + '">' +
          '<span class="trip-ic" aria-hidden="true">' + icon('case') + '</span><span class="trip-main"><span class="trip-n">' + esc(x.name) + '</span>' +
          '<span class="trip-s">' + esc(tripRange(x)) + ' · ' + esc(tripWhen(x)) + '</span></span>' +
          '<span class="trip-amt">' + (T.spent || !state ? L.fmtRound(T.spent) : '') + (state ? '<span class="trip-of' + cls + '">' + esc(state) + '</span>' : '') + '</span></button></li>';
      }).join('') + '</ul>';
    } else if (!F) {
      out += '<section class="card bold trip-empty"><span class="sticker">Going away?</span><h2>Keep a trip apart</h2>' +
        '<p>Make a trip and its spends stay out of the monthly budget and Insights. They still count in who owes who, and the app can dress for where you\'re going.</p></section>';
    }
    if (!F && !S.readOnly) out += '<button class="btn btn-secondary btn-block" data-act="tripnew">' + icon('plus') + 'New trip</button>';
    return out;
  }
  /* The hero: what's left to spend there and about how much a day, with bookings counted but kept to one side. */
  function tripHero(x, T, P) {
    const B = x.budget, room = B ? B - T.booked : 0, left = B ? B - T.spent : 0, over = B && left < 0;
    const perDay = B && !over && P.k !== 'done' ? Math.floor(left / (P.k === 'during' ? P.left : P.n) / 100) * 100 : 0;
    const scale = Math.max(B || 0, T.spent) || 1, pB = T.booked / scale * 100, pT = T.there / scale * 100, pct = B ? Math.round(T.spent / B * 100) : 0;
    let k, v, vCls = '', sub, sticker, stCls = '';
    if (P.k === 'done') {
      k = !B ? 'Spent on the trip' : over ? 'Went over by' : 'Came in under by';
      v = !B ? L.fmtRound(T.spent) : L.fmtRound(Math.abs(left)); vCls = !B ? '' : over ? ' over' : ' under';
      sub = 'Spent ' + L.fmt(T.spent) + (B ? ' of ' + L.fmtRound(B) : '') + (T.booked ? ' · booked ' + L.fmtRound(T.booked) : '');
      sticker = tripWhen(x); stCls = ' done';
    } else if (!B) {
      k = P.k === 'before' ? (T.booked ? 'Booked so far' : 'No budget yet') : 'Spent on the trip';
      v = P.k === 'before' && !T.booked ? '' : L.fmtRound(T.spent);
      sub = P.k === 'before' ? 'Set one and you\'ll see about how much a day you can spend there.' : (T.booked ? 'Booked ' + L.fmtRound(T.booked) + ' · spent there ' + L.fmtRound(T.there) : '');
      sticker = tripWhen(x);
    } else if (over) {
      k = 'Over the trip budget by'; v = L.fmtRound(-left); vCls = ' over';
      sub = (T.booked ? 'Booked ' + L.fmtRound(T.booked) + ' · spent there ' + L.fmtRound(T.there) : 'Spent ' + L.fmt(T.spent)) + ' of ' + L.fmtRound(B);
      sticker = 'Over budget'; stCls = ' coral';
    } else {
      k = P.k === 'before' ? 'To spend there' : 'Left for spending there'; v = L.fmtRound(left);
      sub = T.booked ? 'Booked ' + L.fmtRound(T.booked) + (P.k === 'before' ? '' : ' · spent there ' + L.fmtRound(T.there)) + ' of ' + L.fmtRound(B)
        : P.k === 'before' ? 'Nothing booked yet · ' + L.fmtRound(B) + ' budget' : 'Spent ' + L.fmtRound(T.spent) + ' of ' + L.fmtRound(B);
      sticker = 'About ' + L.fmtRound(perDay) + ' a day';
    }
    const meter = B || T.spent ? '<div class="meter trip-meter' + (over ? ' over' : '') + '" role="img" aria-label="' + (B ? pct + ' percent of the trip budget spent' + (over ? ', ' + L.fmtRound(-left) + ' over' : '') : 'Spent ' + L.fmtRound(T.spent)) + '">' +
      '<span class="bk" style="width:' + pB.toFixed(1) + '%"></span><span class="th" style="width:' + pT.toFixed(1) + '%"></span>' + (over ? '<i class="bud" style="left:' + (B / scale * 100).toFixed(1) + '%"></i>' : '') + '</div>' : '';
    const foot = P.k === 'during' ? tripWhen(x) : P.k === 'before' ? tripWhen(x) : (T.shared.length + (T.shared.length === 1 ? ' spend' : ' spends'));
    return '<section class="hero trip-hero" aria-label="Trip spending"><span class="blob" aria-hidden="true"></span>' +
      '<p class="hero-k">' + k + '</p>' + (v ? '<p class="hero-v' + vCls + '">' + v + '</p>' : '') + (sub ? '<p class="hero-sub">' + esc(sub) + '</p>' : '') + meter +
      '<div class="hero-foot"><span class="sticker' + stCls + '">' + esc(sticker) + '</span>' + (sticker === foot ? '' : '<span class="muted">' + esc(foot) + '</span>') +
      (!B && !S.readOnly && P.k !== 'done' ? '<button class="link" data-act="tripedit">Set a budget</button>' : '') + '</div></section>' +
      (B && P.k === 'before' && T.booked > B ? '<p class="trip-warn" role="status">' + icon('alert') + '<span>Bookings are ' + L.fmtRound(T.booked - B) + ' over the budget. <button class="link sm" data-act="tripedit">Raise it</button></span></p>' : '');
  }
  function tripWrap(x, T) {
    const days = {}, cats = {};
    T.shared.forEach((e) => { if (e.date >= x.start && e.date <= x.end) days[e.date] = (days[e.date] || 0) + e.amount; cats[e.category || 'Other'] = (cats[e.category || 'Other'] || 0) + e.amount; });
    const n = L.daysBetweenInclusive(x.start, x.end), top = Object.keys(cats).sort((a, b) => cats[b] - cats[a]).slice(0, 2);
    const big = Object.keys(days).sort((a, b) => days[b] - days[a])[0];
    const lines = [(n > 1 ? (n - 1) + (n === 2 ? ' night' : ' nights') + ' · ' : '') + 'about ' + L.fmtRound(Math.round(T.there / n / 100) * 100) + ' a day there',
      top.length ? 'Most on ' + top[0].toLowerCase() + (top[1] ? ', then ' + top[1].toLowerCase() : '') : '',
      big ? 'Biggest day: ' + L.fmtDay(big) + ', ' + L.fmtRound(days[big]) : '', tripOwes(T)].filter(Boolean);
    return '<section class="card trip-wrap" aria-labelledby="twH"><h2 id="twH">How ' + esc(x.name) + ' went</h2><ul>' + lines.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul></section>';
  }
  function tripStrip(x, T, P) {
    if (P.k === 'before' || P.n > 31) return '';
    const per = {};
    T.shared.forEach((e) => { per[e.date] = (per[e.date] || 0) + e.amount; });
    const t = today(), chips = [];
    for (let i = 0; i < P.n; i++) {
      const d = L.addDays(x.start, i), v = per[d] || 0, fut = d > t;
      chips.push('<li><button class="day-chip' + (d === t ? ' now' : '') + (fut ? ' fut' : '') + '" data-act="tripday" data-arg="' + d + '"' + (fut || !v ? ' aria-disabled="true"' : '') +
        ' aria-label="Day ' + (i + 1) + ', ' + esc(L.fmtDayLong(d)) + (v ? ', ' + L.fmt(v) : fut ? ', still to come' : ', nothing spent') + '"><span class="dc-k">Day ' + (i + 1) + '</span><span class="dc-v">' + (v ? L.fmtShort(v) : fut ? '' : '$0') + '</span></button></li>');
    }
    return '<ol class="trip-strip hscroll" aria-label="Days of the trip">' + chips.join('') + '</ol>';
  }
  function viewTrip() {
    const x = tripById(S.tripId);
    if (!x) { S.view = 'trips'; return viewTrips(); }
    const T = tripTotals(x), P = tripPhase(x), F = S.tripForm && S.tripForm.id === x.id ? S.tripForm : null;
    let out = '<header class="top"><div><button class="back-link" data-act="go" data-arg="trips">' + icon('left') + 'Trips</button><h1 class="title">' + esc(x.name) + '</h1>' +
      '<p class="trip-dates-line">' + esc(tripRange(x)) + (x.look && cfg().tripLooks ? ' · ' + esc(lookName(x.look)) + ' look' : '') + '</p></div></header>';
    if (F) return out + tripFormCard(F);
    out += tripHero(x, T, P);
    if (P.k === 'done' && T.shared.length) out += tripWrap(x, T);
    else if (T.spent > 0 || x.saved) {
      out += '<div class="trip-paid"><p>' + (T.spent > 0 ? '<span class="tp">' + av('a', true) + esc(nm('a')) + ' paid ' + L.fmt(T.paid.a) + '</span><span class="tp">' + av('b', true) + esc(nm('b')) + ' paid ' + L.fmt(T.paid.b) + '</span>' : '') + '</p>' +
        (T.spent > 0 ? '<p class="trip-owes">' + esc(tripOwes(T)) + '</p>' : '') +
        (x.saved ? '<p class="hint">You saved ' + L.fmtRound(x.saved) + ' towards it.</p>' : '') + '</div>';
    }
    out += tripLinesCard(x, 'trip');
    if (!S.readOnly && P.k !== 'done') out += '<button class="btn btn-secondary btn-block trip-add" data-act="tripadd">' + icon('plus') + 'Add a spend to ' + esc(x.name) + '</button>';
    out += tripStrip(x, T, P);
    if (T.list.length) {
      const groups = {}, n = L.daysBetweenInclusive(x.start, x.end);
      T.list.forEach((e) => { const k = e.date < x.start ? 'before' : e.date > x.end ? 'after' : e.date; (groups[k] = groups[k] || []).push(e); });
      const dayKeys = Object.keys(groups).filter((k) => k !== 'before' && k !== 'after').sort();
      if (P.k !== 'done') dayKeys.reverse();
      const order = P.k === 'done' ? ['before'].concat(dayKeys, ['after']) : ['after'].concat(dayKeys, ['before']);
      out += order.filter((k) => groups[k]).map((k) => {
        const rows = groups[k].sort((a, b) => (k === 'before' || k === 'after' ? (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) : 0) || (b.createdAt || 0) - (a.createdAt || 0));
        const tot = sumAmt(rows.filter(L.isSpend));
        const h = k === 'before' ? (P.k === 'before' ? 'Booked' : 'Before you left') : k === 'after' ? 'After you got back' : 'Day ' + L.daysBetweenInclusive(x.start, k) + '<span class="trip-day-d"> · ' + esc(L.fmtDay(k)) + '</span>';
        return '<section class="card trip-day" id="tday-' + k + '"><h2 class="trip-day-h"><span>' + h + '</span><span class="amt">' + L.fmt(tot) + '</span></h2>' +
          '<ul class="list">' + rows.map((e) => entryRow(e, k === 'before' ? 'trip-before' : 'trip')).join('') + '</ul></section>';
      }).join('');
    } else {
      out += '<section class="card trip-empty"><h2>' + (P.k === 'before' ? 'Booked anything yet?' : 'No spends yet') + '</h2><p>' + (P.k === 'before'
        ? 'Add flights or a place to stay now, so they count towards ' + esc(x.name) + ' and not this month. Spends from ' + esc(tripRange(x)) + ' land here by themselves.'
        : 'Spends you add from ' + esc(tripRange(x)) + ' land here by themselves. To move one in from another day, open it and pick ' + esc(x.name) + '.') + '</p></section>';
    }
    if (!S.readOnly) out += '<p class="after-card">' + (P.k === 'done' ? '<button class="link" data-act="tripadd">Add a late spend</button><br>' : '') +
      '<button class="link" data-act="tripedit">Edit the trip</button><br><button class="link danger" data-act="tripdelask">Delete this trip</button></p>';
    return out;
  }
  function saveTrip() {
    const F = S.tripForm, C = cfg();
    if (!F) return;
    const name = String(F.name || '').trim().replace(/\s+/g, ' ').slice(0, 30), ymd = /^\d{4}-\d{2}-\d{2}$/;
    let budget = null;
    F.error = '';
    if (!name) F.error = 'Give the trip a name.';
    else if (!ymd.test(F.start || '') || !ymd.test(F.end || '')) F.error = 'Pick the first and last day.';
    else if (F.end < F.start) F.error = 'The last day is before the first.';
    else if (L.daysBetweenInclusive(F.start, F.end) > 92) F.error = 'Keep a trip to three months or less.';
    else if (String(F.budget || '').trim()) { budget = L.parseMoneyInput(F.budget); if (budget == null || budget <= 0) F.error = 'The budget needs to be a number, like 1500.'; }
    if (F.error) { render(); return; }
    const was = F.id ? tripById(F.id) : null, id = F.id || uid('trip');
    const trip = { id, name, start: F.start, end: F.end, budget: budget ? Math.round(budget) : null, saved: was ? was.saved || 0 : F.fromGoal ? C.goal.saved || 0 : 0,
      look: TRIP_LOOKS.some((o) => o[0] === F.look) ? F.look : '' };
    const patch = { trips: C.trips.filter((x) => x.id !== id).concat([trip]) };
    if (F.fromGoal) patch.goal = { name: '', target: null, saved: 0 };
    S.settings = Object.assign({}, S.settings, patch);
    S.tripForm = null; S.tripId = id; S.view = 'trip';
    upsert('hh/settings', patch, defaults()).then((ok) => { if (ok) toast(was ? 'Trip saved' : 'Made the ' + name + ' trip'); });
    render(); window.scrollTo(0, 0);
  }
  function deleteTrip(x) {
    const kept = cfg().trips, tagged = S.entries.filter((e) => e.trip === x.id), byYm = {};
    tagged.forEach((e) => { const ym = S.byId[e.id] ? S.byId[e.id].ym : e.date.slice(0, 7); (byYm[ym] = byYm[ym] || {})[e.id] = Object.assign(clone(e), { trip: null, updatedAt: Date.now() }); });
    const trips = kept.filter((y) => y.id !== x.id);
    S.settings = Object.assign({}, S.settings, { trips });
    upsert('hh/settings', { trips }, defaults()).then((ok) => {
      if (!ok) return;
      Promise.all(Object.keys(byYm).map((ym) => putEntries(ym, byYm[ym]))).then(() => toast('Deleted the ' + x.name + ' trip', () => {
        const back = cfg().trips.filter((y) => y.id !== x.id).concat([x]);
        S.settings = Object.assign({}, S.settings, { trips: back });
        upsert('hh/settings', { trips: back }, defaults()).then((ok2) => {
          if (!ok2) return;
          const again = {};
          tagged.forEach((e) => { const r = S.byId[e.id], cur = r && r.e ? r.e : e, ym = r ? r.ym : e.date.slice(0, 7); (again[ym] = again[ym] || {})[e.id] = Object.assign(clone(cur), { trip: x.id }); });
          Promise.all(Object.keys(again).map((ym) => putEntries(ym, again[ym]))).then(() => { toast('Put back the ' + x.name + ' trip'); render(); });
        });
      }));
    });
  }

  /* ---------- add and edit ---------- */
  function openAdd(opts) {
    const C = cfg(), H = holder();
    S.add = {
      id: null, date: opts.date || today(), expr: '', notes: [], title: '', category: null,
      payer: H, onCard: hasCard(), budget: true, splitMode: 'even', splitA: C.splitA, locked: false, orig: null,
      pay: 'card', gift: '', off: giftOffDefault(),
      trip: opts.trip && tripById(opts.trip) ? opts.trip : (tripOn(opts.date || today()) || {}).id || null, tripAuto: !opts.trip,
      from: S.view === 'add' ? 'home' : S.view
    };
    S.view = 'add'; render(); window.scrollTo(0, 0);
  }
  /* Spends the two of you add again and again: the shared spends typed in by hand over the last 60 days, one of each
     (same note, category and amount), most used first, then the most recent. Days added up line by line and gift card
     spends are left out, as is anything from a statement, which comes in again by itself. */
  function recentSpends() {
    const since = L.addDays(today(), -60), g = {};
    S.entries.forEach((e) => {
      if (e.kind !== 'expense' || e.status !== 'shared' || e.source !== 'manual' || e.date < since || !(e.amount > 0)) return;
      if ((e.items && e.items.length > 1) || e.gift) return;
      const title = String(e.title || '').trim(), cat = e.category || 'Other', key = title.toLowerCase().replace(/\s+/g, ' ') + '|' + cat + '|' + e.amount;
      const at = e.date + '|' + String(e.createdAt || 0).padStart(15, '0'), x = g[key] || (g[key] = { key, n: 0, at: '' });
      x.n++;
      if (at > x.at) Object.assign(x, { at, title, category: cat, amount: e.amount });
    });
    return Object.keys(g).map((k) => g[k]).sort((a, b) => b.n - a.n || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 6);
  }
  function againRow(A) {
    if (A.id || A.locked) return '';
    const list = recentSpends();
    if (!list.length) return '';
    return '<section class="again" aria-labelledby="againH"><h2 class="again-h" id="againH">Again</h2><div class="chips hscroll again-row">' + list.map((x) =>
      '<button type="button" class="chip again-chip" data-act="addagain" data-arg="' + esc(x.key) + '" aria-label="' + esc((x.title || x.category) + ' ' + L.fmt(x.amount) + ', ' + x.category) + '">' +
      '<span class="again-t">' + esc(x.title || x.category) + '</span><span class="n">' + L.fmt(x.amount) + '</span></button>').join('') + '</div></section>';
  }
  /* The discount a gift card was last bought at, or the gift card deal on now, or 15%. */
  function giftOffDefault() {
    const last = lsGet('hh.giftOff');
    if (last && Number(last) > 0) return last;
    const T = S.feed && S.feed.tcn, t = today();
    const live = T && Array.isArray(T.deals) ? T.deals.filter((d) => d.off > 0 && (!d.to || d.to >= t) && (!d.from || d.from <= t))[0] : null;
    return String(live ? live.off : 15);
  }
  function openEdit(id) {
    const r = S.byId[id];
    if (!r || !r.e) return;
    const e = r.e, C = cfg();
    if (e.kind === 'settlement' || e.kind === 'rent') return;
    const payer = payerOf(e);
    S.add = {
      id, date: e.date,
      expr: e.items && e.items.length > 1 ? e.items.map(centsToStr).join(' + ') : centsToStr(e.amount),
      notes: e.notes && e.items && e.notes.length === e.items.length ? e.notes.slice() : [],
      title: e.title || '', category: e.category || 'Other', payer: payer === 'mixed' ? 'mixed' : payer,
      onCard: !!e.onCard, budget: !e.offBudget, splitMode: (e.splitA == null || e.splitA === C.splitA) ? 'even' : 'custom', splitA: e.splitA == null ? C.splitA : e.splitA,
      locked: payer === 'mixed', orig: e, from: S.view === 'add' ? 'home' : S.view,
      pay: 'card', gift: '', off: giftOffDefault(), trip: tripOf(e) ? e.trip : null, tripAuto: false
    };
    const g = giftOk(e.gift);
    if (g && !S.add.locked) Object.assign(S.add, { expr: centsToStr(g.bill), notes: [], pay: g.face >= g.bill ? 'gift' : 'both', gift: centsToStr(g.face), off: String(g.off) });
    S.view = 'add'; render(); window.scrollTo(0, 0);
  }
  function addTotal(A) {
    return A.locked ? { ok: true, total: A.orig.amount, items: A.orig.items || [] } : L.parseExpr(A.expr);
  }
  function exprLine(A, r) {
    if (A.locked) return 'Paid on the day tab';
    if (!r.ok) return 'Check the amount';
    if (r.items.length > 1) return r.items.length + ' spends · a note for each below';
    if (A.expr) return 'Tap + to add another line';
    return 'Use + to add up a few';
  }
  function saveLabel(A, r) {
    if (A.id) return 'Save changes';
    const g = giftCalc(A, r);
    const tr = tripById(A.trip);
    return r.ok && r.total > 0 ? 'Save ' + L.fmt(g && !g.error ? g.cost : r.total) + (tr ? ' to ' + tr.name : '') : 'Save';
  }
  function nudgeHtml(A, r) {
    const C = cfg(), H = holder();
    if (!earnsPoints() || A.locked || A.payer === H || !r.ok || r.total <= 0) return '';
    const est = L.estimatePoints([{ date: A.date, amount: r.total, category: A.category || 'Other' }], C.card);
    const pts = est ? est.velocity : 0;
    if (pts < 1) return '';
    return '<div class="nudge">' + icon('star') + '<span>On ' + esc(poss(nm(H))) + ' ' + esc(cardLabel()) + ' this would earn about ' + pts.toLocaleString('en-AU') + ' ' + esc(programLabel()) + ' points.</span></div>';
  }
  /* The amounts typed with + are the lines of one spend. Each line can carry a note, kept in step by position. */
  const addParts = (A) => (A.locked || !A.expr ? [] : A.expr.split(' + '));
  const partCents = (t) => (t && t !== '.' && /^\d*\.?\d{0,2}$/.test(t) ? Math.round(parseFloat(t) * 100) : 0);
  function linesCard(A) {
    const parts = addParts(A);
    if (parts.length < 2) return '';
    return '<section class="card lines" id="addLines"><div class="card-head"><h2>Lines</h2><span class="k">' + parts.length + ' lines</span></div>' + parts.map((t, i) =>
      '<div class="ln-row"><span class="ln-i" aria-hidden="true">' + (i + 1) + '</span><span class="ln-amt" id="lnAmt' + i + '">' + L.fmt(partCents(t)) + '</span>' +
      '<label class="ln-field"><span class="sr">Note for line ' + (i + 1) + '</span><input class="input ln-note" id="lnNote' + i + '" data-bind="add.notes.' + i + '" placeholder="' + (i === 0 ? 'What was it? Coffee, crepes' : 'Note') + '" maxlength="60" autocomplete="off" value="' + esc((A.notes && A.notes[i]) || '') + '"></label></div>').join('') +
      '</section>';
  }
  /* Paying with a gift card is for a single amount you typed in, not lines or a spend from the statement. */
  const giftable = (A) => !A.locked && !(A.orig && A.orig.source && A.orig.source !== 'manual') && addParts(A).length < 2;
  function giftCalc(A, r) {
    if (!giftable(A) || A.pay === 'card' || !r.ok || r.total <= 0) return null;
    const bill = r.total, off = parseFloat(String(A.off || '').replace('%', '')), face = A.pay === 'gift' ? bill : L.parseMoneyInput(A.gift);
    if (A.pay === 'both' && (face == null || face <= 0)) return { bill, error: 'How much went on the gift card?' };
    if (face > bill) return { bill, error: 'The gift card part can\'t be more than ' + L.fmt(bill) + '.' };
    if (A.pay === 'both' && face === bill) return { bill, error: 'That\'s all of it: choose Gift card instead.' };
    if (!(off > 0 && off < 100)) return { bill, error: 'What discount was the gift card bought at? Like 15.' };
    const g = giftOk({ bill, face, off });
    return Object.assign(g, { cost: bill - g.saved, card: bill - face, paid: face - g.saved });
  }
  function giftLine(g) {
    if (!g) return '';
    if (g.error) return g.error;
    return 'Costs you ' + L.fmt(g.cost) + ': ' + L.fmt(g.paid) + ' for the gift card' + (g.card ? ' and ' + L.fmt(g.card) + ' on the card' : '') + '. ' + L.fmt(g.saved) + ' saved.';
  }
  function payBlock(A, r) {
    if (!giftable(A)) return '';
    const g = giftCalc(A, r);
    return '<fieldset><legend>Paid with</legend><div class="seg">' + segBtn('addpay', 'card', A.pay === 'card', 'Card') + segBtn('addpay', 'gift', A.pay === 'gift', 'Gift card') +
      segBtn('addpay', 'both', A.pay === 'both', 'Both') + '</div>' +
      (A.pay === 'card' ? '' : '<div class="gift-fields">' +
        (A.pay === 'both' ? '<label class="field"><span>On the gift card</span><div class="money"><input class="input" id="addGift" inputmode="decimal" placeholder="0" autocomplete="off" data-bind="add.gift" data-input="addgift" value="' + esc(A.gift) + '"></div></label>' : '') +
        '<label class="field"><span>Gift card bought at</span><div class="pct"><input class="input" id="addOff" inputmode="decimal" placeholder="15" autocomplete="off" maxlength="5" data-bind="add.off" data-input="addgift" value="' + esc(A.off) + '"><span aria-hidden="true">% off</span></div></label>' +
        '<p class="gift-sum' + (g && g.error ? ' err-text' : '') + '" id="giftSum" role="status">' + esc(giftLine(g)) + '</p></div>') + '</fieldset>';
  }
  /* What gift cards bought at a discount have saved you this year, once there's something to show. */
  function giftSavedCard() {
    const p = curPeriod(), yr = today().slice(0, 4);
    let m = 0, y = 0;
    S.entries.forEach((e) => {
      const g = e.kind === 'expense' && e.status === 'shared' ? giftOk(e.gift) : null;
      if (!g) return;
      if (e.date.slice(0, 4) === yr) y += g.saved;
      if (e.date >= p.start && e.date <= p.end) m += g.saved;
    });
    if (!y) return '';
    return '<section class="card gift-saved" id="giftSaved"><div class="card-head"><h2>Saved with gift cards</h2><span class="k">' + yr + '</span></div>' +
      '<p><strong class="gift-big">' + L.fmt(y) + '</strong> this year' + (m && m !== y ? ', ' + L.fmt(m) + ' of it this month' : '') + '.</p></section>';
  }
  function viewAdd() {
    const A = S.add, C = cfg(), H = holder(), r = addTotal(A);
    const cats = C.categories.concat(C.categories.indexOf('Other') >= 0 ? [] : ['Other']);
    const keypad = () => {
      const k = (v, label, cls, aria) => '<button type="button" class="key ' + (cls || '') + '" data-act="key" data-arg="' + v + '"' + (aria ? ' aria-label="' + aria + '"' : '') + '>' + label + '</button>';
      return '<div class="keypad">' + k('1', '1') + k('2', '2') + k('3', '3') + k('back', icon('del'), 'soft', 'Delete last digit') +
        k('4', '4') + k('5', '5') + k('6', '6') + k('clear', 'Clear', 'soft', 'Clear amount') +
        k('7', '7') + k('8', '8') + k('9', '9') + k('+', '+', 'plus', 'Plus, add another amount') +
        k('.', '.', '', 'Decimal point') + k('0', '0', 'zero') + '</div>';
    };
    const isImport = A.orig && A.orig.source === 'import';
    let payerBlock = '', payerSeg = '';
    if (!A.locked) {
      const who = (v, label) => '<button type="button" class="who' + (A.payer === v ? ' on' : '') + '" data-act="addpayer" data-arg="' + v + '" aria-pressed="' + (A.payer === v) + '"' + (v === 'both' ? '' : ' style="--c:' + colOf(v).main + ';--con:' + colOf(v).on + '"') + '>' + av(v, true) + '<span>' + esc(label) + '</span></button>';
      payerSeg = '<fieldset class="add-who"><legend class="sr">Who paid?</legend><div class="who-row">' + who('a', nm('a') + ' paid') + who('b', nm('b') + ' paid') + who('both', 'Both') + '</div></fieldset>';
      payerBlock = (hasCard() ? '<label class="check-row"><input type="checkbox" id="addCard" data-bind="add.onCard"' + (A.onCard ? ' checked' : '') + '> On ' + esc(poss(nm(H))) + ' ' + esc(cardLabel()) + '</label>' : '');
    }
    /* Whether it counts towards the monthly budget: on unless it's a one-off you'd rather keep out. A category left out in
       Customise is out anyway, so then the box says so. Only shown once there's a budget. */
    const skipCat = C.budgetSkip.indexOf(A.category || 'Other') >= 0;
    const budgetRow = tripById(A.trip)
      ? '<p class="hint trip-note">' + icon('case') + '<span>' + (C.budget ? 'Trip spends stay out of the monthly budget and Insights. ' : pilot('insights') ? 'Trip spends stay out of Insights. ' : '') + 'They still count in who owes who.</span></p>'
      : !C.budget ? '' : skipCat
      ? '<label class="check-row off"><input type="checkbox" id="addBudget" disabled> Counts towards our monthly budget</label>' +
        '<p class="hint" style="margin:-10px 0 14px">' + esc(A.category || 'Other') + ' is left out of the budget in Customise.</p>'
      : '<label class="check-row"><input type="checkbox" id="addBudget" data-bind="add.budget"' + (A.budget !== false ? ' checked' : '') + '> Counts towards our monthly budget</label>';
    const usual = C.splitA + '/' + (100 - C.splitA);
    const split = '<fieldset><legend>Split</legend><div class="seg">' + segBtn('addsplit', 'even', A.splitMode === 'even', 'Our usual ' + usual) + segBtn('addsplit', 'custom', A.splitMode === 'custom', 'Custom') + '</div>' +
      (A.splitMode === 'custom' ? stepper('addstep', A.splitA) : '') + '</fieldset>';
    return '<header class="top sheet"><button class="icon-btn" data-act="closeadd" aria-label="Close">' + icon('close') + '</button>' +
      '<h1 class="title sm">' + (A.id ? 'Edit spend' : 'Add a spend') + '</h1>' +
      '<label class="date-chip"><span id="dateLbl">' + esc(L.fmtDay(A.date)) + '</span><input type="date" id="addDate" value="' + A.date + '" data-change="adddate" aria-label="Date of the spend"></label></header>' +
      tripSwitch(A) +
      '<section class="amount-box" aria-live="polite"><p class="amt-total" id="amtTotal" role="img" aria-label="' + L.fmt(r.ok ? r.total : 0) + '">' + amtChars(A, r) + '</p><p class="amt-expr" id="amtExpr">' + esc(exprLine(A, r)) + '</p></section>' +
      (A.locked ? '<p class="hint" style="text-align:center;margin:-6px 0 16px">' + esc(A.orig.parts ? A.orig.parts.map((x) => nm(x.payer) + ' ' + L.fmt(x.amount)).join(', ') : '') + '</p>' : '') +
      '<div class="add-what"><label class="aw-l"><span class="sr">What was it?</span><input class="aw-in" id="addTitle" data-bind="add.title" value="' + esc(A.title) + '" placeholder="What was it?" autocomplete="off" maxlength="60" enterkeyhint="done"></label>' +
        (!A.id && snapReady() ? '<label class="snap-add file-btn">' + icon('camera') + '<span class="sr">Receipt</span><input type="file" accept="image/*" data-change="rcpfile" aria-label="Capture a receipt"></label>' : '') + '</div>' +
      (isImport ? '<p class="hint" style="margin:-4px 4px 12px">On the statement: ' + esc(A.orig.raw || '') + '</p>' : '') +
      againRow(A) + payerSeg + (A.locked ? '' : keypad()) +
      linesCard(A) +
      '<section class="card add-more"><fieldset><legend>Category</legend><div class="chips">' + cats.map((c) => '<button type="button" class="chip" data-act="addcat" data-arg="' + esc(c) + '" aria-pressed="' + (A.category === c) + '">' + esc(c) + '</button>').join('') + '</div>' +
      (C.categories.length ? '' : '<p class="hint">Add your own categories in Customise.</p>') + '</fieldset>' +
      payBlock(A, r) + payerBlock + budgetRow + split + '<div id="nudge">' + nudgeHtml(A, r) + '</div></section>' +
      '<p class="after-card">' + (A.id ? (isImport ? '<button class="link" data-act="markadd">Not shared? Mark it as ' + esc(poss(nm(H))) + '</button><br><button class="link danger" data-act="deladd">Delete this spend</button>' : '<button class="link danger" data-act="deladd">Delete this spend</button>')
        : '<button class="link" data-act="go" data-arg="tab">Out all day? Start a tab instead</button>') + '</p>' +
      '<div class="savebar"><button class="btn btn-primary btn-block" id="saveBtn" data-act="saveadd"' + (r.ok && r.total > 0 ? '' : ' disabled') + '>' + saveChars(A, r) + '</button></div>';
  }
  function stepper(act, a) {
    return '<div class="stepper"><button type="button" class="icon-btn" data-act="' + act + '" data-arg="-5" aria-label="Less for ' + esc(nm('a')) + '"' + (a <= 0 ? ' disabled' : '') + '>' + icon('left') + '</button>' +
      '<output>' + esc(nm('a')) + ' ' + a + '% · ' + esc(nm('b')) + ' ' + (100 - a) + '%</output>' +
      '<button type="button" class="icon-btn" data-act="' + act + '" data-arg="5" aria-label="More for ' + esc(nm('a')) + '"' + (a >= 100 ? ' disabled' : '') + '>' + icon('right') + '</button></div>';
  }
  function pressKey(k) {
    const A = S.add;
    if (!A || A.locked) return;
    let x = A.expr;
    const cur = x.split(' + ').pop();
    if (k === 'clear') x = '';
    else if (k === 'back') x = x.endsWith(' + ') ? x.slice(0, -3) : x.slice(0, -1);
    else if (k === '+') { if (x && !x.endsWith(' + ') && !x.endsWith('.')) x += ' + '; else return; }
    else if (k === '.') { if (cur.indexOf('.') >= 0) return; x += cur === '' ? '0.' : '.'; }
    else if (/^\d$/.test(k)) {
      if (/\.\d\d$/.test(cur)) return;
      if (cur.indexOf('.') < 0 && cur.length >= 6) return;
      if (cur === '0') x = x.slice(0, -1);
      x += k;
    } else return;
    if (x.split(' + ').length > 40) return;
    const before = addParts(A).length;
    A.expr = x;
    const n = addParts(A).length;
    if (n !== before) { if (A.notes && A.notes.length > n) A.notes = A.notes.slice(0, n); render(); return; }
    updateAmount();
  }
  /* The amount, a digit at a time, each with a name of its own, so typing slides the ones already there along (comma
     and all) and brings only the new one in. Cents you haven't typed wait in a lighter ink. */
  function amtChars(A, r) {
    const s = L.fmt(r.ok ? r.total : 0), dot = s.indexOf('.'), one = !A.locked && A.expr.indexOf(' + ') < 0, typed = A.locked || !one ? 9 : !A.expr ? -9 : A.expr.indexOf('.') < 0 ? -1 : A.expr.length - A.expr.indexOf('.') - 1;
    let i = 0, cm = (s.match(/,/g) || []).length;
    return s.split('').map((c, k) => {
      const dec = dot >= 0 && k >= dot, id = c === ',' ? 'c' + (cm--) : c === '.' ? 'dot' : dec ? 'f' + (k - dot) : /\d/.test(c) ? 'i' + (i++) : 's';
      return '<span class="ch' + ((dec ? k - dot > typed : typed === -9) ? ' wait' : '') + '" data-k="' + id + '">' + c + '</span>';
    }).join('');
  }
  const EASE = 'cubic-bezier(.16, 1, .3, 1)';
  function rollTo(el, html) {
    const was = {};
    if (!reduceMotion()) el.querySelectorAll('.ch').forEach((c) => { was[c.dataset.k] = { x: c.getBoundingClientRect().left, t: c.textContent }; });
    el.innerHTML = html;
    if (reduceMotion() || !el.animate) return;
    el.querySelectorAll('.ch').forEach((c) => {
      const w = was[c.dataset.k], x = c.getBoundingClientRect().left;
      if (!w || w.t !== c.textContent) c.animate([{ transform: 'translateY(.34em)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 190, easing: EASE });
      else if (Math.abs(w.x - x) > .5) c.animate([{ transform: 'translateX(' + (w.x - x) + 'px)' }, { transform: 'none' }], { duration: 240, easing: EASE });
    });
  }
  function saveChars(A, r) { return esc(saveLabel(A, r)); }
  /* One screen turning into the next: the + opening into Add a spend, a saved spend landing on its day. Phones without
     it just change screens. */
  function morph(kind, fn, first) {
    if (!document.startViewTransition || reduceMotion() || document.hidden) return fn();
    const de = document.documentElement;
    de.setAttribute('data-vt', kind);
    if (first) first();
    /* A redraw part way through would cancel it, so data that lands in that half second is drawn straight after. */
    const v = document.startViewTransition(() => { S.vt = false; fn(); S.vt = true; });
    v.finished.catch(noop).then(() => { S.vt = false; if (de.getAttribute('data-vt') === kind) de.removeAttribute('data-vt'); if (S.vtWait) { S.vtWait = false; render(); } });
  }
  function updateAmount() {
    const A = S.add, r = addTotal(A);
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const at = document.getElementById('amtTotal');
    if (at) { rollTo(at, amtChars(A, r)); at.setAttribute('aria-label', L.fmt(r.ok ? r.total : 0)); }
    set('amtExpr', exprLine(A, r));
    const b = document.getElementById('saveBtn');
    if (b) { b.innerHTML = saveChars(A, r); b.disabled = !(r.ok && r.total > 0); }
    const n = document.getElementById('nudge');
    if (n) n.innerHTML = nudgeHtml(A, r);
    const gs = document.getElementById('giftSum');
    if (gs) { const g = giftCalc(A, r); gs.textContent = giftLine(g); gs.classList.toggle('err-text', !!(g && g.error)); }
    const parts = addParts(A);
    if (parts.length > 1) set('lnAmt' + (parts.length - 1), L.fmt(partCents(parts[parts.length - 1])));
  }
  function saveAdd() {
    if (S.addSaving) return;
    const A = S.add, C = cfg(), r = addTotal(A);
    if (!r.ok || r.total <= 0) { toast('Enter an amount first.'); return; }
    const base = A.orig || {};
    const g = giftCalc(A, r);
    if (g && g.error) { toast(g.error); return; }
    if (g) lsSet('hh.giftOff', String(g.off));
    const splitA = A.splitMode === 'even' ? C.splitA : A.splitA;
    const kept = addParts(A).map((t, i) => ({ c: partCents(t), note: String((A.notes && A.notes[i]) || '').trim().slice(0, 60) })).filter((x) => x.c > 0);
    const notes = kept.length > 1 && kept.length === r.items.length ? kept.map((x) => x.note) : null;
    const title = String(A.title || '').trim() || (r.items.length > 1 && !A.locked ? L.DAYS_FULL[L.parseYmd(A.date).getDay()] + ' spends' : A.category && A.category !== 'Other' ? A.category : 'Spend');
    let e;
    if (A.locked) {
      e = Object.assign(clone(base), { date: A.date, title, category: A.category || 'Other', splitA, owed: L.splitOwed(base.amount, splitA, base.id), offBudget: A.budget === false, trip: tripById(A.trip) ? A.trip : null, updatedAt: Date.now() });
    } else {
      e = makeEntry({
        id: A.id || uid('m'), kind: 'expense', source: base.source || 'manual', status: base.status || 'shared',
        date: A.date, title, raw: base.raw, key: base.key, amount: g ? g.cost : r.total, items: g ? null : r.items, notes: g ? null : notes,
        gift: g ? { bill: g.bill, face: g.face, off: g.off } : null, disc: !g && base.amount === r.total ? base.disc : null,
        parts: base.parts && base.amount === r.total ? base.parts : null, payer: A.payer, onCard: A.onCard, offBudget: A.budget === false, splitA,
        category: A.category || 'Other', dupOf: base.dupOf, orig: base.orig && base.amount === r.total ? base.orig : null, createdAt: base.createdAt, by: base.by,
        trip: tripById(A.trip) ? A.trip : null
      });
    }
    const newYm = e.date.slice(0, 7), old = A.id && S.byId[A.id], oldYm = old ? old.ym : null;
    const done = (oldYm && oldYm !== newYm)
      ? putEntries(newYm, { [e.id]: e }).then((ok) => (ok ? putEntries(oldYm, { [e.id]: null }) : false))
      : putEntries(newYm, { [e.id]: e });
    if (base.source === 'import' && base.key && C.remember && A.category && A.category !== base.category && C.categories.indexOf(A.category) >= 0) saveRule(base.key, null, A.category);
    done.then((ok) => { if (!ok) return; const tr = tripOf(e); toast((A.id ? 'Updated ' : 'Saved ') + L.fmt(e.amount) + ' on ' + L.fmtDay(e.date) + (tr && !A.id ? ' to ' + tr.name : '')); if (!A.id) spendPop([e], e.title); });
    const back = A.from || 'home';
    /* Add stays until the hand-off starts, so the save's own redraw doesn't take it away first. */
    S.addSaving = true;
    const land = back === 'home' && !e.trip;
    let gone = false;
    const leave = () => { if (gone) return; gone = true; morph(land ? 'land' : 'close', () => { S.add = null; S.addSaving = false; if (back === 'cal') initCal(e.date); S.view = back; render(); window.scrollTo(0, 0); const c = land && root.querySelector('.strip .sc[data-d="' + e.date + '"]'); if (c) c.classList.add('landing'); }); };
    /* With the save already in, Home opens on the new total; a slow connection doesn't hold it up. */
    if (document.startViewTransition && !reduceMotion()) { done.then(leave, leave); setTimeout(leave, 160); } else leave();
  }

  /* ---------- day tab ---------- */
  function tabItems() {
    const it = (S.tab && S.tab.open && S.tab.items && typeof S.tab.items === 'object') ? S.tab.items : {};
    return Object.keys(it).map((k) => (it[k] && typeof it[k] === 'object' && it[k].amount > 0 ? Object.assign({ id: k }, it[k]) : null))
      .filter(Boolean).sort((a, b) => (a.at || 0) - (b.at || 0));
  }
  function viewTab() {
    const H = holder(), open = S.tab && S.tab.open;
    let out = '<header class="top"><div><h1 class="title">Day tab</h1></div></header>';
    if (!open) {
      return out + '<section class="card bold tab-hero"><span class="sticker">Out all day?</span><h2>Start a tab</h2>' +
        '<p>Add each spend as you go. You can both add to it from your phones. Close it at the end of the day and it saves as one spend with the total.</p>' +
        (S.readOnly ? '' : '<button class="btn btn-primary" data-act="tabstart">Start a tab for today</button>') + '</section>';
    }
    const items = tabItems(), total = sumAmt(items), F = S.tabForm, payer = F.payer || H;
    const date = S.tab.date || today();
    out += '<section class="hero" aria-label="Tab total" data-live="tabhero"><span class="blob" aria-hidden="true"></span><p class="hero-k">Tab for ' + esc(L.fmtDayLong(date)) + '</p>' +
      '<p class="tab-total">' + L.fmt(total) + '</p><p class="hero-sub">' + items.length + (items.length === 1 ? ' spend' : ' spends') + ' so far</p>' +
      (items.length ? '<ul class="list" style="margin-top:6px">' + items.map((i) => '<li class="entry">' + av(i.payer === 'a' ? 'a' : 'b', true) +
        '<div class="e-main"><p class="e-title">' + esc(i.label || 'Spend') + '</p></div><div class="e-right"><p class="e-amt">' + L.fmt(i.amount) + '</p>' +
        (S.readOnly ? '' : '<button class="link sm" data-act="tabdel" data-arg="' + esc(i.id) + '" aria-label="Remove ' + esc(i.label || 'spend') + ' ' + L.fmt(i.amount) + '">Remove</button>') + '</div></li>').join('') + '</ul>' : '') + '</section>';
    if (!S.readOnly) {
      out += '<section class="card"><h2 style="font-size:20px;margin-bottom:12px">Add to the tab</h2>' +
        '<div class="add-row"><label><span class="sr">Amount</span><div class="money"><input class="input" id="tabAmt" inputmode="decimal" placeholder="0.00" autocomplete="off" data-bind="tabForm.amount" data-enter="tabadd" value="' + esc(F.amount) + '"></div></label>' +
        '<label><span class="sr">What was it?</span><input class="input" id="tabLabel" placeholder="Coffee, lunch, Uber" maxlength="40" autocomplete="off" data-bind="tabForm.label" data-enter="tabadd" value="' + esc(F.label) + '"></label></div>' +
        '<fieldset style="margin-bottom:14px"><legend class="sr">Who paid?</legend><div class="seg">' + segBtn('tabpayer', 'a', payer === 'a', nm('a') + ' paid', 'a') + segBtn('tabpayer', 'b', payer === 'b', nm('b') + ' paid', 'b') + '</div></fieldset>' +
        '<button class="btn btn-secondary btn-block" data-act="tabadd">' + icon('plus') + 'Add to tab</button></section>' +
        '<div class="savebar above-nav" data-live="tabbar"><button class="btn btn-primary btn-block" data-act="tabclose"' + (items.length ? '' : ' disabled') + '>Close the tab and save ' + L.fmt(total) + '</button>' +
        '<button class="link danger" data-act="tabdiscard">Discard this tab</button></div>';
    }
    return out;
  }
  /* Show a tab change straight away; the shared copy confirms it a moment later. */
  function localTabItem(id, item) {
    const t = S.tab && typeof S.tab === 'object' ? S.tab : { open: true, date: today(), items: {} };
    const items = Object.assign({}, t.items || {});
    items[id] = item;
    S.tab = Object.assign({}, t, { items });
  }
  function closeTab(title, category, budget, trip) {
    const items = tabItems();
    if (!items.length || !S.tab) return;
    const C = cfg(), H = holder(), total = sumAmt(items), paid = { a: 0, b: 0 };
    items.forEach((i) => { paid[i.payer === 'a' ? 'a' : 'b'] += i.amount; });
    const payers = ['a', 'b'].filter((k) => paid[k] > 0);
    const payer = payers.length === 1 ? payers[0] : 'mixed';
    const date = S.tab.date || today();
    const e = makeEntry({
      id: uid('t'), source: 'tab', date, title: String(title || '').trim() || 'Day out', amount: total,
      items: items.map((i) => i.amount), parts: items.map((i) => ({ amount: i.amount, label: i.label || '', payer: i.payer === 'a' ? 'a' : 'b' })),
      payer, paid, onCard: payer === H, offBudget: budget === false, splitA: C.splitA, category: category || 'Other', trip: tripById(trip) ? trip : null
    });
    putEntries(date.slice(0, 7), { [e.id]: e }).then((ok) => {
      if (!ok) return;
      enqueue('hh/tab', (ref) => doSet(ref, { open: false, date: null, startedAt: null, items: {} }));
      toast('Saved the tab: ' + L.fmt(total) + ' on ' + L.fmtDay(date) + (tripById(e.trip) ? ' to ' + tripById(e.trip).name : ''));
      spendPop([e], e.title);
    });
    S.dialog = null; S.tabForm = { amount: '', label: '', payer: null };
    initCal(date); S.view = 'cal'; render(); window.scrollTo(0, 0);
  }

  /* ---------- receipts ---------- */
  /* Snap a receipt: Gemini reads the shop, date, total and each item, through Firebase AI Logic on Google's free tier.
     You check it, mark anything that's just one person's, and it saves the spends. The photo isn't kept anywhere, and
     nothing else in the app goes to Gemini, apart from a loyalty card's brand name when its colour is looked up. Things that are just the payer's own are left out, since they aren't shared;
     things that are just the other person's are saved as a spend they owe in full. */
  const AI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
  let aiLoad = null;
  /* Firebase AI Logic only answers apps that pass App Check, with a fresh one-use token for each request (so it works
     whether or not replay protection is on). The check is Google's invisible reCAPTCHA, except that iPhones block it in
     home screen apps. So once the household has saved an App Check token (made in the Firebase console, kept in hh/ai,
     which only the two of you can read, and never in this public code), the app uses that instead. */
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const aiToken = () => { const t = S.aiDoc && S.aiDoc.appCheckDebug; return typeof t === 'string' && UUID.test(t) ? t : ''; };
  const noProviderToken = () => Promise.reject(new Error('This household uses its saved App Check token.'));
  function aiModel(name, schema) {
    const key = window.HH_APPCHECK, tok = aiToken();
    aiLoad = aiLoad || Promise.all([import('./firebase-app.js'), import('./firebase-ai.js'), key || tok ? import('./firebase-app-check.js') : null]).then((m) => {
      const A = m[0], AI = m[1], AC = m[2], app = A.getApps().filter((x) => x.name === 'hh-ai')[0] || A.initializeApp(window.HH_FIREBASE, 'hh-ai');
      if (AC) {
        if (tok) self.FIREBASE_APPCHECK_DEBUG_TOKEN = tok;
        AC.initializeAppCheck(app, { provider: tok ? new AC.CustomProvider({ getToken: noProviderToken }) : new AC.ReCaptchaEnterpriseProvider(key), isTokenAutoRefreshEnabled: false });
      }
      S.aiCheck = AC ? (tok ? 'token' : 'recaptcha') : 'none';
      return { AI, ai: AI.getAI(app, { backend: new AI.GoogleAIBackend(), useLimitedUseAppCheckTokens: !!AC }) };
    }, (e) => { aiLoad = null; throw e; });
    return aiLoad.then((x) => x.AI.getGenerativeModel(x.ai, { model: name, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0 } }));
  }
  const RECEIPT_PROMPT = 'This is a photo of a shop receipt from Australia. Read it. Give the shop, the date, the total paid, the best category from the list, and every item bought with its price. ' +
    'Look right to the end of the receipt: a discount, voucher, reward or member saving taken off the whole bill goes in discount, and the total is what was paid after it. ' +
    'Leave subtotals, GST, savings, payment, card and change lines out of the items. If it is not a receipt, give a total of 0 and no items.';
  function receiptSchema() {
    const C = cfg(), cats = C.categories.concat(C.categories.indexOf('Other') >= 0 ? [] : ['Other']);
    return { type: 'object', properties: {
      shop: { type: 'string', description: 'The shop, as on the receipt, with the suburb if it is printed. For example: Coles Artarmon.' },
      date: { type: 'string', description: 'The date of the purchase as YYYY-MM-DD, or empty if it is not printed.' },
      total: { type: 'number', description: 'The amount actually paid, in dollars, after every discount, voucher and reward. Not the subtotal before them.' },
      discount: { type: 'number', description: 'What was taken off the whole receipt after the items, in dollars, as a positive number: a percentage off, voucher, reward, member or multi-buy discount. Add them up if there are several. 0 if there is none. Leave out a discount already taken off an item\'s own price, a line that only says how much you saved, and a gift card used to pay.' },
      discountName: { type: 'string', description: 'What the receipt calls that discount, in a few words, or empty. For example: Member 10% off.' },
      category: { type: 'string', enum: cats },
      items: { type: 'array', items: { type: 'object', properties: {
        name: { type: 'string', description: 'What it is, shortened the way a person would say it.' },
        price: { type: 'number', description: 'What this line cost in dollars, after a discount printed right under that item. Do not take a discount at the end of the receipt off here.' } }, required: ['name', 'price'] } }
    }, required: ['shop', 'date', 'total', 'category', 'items'] };
  }
  function readReceipt(data) { return aiRead(RECEIPT_PROMPT, receiptSchema(), data, 'image/jpeg'); }
  /* Tries the newest small model, and the one before it if that one isn't there. */
  function aiRead(prompt, schema, data, mime) {
    const go = (i) => aiModel(AI_MODELS[i], schema).then((model) => model.generateContent(data ? [prompt, { inlineData: { mimeType: mime, data } }] : prompt))
      .then((r) => JSON.parse(r.response.text()), (e) => {
        const st = e && e.customErrorData && e.customErrorData.status;
        const m = String((e && e.message) || '');
        if (i + 1 < AI_MODELS.length && !/genai config/i.test(m) && (st === 404 || /not found|is not supported/i.test(m))) return go(i + 1);
        throw e;
      });
    return go(0);
  }
  function receiptError(e) {
    const code = String((e && e.code) || ''), st = e && e.customErrorData && e.customErrorData.status, msg = String((e && e.message) || '');
    const offline = 'Couldn\'t reach Gemini. Check your connection and try again.';
    const notUs = S.aiCheck === 'token' ? 'Google turned down the App Check token. Check it\'s still listed under Manage debug tokens in the Firebase console, or save a new one.'
      : 'Google couldn\'t confirm this is our app. iPhones often block that check in home screen apps, so set up receipt reading with a token instead. It\'s a one-off, for both phones.';
    if (code === 'api-not-enabled' || /api-not-enabled|has not been used|is disabled|genai config not found/i.test(msg)) return 'Receipt reading isn\'t set up yet. In the Firebase console, open AI Logic, tap Get started, choose the Gemini Developer API and finish every step. If you just did, give it 10 minutes.';
    if (/enforce Firebase App Check|has been deactivated/i.test(msg)) return 'Gemini is switched off for this project until App Check is enforced. In the Firebase console, open Security, App Check, APIs, and set Firebase AI Logic to Enforced.';
    if (/^appCheck\//.test(code) || /\(appCheck\//.test(msg)) return navigator.onLine === false ? offline : notUs;
    if (st === 401 || /app ?check|attestation/i.test(msg)) return window.HH_APPCHECK ? notUs : 'Gemini needs App Check before it will answer. Set up receipt reading with a token, once for both phones.';
    if (/are blocked|API_KEY_SERVICE_BLOCKED/i.test(msg)) return 'The app\'s Firebase key isn\'t allowed to use Gemini yet. In the Google Cloud console, open Credentials, edit the Browser key, and add the Firebase AI Logic API.';
    if (st === 429 || /quota|exhausted/i.test(msg)) return 'Gemini\'s free limit is used up for now. Type this one in, or try again later.';
    if (e && e.photo) return 'That photo couldn\'t be opened. Try another one.';
    if ((code === 'fetch-error' && !st) || navigator.onLine === false || /failed to fetch|networkerror|load failed|importing a module/i.test(msg)) return offline;
    return 'Couldn\'t read that receipt. Try a clearer photo, or type it in.';
  }
  /* The technical reason, in small print under the friendly one, so a screenshot says exactly what went wrong. */
  function errDetail(e) {
    const st = (e && e.customData && e.customData.httpStatus) || (e && e.customErrorData && e.customErrorData.status) || '';
    let m = String((e && e.message) || '').replace(/https?:\/\/\S+/g, '').replace(/Error fetching from\s*:?/i, '').replace(/\s+/g, ' ').trim();
    if (e && e.code && m.indexOf(e.code) < 0) m = e.code + (m ? ': ' + m : '');
    if (st && m.indexOf(String(st)) < 0) m += ' (HTTP ' + st + ')';
    return m.slice(0, 220);
  }
  function aiTokenDialog(d) {
    const has = !!aiToken();
    return '<div class="dlg-head"><h2 id="dlgT">Receipt reading setup</h2><button class="icon-btn" data-act="dlgclose" aria-label="Close">' + icon('close') + '</button></div>' +
      '<p class="muted">Gemini only answers our app once Google has checked it\'s really us. iPhones block Google\'s usual check in home screen apps, so we use an App Check token instead. Make it once and it works on both phones.</p>' +
      '<ol class="setup-steps"><li>In the Firebase console, open <strong>App Check</strong>, then <strong>Apps</strong>.</li><li>Tap <strong>⋮</strong> on the web app, then <strong>Manage debug tokens</strong>.</li>' +
      '<li><strong>Add debug token</strong>, then <strong>Generate token</strong>. Name it Household and save.</li><li>Copy the token and paste it here.</li></ol>' +
      (has ? '<p class="hint">A token is saved. Paste a new one to replace it.</p>' : '') +
      '<label class="sr" for="aiTokIn">App Check token</label><input class="input" id="aiTokIn" placeholder="Paste the token" autocomplete="off" autocapitalize="off" spellcheck="false" data-bind="aiTokNew" data-enter="aitoksave" value="' + esc(S.aiTokNew) + '">' +
      (d.err ? '<p class="err-text" role="alert">' + esc(d.err) + '</p>' : '') +
      '<p class="hint">It\'s saved privately for the two of you, never in the app\'s public code. Google makes these tokens for testing, so if it ever gets out, delete it in the Firebase console and make a new one.</p>' +
      '<div class="dialog-actions">' + (has ? '<button class="btn btn-secondary" data-act="aitokdel">Remove it</button>' : '<button class="btn btn-secondary" data-act="dlgclose">Not now</button>') +
      '<button class="btn btn-primary" data-act="aitoksave">Save</button></div>';
  }
  /* A smaller JPEG is plenty for reading a receipt, and quicker to send. A screenshot of specials keeps its width (up to
     1400px across) so the small print stays sharp, and a long scrolling one stays under what an iPhone can draw. */
  function shrinkPhoto(file, shot) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image(), fail = () => { URL.revokeObjectURL(url); const e = new Error('photo'); e.photo = true; rej(e); };
      img.onload = () => {
        const W = img.naturalWidth || 1, H = img.naturalHeight || 1, k = shot ? Math.min(1, 1400 / Math.min(W, H), Math.sqrt(15e6 / (W * H))) : Math.min(1, 1600 / Math.max(W, H));
        const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        try { c.getContext('2d').drawImage(img, 0, 0, w, h); } catch (e) { fail(); return; }
        URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', shot ? 0.86 : 0.82).split(',')[1]);
      };
      img.onerror = fail;
      img.src = url;
    });
  }
  function receiptForm(j) {
    const C = cfg(), t = today(), cents = (v) => Math.round((typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[^0-9.-]/g, ''))) * 100) || 0;
    const items = (Array.isArray(j && j.items) ? j.items : []).slice(0, 60).map((x) => ({ name: String((x && x.name) || '').trim().replace(/\s+/g, ' ').slice(0, 60) || 'Item', c: cents(x && x.price), who: 'shared' })).filter((x) => x.c > 0);
    /* Items that come to more than was paid had something taken off at the end. When they don't, but the receipt shows
       a discount, the total may be from before it, so the panel asks (offer). */
    const sum = items.reduce((a, x) => a + x.c, 0), said = Math.abs(cents(j && j.discount)), total = cents(j && j.total) || (said < sum ? sum - said : sum);
    if (total <= 0) return null;
    const disc = Math.max(0, sum - total), offer = !disc && said > 0 && said < total ? said : 0;
    const d = String((j && j.date) || ''), cats = C.categories.concat(C.categories.indexOf('Other') >= 0 ? [] : ['Other']);
    const cat = cats.indexOf(j && j.category) >= 0 ? j.category : cats.indexOf('Groceries') >= 0 ? 'Groceries' : 'Other';
    return { shop: String((j && j.shop) || '').trim().replace(/\s+/g, ' ').slice(0, 60) || 'Receipt', date: ISO_DAY.test(d) && d <= t && d >= L.addDays(t, -400) ? d : t,
      total: (total / 100).toFixed(2), disc: disc ? (disc / 100).toFixed(2) : '', discWas: disc, offer,
      dname: String((j && j.discountName) || '').trim().replace(/\s+/g, ' ').slice(0, 40) || 'Discount', category: cat, payer: S.me === 'b' ? 'b' : 'a', onCard: hasCard() && (S.me === 'b' ? 'b' : 'a') === holder(), budget: true, items };
  }
  function startReceipt(file) {
    if (!file) return;
    const tok = uid('r');
    S.dialog = { type: 'receipt', tok, busy: true, err: null, form: null, error: null };
    render();
    const mine = () => S.dialog && S.dialog.tok === tok;
    shrinkPhoto(file).then(readReceipt).then((j) => {
      if (!mine()) return;
      const f = receiptForm(j);
      S.dialog.busy = false;
      if (f) S.dialog.form = f; else S.dialog.err = 'That doesn\'t look like a receipt. Try another photo, or type it in.';
      render();
    }, (e) => {
      if (!mine()) return;
      S.dialog.busy = false; S.dialog.err = receiptError(e); S.dialog.why = e && !e.photo ? errDetail(e) : '';
      S.dialog.fix = !S.readOnly && /appCheck\/|app ?check|attestation/i.test(String((e && e.code) || '') + ' ' + String((e && e.message) || '')) ? 'aitoken' : '';
      render();
    });
  }
  /* A receipt's lines go with the spend, so the day in the calendar shows what was bought. A spend's lines have to add
     up to it (editing it adds them up again), but a receipt's rarely do to the cent: a card surcharge, bags or rounding
     the items don't cover become one more line, and savings printed at the end (a multi-buy, a voucher) come off the
     items in proportion. More than 50 lines and the last ones share a line. One line on its own isn't kept as a list. */
  const RCP_REST = 'Other on the receipt';
  function receiptLines(list, amount) {
    let lines = list.filter((x) => x.c > 0).map((x) => ({ c: x.c, name: x.name }));
    const sum = lines.reduce((a, x) => a + x.c, 0);
    if (!lines.length || amount <= 0) return null;
    if (sum < amount) lines.push({ c: amount - sum, name: RCP_REST });
    else if (sum > amount) {
      lines = lines.map((x) => ({ c: Math.floor(x.c * amount / sum), name: x.name }));
      const order = lines.map((x, i) => i).sort((i, j) => lines[j].c - lines[i].c);
      for (let left = amount - lines.reduce((a, x) => a + x.c, 0), k = 0; left > 0; left--, k = (k + 1) % order.length) lines[order[k]].c++;
      lines = lines.filter((x) => x.c > 0);
    }
    if (lines.length > 50) {
      const rest = lines.slice(49);
      lines = lines.slice(0, 49).concat([{ c: rest.reduce((a, x) => a + x.c, 0), name: rest.length + ' more items' }]);
    }
    return lines.length > 1 && lines.reduce((a, x) => a + x.c, 0) === amount ? lines : null;
  }
  /* A discount at the end comes off everything, so each person's own things get their part of it too. */
  function receiptSums(f) {
    const cents = (v) => Math.round(parseFloat(String(v || '').replace(/[^0-9.]/g, '')) * 100) || 0;
    const total = cents(f.total), disc = total > 0 ? cents(f.disc) : 0, payer = f.payer, other = payer === 'a' ? 'b' : 'a', gross = total + disc;
    const sum = (who) => f.items.filter((x) => x.who === who).reduce((a, x) => a + x.c, 0), part = (c) => (disc ? Math.round(disc * c / gross) : 0);
    const mineG = sum(payer), theirsG = sum(other), sharedG = gross - mineG - theirsG, offT = part(theirsG), offM = part(mineG), offS = disc - offT - offM;
    return { total, disc, gross, payer, other, mine: mineG - offM, theirs: theirsG - offT, shared: sharedG - (sharedG > 0 ? offS : 0), offS, offT };
  }
  function receiptSumHtml(f) {
    const s = receiptSums(f), C = cfg();
    if (s.total <= 0) return '<p class="rcp-sum-t">Enter the total.</p>';
    if (s.shared < 0) return '<p class="rcp-sum-t">The things marked as one person\'s add up to more than the total.</p>';
    const parts = [];
    if (s.shared) parts.push('Shared ' + L.fmt(s.shared));
    if (s.theirs) parts.push('Just ' + nm(s.other) + ' ' + L.fmt(s.theirs));
    if (s.mine) parts.push('Just ' + nm(s.payer) + ' ' + L.fmt(s.mine) + ', left out');
    const owes = (s.shared ? L.splitOwed(s.shared, C.splitA, 'r')[s.other] : 0) + s.theirs;
    /* Saying up front what happens when the items and the total don't match, so the list on the day isn't a surprise. */
    const items = f.items.reduce((a, x) => a + x.c, 0), gap = s.gross - items;
    const note = !f.items.length || !gap ? '' : gap > 0 ? 'The items add up to ' + L.fmt(items) + ', so the other ' + L.fmt(gap) + ' (a surcharge, bags or rounding) goes on as one more line.'
      : 'The items add up to ' + L.fmt(items) + ', so the ' + L.fmt(-gap) + ' saved comes off them in proportion.';
    const off = s.disc ? '<p class="muted">' + L.fmt(s.gross) + ' less ' + esc(f.dname) + ' ' + L.fmt(s.disc) + (s.mine || s.theirs ? ', shared out across everything' : '') + '</p>' : '';
    const ask = f.offer && !s.disc ? '<p class="hint rcp-gap">The receipt also shows ' + L.fmt(f.offer) + ' off. If ' + L.fmt(s.total) + ' is from before that, take it off.</p><button class="btn btn-small btn-secondary" data-act="rcpoff">Take ' + L.fmt(f.offer) + ' off</button>' : '';
    return '<p class="rcp-sum-t">' + esc(parts.join(' · ')) + '</p>' + (owes ? '<p class="muted">So ' + esc(nm(s.other)) + ' owes ' + esc(nm(s.payer)) + ' ' + L.fmt(owes) + ' for this one</p>' : '') +
      off + (note ? '<p class="hint rcp-gap">' + esc(note) + '</p>' : '') + ask;
  }
  function rcpOff(f) {
    const n = (v) => Math.round(parseFloat(String(v || '').replace(/[^0-9.]/g, '')) * 100) || 0, before = n(f.total) + (f.discWas || 0), d = n(f.disc);
    if (d >= before) return;
    f.discWas = d; f.total = ((before - d) / 100).toFixed(2);
  }
  const RECEIPT_SLIP = '<svg class="rcp-slip" viewBox="0 0 62 84" aria-hidden="true"><path d="M4 2h54v76l-6.75-4-6.75 4-6.75-4-6.75 4-6.75-4-6.75 4-6.75-4L4 78z" fill="#fff" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M12 14h30M12 24h38M12 32h24M12 40h34M12 48h20M12 60h38" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".35"/></svg>';
  /* A receipt goes where the + sheet was pointed if that was picked by hand, else to the trip on its day. */
  function rcpTrip(f) {
    if (f.tripAuto === undefined) {
      if (S.add && !S.add.tripAuto) { f.trip = tripById(S.add.trip) ? S.add.trip : null; f.tripAuto = false; } else f.tripAuto = true;
    }
    if (f.tripAuto) f.trip = autoTrip(f.date);
    return tripPick({ date: f.date, trip: f.trip, auto: f.tripAuto, act: 'rcptrip' }) + (tripById(f.trip) ? tripNote() : '');
  }
  function receiptDialog(d) {
    const head = '<div class="dlg-head"><h2 id="dlgT">Check the receipt</h2><button class="icon-btn" data-act="dlgclose" aria-label="Close">' + icon('close') + '</button></div>';
    if (d.busy) return head + '<div class="rcp-busy" role="status"><span class="spin" aria-hidden="true"></span><p><strong>Reading the receipt</strong></p><p class="muted">Gemini is reading the shop, the total and each item. It takes a few seconds.</p></div>';
    if (d.err) {
      if (d.fix === 'aitoken') {
        return head + '<p class="err-text" role="alert">' + esc(d.err) + '</p>' + (d.why ? '<p class="hint err-why">Details: ' + esc(d.why) + '</p>' : '') + '<div class="dialog-actions">' +
          '<button class="btn btn-secondary" data-act="rcptype">Type it in</button><button class="btn btn-primary" data-act="aitoken">Set it up</button></div>';
      }
      return head + '<p class="err-text" role="alert">' + esc(d.err) + '</p>' + (d.why ? '<p class="hint err-why">Details: ' + esc(d.why) + '</p>' : '') + '<div class="dialog-actions">' +
        '<label class="btn btn-secondary file-btn">Another photo<input type="file" accept="image/*" data-change="rcpfile" aria-label="Choose another photo of the receipt"></label>' +
        '<button class="btn btn-primary" data-act="rcptype">Type it in</button></div>';
    }
    const f = d.form, s = receiptSums(f), C = cfg(), H = holder(), cats = C.categories.concat(C.categories.indexOf('Other') >= 0 ? [] : ['Other']);
    const who = (x) => (x === 'shared' ? 'Shared' : 'Just ' + nm(x));
    const rows = f.items.map((x, i) => '<li class="rcp-row"><span class="rcp-n">' + esc(x.name) + '</span><span class="rcp-p">' + L.fmt(x.c) + '</span>' +
      '<button class="rcp-who' + (x.who !== 'shared' ? ' own' : '') + '" data-act="rcpitem" data-arg="' + i + '" aria-label="' + esc(x.name) + ': ' + esc(who(x.who)) + '. Tap to change">' + esc(who(x.who)) + '</button></li>').join('');
    const n = (s.shared > 0 ? 1 : 0) + (s.theirs > 0 ? 1 : 0);
    return head + '<div class="rcp-top">' + RECEIPT_SLIP + '<div><p class="k">Read from your photo</p><p class="rcp-total">' + L.fmt(s.total) + '</p><p class="k">' + f.items.length + (f.items.length === 1 ? ' item' : ' items') + '</p></div></div>' +
      '<div class="row2"><label class="field"><span>Shop</span><input class="input" id="rcpShop" maxlength="60" autocomplete="off" data-bind="dialog.form.shop" value="' + esc(f.shop) + '"></label>' +
      '<label class="field"><span>Date</span><input class="input" id="rcpDate" type="date" data-bind="dialog.form.date" data-change="rcpdate" value="' + esc(f.date) + '"></label></div>' +
      '<div class="row2"><label class="field"><span>Total paid</span><input class="input" id="rcpTotal" inputmode="decimal" autocomplete="off" data-bind="dialog.form.total" data-input="rcpsum" value="' + esc(f.total) + '"></label>' +
      '<label class="field"><span>Discount</span><input class="input" id="rcpDisc" inputmode="decimal" autocomplete="off" placeholder="None" data-bind="dialog.form.disc" data-input="rcpdisc" value="' + esc(f.disc) + '"></label></div>' +
      '<label class="field"><span>Category</span><select class="input" id="rcpCat" data-bind="dialog.form.category">' + cats.map((c) => '<option' + (c === f.category ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
      '<div class="seg" role="group" aria-label="Who paid">' + segBtn('rcppaid', 'a', f.payer === 'a', nm('a') + ' paid', 'a') + segBtn('rcppaid', 'b', f.payer === 'b', nm('b') + ' paid', 'b') + '</div>' +
      '<label class="check-row"><input type="checkbox" id="rcpCard" data-bind="dialog.form.onCard"' + (f.onCard ? ' checked' : '') + '> On ' + esc(poss(nm(H))) + ' ' + esc(cardLabel()) + '</label>' +
      rcpTrip(f) +
      (C.budget && !tripById(f.trip) ? '<label class="check-row"><input type="checkbox" id="rcpBudget" data-bind="dialog.form.budget"' + (f.budget !== false ? ' checked' : '') + '> Counts towards our monthly budget</label>' : '') +
      (rows ? '<p class="k rcp-k">Tap anything that\'s just one person\'s</p><ul class="rcp-list">' + rows + '</ul>' : '') +
      '<div class="rcp-sum" id="rcpSum" aria-live="polite">' + receiptSumHtml(f) + '</div>' +
      (d.error ? '<p class="err-text" role="alert">' + esc(d.error) + '</p>' : '') +
      '<div class="dialog-actions"><button class="btn btn-primary" data-act="rcpsave">' + (n === 2 ? 'Add 2 spends' : 'Add the spend') + '</button></div>';
  }
  function saveReceipt() {
    const d = S.dialog, f = d && d.form;
    if (!f) return;
    const s = receiptSums(f), C = cfg(), shop = String(f.shop || '').trim().replace(/\s+/g, ' ').slice(0, 60) || 'Receipt';
    const stop = (m) => { d.error = m; render(); };
    if (s.total <= 0) return stop('Enter the total.');
    if (!ISO_DAY.test(f.date || '')) return stop('Pick the date.');
    if (s.shared < 0) return stop('The things marked as one person\'s add up to more than the total.');
    if (s.shared <= 0 && s.theirs <= 0) return stop('Everything here is just ' + poss(nm(s.payer)) + ', so there\'s nothing to share.');
    const tPick = f.tripAuto === false ? (tripById(f.trip) ? f.trip : null) : autoTrip(f.date);
    const made = [], mk = (amount, off, list, title, splitA) => {
      const full = off ? receiptLines(list, amount + off) : null, cut = full && receiptLines(full, amount), kept = cut && cut.length === full.length;
      const lines = kept ? cut : receiptLines(list, amount);
      made.push(makeEntry({ id: uid('m'), kind: 'expense', source: 'manual', status: 'shared', date: f.date, title, amount, items: lines ? lines.map((x) => x.c) : null,
        notes: lines ? lines.map((x) => x.name) : null, disc: off ? { c: off, name: f.dname, was: kept ? full.map((x) => x.c) : null } : null, payer: s.payer, onCard: !!f.onCard, offBudget: f.budget === false, splitA, category: f.category || 'Other', trip: tPick }));
    };
    if (s.shared > 0) mk(s.shared, s.offS, f.items.filter((x) => x.who === 'shared'), shop, C.splitA);
    if (s.theirs > 0) mk(s.theirs, s.offT, f.items.filter((x) => x.who === s.other), (shop + ', just ' + nm(s.other)).slice(0, 80), s.other === 'a' ? 100 : 0);
    const map = {};
    made.forEach((e) => { map[e.id] = e; });
    putEntries(f.date.slice(0, 7), map).then((ok) => {
      if (!ok) return;
      const tn = tripById(tPick) ? ' to ' + tripById(tPick).name : '';
      toast((made.length === 1 ? 'Saved ' + L.fmt(made[0].amount) + ' from ' + shop : 'Saved ' + made.length + ' spends from ' + shop) + tn);
      spendPop(made, shop);
    });
    S.dialog = null;
    if (S.view === 'add') { const back = (S.add && S.add.from) || 'home'; S.add = null; S.view = back; }
    render();
  }
  const snapReady = () => !S.readOnly && S.mode === 'firebase';
  function snapCard() {
    if (!snapReady()) return '';
    return '<section class="card bold snap"><div class="snap-head"><span class="news-ic" aria-hidden="true">' + icon('camera') + '</span><h2>Capture a receipt</h2></div>' +
      '<p class="muted">The app reads the shop, date, total and every item. You check it, mark anything that\'s just one person\'s, and it adds the spends.</p>' +
      '<label class="btn btn-primary btn-block file-btn">' + icon('camera') + 'Take a photo<input type="file" accept="image/*" capture="environment" data-change="rcpfile" aria-label="Take a photo of a receipt"></label>' +
      '<label class="btn btn-secondary btn-block file-btn" style="margin-top:12px">' + icon('image') + 'Choose from photos<input type="file" accept="image/*" data-change="rcpfile" aria-label="Choose a photo of a receipt"></label>' +
      '<p class="hint" style="margin-top:12px">Receipt photos go to Google\'s Gemini to be read. The app doesn\'t keep them, and nothing else in the app goes to Gemini.' +
      (window.HH_APPCHECK && !aiToken() ? ' An invisible Google reCAPTCHA check confirms it\'s our app, and Google\'s <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Privacy Policy</a> and <a href="https://policies.google.com/terms" target="_blank" rel="noopener">Terms</a> apply.' : '') + '</p>' +
      (S.readOnly ? '' : '<button class="link sm" data-act="aitoken">' + (aiToken() ? 'Receipt reading setup: token saved' : 'Receipt reading setup') + '</button>') + '</section>';
  }

  /* ---------- upload: statements, Splitwise files, and spends to check ---------- */
  function viewUpload() {
    const C = cfg(), H = hasCard() ? holder() : impWho(), hn = nm(H), bank = cardBank(), westpac = hasCard() && bank === 'Westpac';
    const pend = pendingAll().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.createdAt || 0) - (b.createdAt || 0)));
    const groups = {};
    pend.forEach((e) => { (groups[e.date] = groups[e.date] || []).push(e); });
    let out = '<header class="top"><div><button class="back-link" data-act="go" data-arg="settings">' + icon('left') + 'Settings</button><p class="eyebrow">' + (hasCard() ? esc(poss(hn)) + ' ' + esc(cardLabel()) : 'Card statements') + '</p><h1 class="title">Upload</h1></div></header>';
    if (!S.readOnly) cfg().trips.forEach((x) => { out += tripLinesCard(x, 'upload'); });
    out += snapCard();
    if (!S.readOnly) {
      const from = westpac ? 'Westpac' : bank && bank !== 'Other' ? bank : 'your bank';
      out += '<section class="card bold"><h2 style="font-size:21px;margin-bottom:6px">Bring in ' + esc(poss(hn)) + ' card spends</h2>' +
        (hasCard() ? '' : '<fieldset><legend>Whose statement is it?</legend><div class="seg">' + segBtn('impwho', 'a', H === 'a', poss(nm('a')), 'a') + segBtn('impwho', 'b', H === 'b', poss(nm('b')), 'b') + '</div></fieldset>') +
        '<p class="muted" style="margin-bottom:14px">Export a CSV from ' + esc(from) + ', then choose the file here. Anything you\'ve already brought in is skipped, so overlapping dates are fine.</p>' +
        '<label class="btn btn-primary btn-block file-btn">' + (S.importing ? 'Bringing them in' : 'Choose CSV file') +
        '<input type="file" accept=".csv,text/csv,text/plain,application/vnd.ms-excel" data-change="importfile" aria-label="Choose a CSV file from ' + esc(from) + '"' + (S.importing ? ' disabled' : '') + '></label>' +
        (westpac ? '<details><summary>How to export from Westpac</summary><ol>' +
        '<li>Sign in to Westpac Online Banking in a web browser. The app may not offer exports.</li>' +
        '<li>Go to Overview, then Exports and reports.</li>' +
        '<li>Choose Export CSV, pick the ' + esc(cardLabel()) + ' account and the dates.</li>' +
        '<li>Save the file, then choose it here. On a phone it will be in Files or Downloads.</li></ol></details>'
          : '<details><summary>How to get a CSV</summary><ol><li>Sign in to your bank\'s online banking in a web browser. Banking apps often don\'t offer exports.</li>' +
            '<li>Open the card account and look for Export, Download or Statements.</li><li>Pick CSV and the dates, then choose the file here.</li></ol>' +
            '<p class="hint">The file needs a date, a description and an amount for each spend, which most banks\' CSV files have.</p></details>') + '</section>';
    }
    if (!S.readOnly && pilot('splitwise')) {
      out += stagedCard() || swHistoryCard() || ('<section class="card"><h2 style="font-size:19px;margin-bottom:6px">Moving from Splitwise?</h2>' +
        (S.impBad ? '<p class="err-text" style="margin:0 0 8px">The prepared copy of your Splitwise files didn\'t match the originals, so it wasn\'t used. Choose the files here instead.</p>' : '') +
        '<p class="muted" style="margin-bottom:12px">Bring in your Splitwise export and your balance carries over. You can pick more than one file, one per group.</p>' +
        '<label class="btn btn-secondary btn-block file-btn">Choose Splitwise CSV<input type="file" multiple accept=".csv,text/csv,text/plain" data-change="swfiles" aria-label="Choose Splitwise CSV files"></label></section>');
    }
    out += importResultCard();
    if (!S.readOnly) {
      out += '<section class="card"><label class="switch-row"><span>Remember our choice for each shop<span class="hint" style="display:block;font-weight:600">Next import sorts those shops for you</span></span>' +
        '<input type="checkbox" class="switch" role="switch" data-change="remember"' + (C.remember ? ' checked' : '') + '></label></section>';
    }
    const days = Object.keys(groups);
    if (!days.length) {
      out += '<section class="card empty"><h2>Nothing to check</h2><p>When you bring in ' + esc(poss(hn)) + ' statement, new spends land here so you can mark them shared or ' + esc(poss(hn)) + ' own.</p></section>';
      return out;
    }
    out += '<p class="k" style="margin:4px 4px 10px">' + pend.length + ' to check. Shared spends count towards your budget and the balance.</p>';
    days.forEach((d) => {
      const list = groups[d];
      out += '<section class="card"><div class="group-head"><h2>' + esc(L.fmtDay(d)) + ' <span class="muted" style="font-family:var(--body);font-size:16px">' + L.fmt(sumAmt(list)) + '</span></h2>' +
        (S.readOnly || list.length < 2 ? '' : '<button class="btn btn-small btn-secondary" data-act="shareday" data-arg="' + d + '">Share whole day</button>') + '</div>' +
        '<ul class="list">' + list.map((e) => entryRow(e, 'upload')).join('') + '</ul></section>';
    });
    return out;
  }
  function importResultCard() {
    const r = S.importResult;
    if (!r) return '';
    if (r.error) return '<section class="card note-card err" role="alert"><h2>Couldn\'t read that file</h2><p>' + esc(r.error) + '</p><button class="link sm" data-act="dismissimport">Dismiss</button></section>';
    const lines = [];
    lines.push(r.added ? 'Brought in ' + r.added + (r.added === 1 ? ' spend' : ' spends') + (r.from ? ', ' + L.fmtDay(r.from) + (r.to !== r.from ? ' to ' + L.fmtDay(r.to) : '') : '') + '.' : 'No new spends in that file.');
    if (r.auto) lines.push(r.auto + ' sorted by the choices you remembered.');
    if (r.dupes) lines.push(r.dupes + (r.dupes === 1 ? ' looks like a spend' : ' look like spends') + ' you already added by hand, so ' + (r.dupes === 1 ? 'it won\'t' : 'they won\'t') + ' count twice.');
    if (r.dup) lines.push(r.dup + ' already here, skipped.');
    if (r.early) lines.push(r.early + (r.early === 1 ? ' spend' : ' spends') + ' from before ' + L.fmtDay(r.cut) + ' left out' + (r.why === 'splitwise' ? ': your Splitwise history already has them.' : ', as set in Customise.'));
    if (r.skipped) lines.push(r.skipped + (r.skipped === 1 ? ' payment or refund' : ' payments or refunds') + ' left out.');
    if (!r.ok) lines.push('Some spends didn\'t save. Try the same file again.');
    return '<section class="card note-card" role="status"><h2>' + (r.ok ? 'Done' : 'Partly done') + '</h2><ul>' + lines.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul><button class="link sm" data-act="dismissimport">Dismiss</button></section>';
  }
  function readFileText(file) {
    if (file.text) return file.text();
    return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result || '')); fr.onerror = rej; fr.readAsText(file); });
  }
  function importFile(file) {
    if (!file || S.importing) return;
    if (file.size > 5 * 1024 * 1024) { S.importResult = { error: 'That file is bigger than a statement export should be. Export a shorter date range and try again.' }; render(); return; }
    S.importing = true; render();
    readFileText(file).then((text) => {
      const rows = L.parseCSV(text);
      if (L.isSplitwise(rows)) {
        S.importing = false;
        if (!pilot('splitwise')) { S.importResult = { error: 'That\'s a Splitwise export. Bringing in Splitwise history is a pilot feature that isn\'t on for your household yet.' }; render(); return; }
        const g = L.parseSplitwise(rows);
        if (g.error) { S.importResult = { error: g.error }; render(); } else openSplitwise([g], {});
        return;
      }
      const res = L.rowsToSpends(rows);
      if (res.error) { S.importing = false; S.importResult = { error: res.error }; render(); return; }
      const C = cfg(), H = hasCard() ? holder() : impWho(), ids = L.importIds(res.spends);
      const rules = S.rules || {}, rmap = rules.map || {}, rcats = rules.cats || {};
      const pool = matchPool(H);
      const byYm = {};
      let added = 0, auto = 0, dup = 0, dupes = 0, early = 0, from = null, to = null;
      const cut = C.cardFrom;
      res.spends.map((sp, i) => ({ sp, id: ids[i] })).sort((x, y) => (x.sp.date < y.sp.date ? -1 : 1)).forEach(({ sp, id }) => {
        if (S.byId[id]) { dup++; return; }
        if (cut && sp.date < cut) { early++; return; }
        const key = L.merchantKey(sp.desc);
        const rule = C.remember ? rmap[key] : null;
        let status = rule === 'shared' || rule === 'personal' ? rule : 'check';
        let dupOf = null;
        const twin = findTwin(pool, sp);
        if (twin) { status = 'dupe'; dupOf = twin.ref; dupes++; }
        else if (status !== 'check') auto++;
        const cat = C.remember && rcats[key] && C.categories.indexOf(rcats[key]) >= 0 ? rcats[key] : L.guessCategory(sp.desc, C.categories);
        const e = makeEntry({ id, kind: 'expense', source: 'import', status, date: sp.date, title: L.cleanTitle(sp.desc), raw: sp.desc, key, amount: sp.amount, payer: H, onCard: hasCard(), splitA: C.splitA, category: cat, dupOf });
        const ym = sp.date.slice(0, 7);
        (byYm[ym] = byYm[ym] || {})[id] = e;
        added++;
        if (!from || sp.date < from) from = sp.date;
        if (!to || sp.date > to) to = sp.date;
      });
      const months = Object.keys(byYm);
      return Promise.all(months.map((ym) => putEntries(ym, byYm[ym]))).then((oks) => {
        S.importing = false;
        S.importResult = { added, auto, dup, dupes, early, cut, why: C.cardFromWhy, skipped: res.skipped || 0, from, to, ok: oks.every(Boolean) };
        render();
      });
    }).catch(() => {
      S.importing = false; S.importResult = { error: "That file couldn't be opened. Export it again as CSV and try once more." }; render();
    });
  }
  /* Hand-added spends paid on the card, so an import of the same spend isn't counted twice. */
  function matchPool(who) {
    const H = who || holder(), mine = (e) => e.onCard || (!hasCard() && payerOf(e) === H), used = {}, pool = [];
    S.entries.forEach((e) => { if (e.source === 'import' && e.dupOf) used[e.dupOf] = true; });
    S.entries.forEach((e) => {
      if (e.kind !== 'expense' || e.source === 'import' || e.status !== 'shared') return;
      const g = giftOk(e.gift);
      if (g) {
        /* The card part matches its own line. The gift card was most likely bought on the card too, some days before. */
        if (mine(e) && g.bill > g.face) pool.push({ ref: e.id + ':0', amount: g.bill - g.face, date: e.date });
        pool.push({ ref: e.id + ':g', amount: g.face - g.saved, date: e.date, gift: true });
      } else if (e.parts && e.parts.length) {
        e.parts.forEach((p, i) => { if (p.payer === H) pool.push({ ref: e.id + ':' + i, amount: p.amount, date: e.date }); });
      } else if (mine(e)) {
        const amts = e.items && e.items.length > 1 ? e.items : [e.amount];
        amts.forEach((a, i) => pool.push({ ref: e.id + ':' + i, amount: a, date: e.date }));
      }
    });
    return pool.filter((p) => !used[p.ref] && p.amount >= 100);
  }
  function findTwin(pool, sp) {
    let best = null, bestGap = 99;
    pool.forEach((p) => {
      if (p.taken || p.amount !== sp.amount) return;
      if (p.gift) {
        /* A gift card is bought up to two months before it's spent, or a day or two after, on the statement. */
        const gap = sp.date >= p.date ? L.daysBetweenInclusive(p.date, sp.date) - 1 : L.daysBetweenInclusive(sp.date, p.date) - 1;
        if ((sp.date >= p.date ? gap <= 4 : gap <= 60) && gap + 5 < bestGap) { best = p; bestGap = gap + 5; }
        return;
      }
      const gap = Math.abs(L.daysBetweenInclusive(p.date, sp.date) - 1);
      if (sp.date >= p.date && gap <= 4 && gap < bestGap) { best = p; bestGap = gap; }
    });
    if (best) best.taken = true;
    return best;
  }
  function saveRule(key, status, cat) {
    const patch = {};
    if (status) patch.map = { [key]: status };
    if (cat) patch.cats = { [key]: cat };
    return upsert('hh/rules', patch, { map: {}, cats: {} });
  }
  function markEntries(ids, status, learn) {
    const C = cfg(), H = holder(), byYm = {};
    const add = (id) => { const r = S.byId[id]; if (r && r.e) (byYm[r.ym] = byYm[r.ym] || {})[id] = { status, updatedAt: Date.now() }; };
    ids.forEach(add);
    let msg = status === 'shared' ? 'Marked shared' : 'Kept as ' + poss(nm(H));
    if (learn && ids.length === 1) {
      const e = S.byId[ids[0]] && S.byId[ids[0]].e;
      if (e && e.source === 'import' && e.key && C.remember && (e.status === 'check' || e.status === 'personal' || e.status === 'shared')) {
        let more = 0;
        pendingAll().forEach((o) => { if (o.id !== e.id && o.key === e.key) { add(o.id); more++; } });
        saveRule(e.key, status, null);
        const shop = (e.title || '').split(' ')[0] || 'This shop';
        msg = status === 'shared' ? shop + ' will be marked shared from now on' : shop + ' will go to ' + poss(nm(H)) + ' from now on';
        if (more) msg += ' (' + more + ' more done now)';
      }
    }
    const months = Object.keys(byYm);
    if (!months.length) return;
    Promise.all(months.map((ym) => putEntries(ym, byYm[ym]))).then((oks) => { if (oks.every(Boolean)) toast(msg); });
  }

  /* ---------- recap ---------- */
  /* ---------- insights ---------- */
  /* Month: how one budget period went, with its pace against the budget. Year: the months side by side, where the
     money goes and which days are big. One chart look throughout: thin columns with rounded tops on a hairline
     baseline, the picked one darker with its value on a tag, a dashed line for the budget, numbers in a table below. */
  const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const monIdx = (ds) => (L.parseYmd(ds).getDay() + 6) % 7;
  const pIndex = (p) => p.y * 12 + p.m;
  const shortDay = (ds) => { const d = L.parseYmd(ds); return d.getDate() + ' ' + L.MONTHS[d.getMonth()]; };
  const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const byCat = (list) => { const o = {}; list.forEach((e) => { const c = e.category || 'Other'; o[c] = (o[c] || 0) + e.amount; }); return o; };
  const kpi = (label, value, sub, cents, key) => '<div class="kpi"><p class="k">' + esc(label) + '</p><p class="kpi-v"' + (cents != null ? ' data-count="' + cents + '" data-ck="' + esc(key) + '"' : '') + '>' + esc(value) + '</p>' + (sub ? '<p class="kpi-s">' + esc(sub) + '</p>' : '') + '</div>';

  function viewInsights() {
    S.pace = null; S.paceOn = false;
    return '<header class="top"><div>' + (pilot('out') ? '<button class="back-link" data-act="go" data-arg="home">' + icon('left') + 'Home</button>' : '') +
      '<h1 class="title">Insights</h1></div></header>' +
      '<div class="seg ins-mode" role="group" aria-label="Show">' + segBtn('insmode', 'month', S.insMode !== 'year', 'Month') + segBtn('insmode', 'year', S.insMode === 'year', 'Year') + '</div>' +
      (S.insMode === 'year' ? insYearView() : insMonthView());
  }

  function insMonthView() {
    const C = cfg(), t = today(), cur = curPeriod(), p = L.shiftPeriod(cur, S.recapOffset), list = spendsIn(p), total = sumAmt(list), budgetTotal = sumAmt(counted(list));
    const isCurrent = S.recapOffset === 0;
    let out = '<div class="period-nav"><button class="icon-btn" data-act="recapmove" data-arg="-1" aria-label="Previous month">' + icon('left') + '</button>' +
      '<h2>' + esc(L.periodLabel(p, t)) + (isCurrent ? ' so far' : '') + '</h2>' +
      '<button class="icon-btn" data-act="recapmove" data-arg="1" aria-label="Next month"' + (isCurrent ? ' disabled' : '') + '>' + icon('right') + '</button></div>';
    let sticker = '';
    if (C.budget) {
      const diff = C.budget - budgetTotal;
      sticker = diff >= 0 ? '<span class="sticker fern">Under by ' + L.fmtRound(diff) + '</span>' : '<span class="sticker coral">Over by ' + L.fmtRound(-diff) + '</span>';
    }
    // a month in progress is compared with the same stretch of the month before
    const days = L.daysBetweenInclusive(p.start, p.end), elapsed = isCurrent ? Math.min(days, L.daysBetweenInclusive(p.start, t)) : days;
    const prevP = L.shiftPeriod(p, -1), cutEnd = L.addDays(prevP.start, elapsed - 1);
    const prevList = spendsIn({ start: prevP.start, end: isCurrent && cutEnd < prevP.end ? cutEnd : prevP.end }), prevTotal = sumAmt(prevList);
    const prevName = L.periodLabel(prevP, t), ref = isCurrent ? 'this point in ' + prevName : prevName;
    const left = isCurrent ? L.daysBetweenInclusive(t, p.end) : 0, pct = C.budget ? Math.min(100, Math.round(budgetTotal / C.budget * 100)) : 0;
    const gap = total - prevTotal, vsLine = !prevTotal ? '' : Math.abs(gap) < 100 ? 'The same as this time in ' + prevName : L.fmtRound(Math.abs(gap)) + (gap > 0 ? ' more than ' : ' less than ') + (isCurrent ? 'this time in ' + prevName : prevName);
    out += '<section class="hero" id="insHero" aria-label="Spending in ' + esc(L.periodLabel(p, t)) + '"><span class="blob" aria-hidden="true"></span><p class="hero-k">' + (isCurrent ? 'Spent so far' : 'Shared spend') + '</p>' +
      '<p class="hero-v" data-count="' + total + '" data-ck="insm-' + p.start + '">' + L.fmtRound(total) + '</p>' +
      '<p class="hero-sub">' + (C.budget ? (C.budgetSkip.length || budgetTotal !== total ? L.fmtRound(budgetTotal) + ' counts towards the ' + L.fmtRound(C.budget) + ' budget' : 'of a ' + L.fmtRound(C.budget) + ' budget') : list.length + (list.length === 1 ? ' spend' : ' spends')) +
        (isCurrent ? ' · ' + (left === 1 ? 'last day' : left + ' days left') : C.budget ? ' · ' + list.length + (list.length === 1 ? ' spend' : ' spends') : '') + '</p>' +
      (C.budget ? '<div class="meter" role="img" aria-label="' + pct + ' percent of the budget spent"><span style="width:' + pct + '%"></span></div>' : '') +
      (vsLine && list.length ? '<p class="ins-vs">' + esc(vsLine) + '</p>' : '') + (sticker ? '<div class="hero-foot">' + sticker + '</div>' : '') + '</section>';
    if (!list.length) return out + '<section class="card empty"><h2>Nothing shared yet</h2><p>Spends you add or mark shared for ' + esc(L.periodLabel(p, t)) + ' will show up here.</p></section>';

    let vs = 'New', vsSub = 'nothing in ' + prevName;
    if (prevTotal) {
      const pc = Math.round((total - prevTotal) / prevTotal * 100);
      vs = pc === 0 ? 'Same' : (pc > 0 ? '+' : '−') + Math.abs(pc) + '%';
      vsSub = 'vs ' + ref;
    }
    const prevCats = byCat(prevList);
    out += catCard(list, (c, v) => {
      const pv = prevCats[c] || 0;
      if (!pv) return isCurrent ? 'none by this point in ' + prevName : 'none in ' + prevName;
      const d = v - pv;
      if (Math.abs(d) < Math.max(1000, pv * 0.05)) return 'about the same as ' + ref;
      return L.fmtRound(Math.abs(d)) + (d > 0 ? ' more than ' : ' less than ') + ref;
    });
    out += weekdayCard(list, isCurrent);
    out += '<div class="kpis">' + kpi('Per day', L.fmtRound(Math.round(total / elapsed)), isCurrent ? 'so far' : 'on average', Math.round(total / elapsed), 'k-pd-' + p.start) +
      kpi('Spends', String(list.length), 'biggest ' + L.fmtRound(Math.max.apply(null, list.map((e) => e.amount)))) + kpi('Change', vs, vsSub) + '</div>';
    out += paceCard(p, C.budget ? counted(list) : list, isCurrent, C.budget, days, elapsed);

    out += whoPaidCard(list) + placesCard(list) + rentSummary(p) + pointsCard(list) + giftSavedCard();
    const byDay = {};
    list.forEach((e) => { byDay[e.date] = (byDay[e.date] || 0) + e.amount; });
    const top = Object.keys(byDay).sort((a, b) => byDay[b] - byDay[a])[0];
    if (top) out += '<button class="card row-card" data-act="pickday" data-arg="' + top + '"><span><span class="k">Biggest day</span><span class="row-t">' + esc(L.fmtDay(top)) + ', ' + L.fmt(byDay[top]) + '</span></span>' + icon('arrow') + '</button>';
    return out;
  }

  /* Running total through the period against an even pace to the budget, with where today's pace ends up. */
  function paceCard(p, list, isCurrent, budget, days, elapsed) {
    const byDay = new Array(days).fill(0);
    list.forEach((e) => { const i = L.daysBetweenInclusive(p.start, e.date) - 1; if (i >= 0 && i < days) byDay[i] += e.amount; });
    const cum = [], dates = [];
    let s = 0;
    for (let i = 0; i < elapsed; i++) { s += byDay[i]; cum.push(s); dates.push(L.addDays(p.start, i)); }
    const proj = isCurrent && elapsed >= 3 && elapsed < days ? Math.round(s / elapsed * days) : null;
    const W = 320, Hh = 176, x0 = 4, x1 = 316, yb = 150, yt = 24;
    const yMax = Math.max(budget || 0, s, proj || 0, 100) * 1.1;
    const X = (k) => x0 + k / days * (x1 - x0), Y = (v) => yb - v / yMax * (yb - yt), f = (n) => n.toFixed(1);
    const px = cum.map((v, i) => X(i + 1)), py = cum.map((v) => Y(v)), lx = px[px.length - 1], ly = py[py.length - 1];
    let def;
    if (isCurrent) {
      def = '<strong>' + L.fmt(s) + '</strong> so far';
      if (proj != null) def += ', on track for about ' + L.fmtRound(proj) + (budget ? (proj > budget ? ', ' + L.fmtRound(proj - budget) + ' over budget' : ', inside the budget') : '');
    } else {
      def = 'Finished at <strong>' + L.fmt(s) + '</strong>' + (budget ? ', ' + (s <= budget ? L.fmtRound(budget - s) + ' under budget' : L.fmtRound(s - budget) + ' over budget') : '');
    }
    S.pace = { W, x0, x1, days, px, py, cum, byDay: byDay.slice(0, elapsed), dates, def };
    const line = 'M' + f(X(0)) + ' ' + yb + px.map((x, i) => ' L' + f(x) + ' ' + f(py[i])).join('');
    let svg = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" aria-hidden="true"><line class="pc-base" x1="' + x0 + '" y1="' + yb + '" x2="' + x1 + '" y2="' + yb + '"/>';
    if (budget) {
      svg += '<line class="pc-budget" x1="' + f(X(0)) + '" y1="' + yb + '" x2="' + f(X(days)) + '" y2="' + f(Y(budget)) + '"/>';
    }
    svg += '<path class="pc-area" d="' + line + ' L' + f(lx) + ' ' + yb + ' Z"/><path class="pc-line" pathLength="1" d="' + line + '"/>';
    if (proj != null) svg += '<line class="pc-proj" x1="' + f(lx) + '" y1="' + f(ly) + '" x2="' + f(X(days)) + '" y2="' + f(Y(proj)) + '"/>';
    svg += '<circle class="pc-dot" cx="' + f(lx) + '" cy="' + f(ly) + '" r="4.5"/>' +
      '<line class="pc-hair" id="pcHair" x1="0" y1="' + (yt - 8) + '" x2="0" y2="' + yb + '" visibility="hidden"/><circle class="pc-dot" id="pcHairDot" cx="0" cy="0" r="4.5" visibility="hidden"/>' +
      '<text class="pc-t" x="' + x0 + '" y="' + (Hh - 6) + '">' + esc(shortDay(p.start)) + '</text><text class="pc-t" x="' + x1 + '" y="' + (Hh - 6) + '" text-anchor="end">' + esc(shortDay(p.end)) + '</text></svg>';
    const rows = [];
    for (let i = 0; i < elapsed; i++) if (byDay[i]) rows.push([L.fmtDay(dates[i]), L.fmt(byDay[i]), L.fmt(cum[i])]);
    return '<section class="card"><div class="card-head"><h2>' + (isCurrent ? 'Pace' : 'How it built up') + '</h2></div>' +
      '<p class="pc-read" id="paceRead">' + def + '</p><div class="pace">' + svg + '</div>' +
      ((budget || proj != null) ? '<div class="keys"><p class="cols-key"><span class="cols-key-s" aria-hidden="true"></span>' + (isCurrent ? 'Spent so far' : 'Spent') + '</p>' + (budget ? '<p class="cols-key"><span class="cols-key-l" aria-hidden="true"></span>Even pace to the ' + esc(L.fmtRound(budget)) + ' budget</p>' : '') +
        (proj != null ? '<p class="cols-key"><span class="cols-key-d" aria-hidden="true"></span>Where this pace ends up</p>' : '') + '</div>' : '') +
      '<p class="hint">Touch the chart to see any day.</p>' +
      tableView(['Day', 'Spent', 'Running total'], rows) + '</section>';
  }
  function paceAt(ev) {
    const P = S.pace, box = P && ev.target && ev.target.closest ? ev.target.closest('.pace') : null;
    if (!box) return false;
    const svg = box.querySelector('svg'), r = svg && svg.getBoundingClientRect();
    if (!r || !r.width || !P.cum.length) return false;
    const fx = (ev.clientX - r.left) / r.width * P.W;
    const k = Math.max(1, Math.min(P.cum.length, Math.round((fx - P.x0) / (P.x1 - P.x0) * P.days)));
    const hair = document.getElementById('pcHair'), dot = document.getElementById('pcHairDot'), read = document.getElementById('paceRead');
    if (!hair || !dot || !read) return false;
    const x = P.px[k - 1].toFixed(1);
    hair.setAttribute('x1', x); hair.setAttribute('x2', x); hair.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', x); dot.setAttribute('cy', P.py[k - 1].toFixed(1)); dot.setAttribute('visibility', 'visible');
    read.innerHTML = '<strong>' + L.fmt(P.cum[k - 1]) + '</strong> by ' + esc(L.fmtDay(P.dates[k - 1])) + ' · ' + (P.byDay[k - 1] ? L.fmt(P.byDay[k - 1]) + ' that day' : 'nothing that day');
    return true;
  }
  function paceReset() {
    S.paceOn = false;
    if (!S.pace) return;
    ['pcHair', 'pcHairDot'].forEach((id) => { const el = document.getElementById(id); if (el) el.setAttribute('visibility', 'hidden'); });
    const read = document.getElementById('paceRead');
    if (read) read.innerHTML = S.pace.def;
  }

  /* The year Insights is showing, or any year asked for (Our year uses the same sums). */
  function insYearData(yr) {
    const t = today(), y = yr != null ? Number(yr) : Number(t.slice(0, 4)) + S.insYearOff;
    let p0 = L.periodFor(y + '-01-01', cfg().resetDay);
    if (p0.start < y + '-01-01') p0 = L.shiftPeriod(p0, 1);
    const ps = [];
    for (let i = 0; i < 12; i++) ps.push(L.shiftPeriod(p0, i));
    const months = ps.map((p, i) => {
      const future = p.start > t, list = future ? [] : spendsIn(p);
      return { i, p, future, current: L.inPeriod(t, p), total: sumAmt(list), towards: sumAmt(counted(list)), n: list.length };
    });
    const range = { start: ps[0].start, end: ps[11].end };
    return { y, ps, months, range, list: spendsIn(range) };
  }
  function insSelMonth(Y) {
    const m = S.insSel != null ? Y.months[S.insSel] : null;
    if (m && !m.future) return m.i;
    const cur = Y.months.filter((x) => x.current)[0];
    if (cur) return cur.i;
    for (let i = 11; i >= 0; i--) if (!Y.months[i].future && Y.months[i].n) return i;
    return 0;
  }
  function insYearView() {
    const C = cfg(), t = today(), Y = insYearData(), curYear = S.insYearOff === 0;
    const firstDate = S.entries.reduce((m, e) => (e.date < m ? e.date : m), t);
    let out = '<div class="period-nav"><button class="icon-btn" data-act="insyear" data-arg="-1" aria-label="Previous year"' + (Y.y > Number(firstDate.slice(0, 4)) ? '' : ' disabled') + '>' + icon('left') + '</button>' +
      '<h2>' + Y.y + (curYear ? ' so far' : '') + '</h2>' +
      '<button class="icon-btn" data-act="insyear" data-arg="1" aria-label="Next year"' + (curYear ? ' disabled' : '') + '>' + icon('right') + '</button></div>';
    const list = Y.list, total = sumAmt(list), started = Y.months.filter((m) => !m.future), done = started.filter((m) => !m.current);
    out += '<section class="hero"><span class="blob" aria-hidden="true"></span><p class="hero-k">Shared spend</p><p class="hero-v" data-count="' + total + '" data-ck="insy-' + Y.y + '">' + L.fmtRound(total) + '</p>' +
      '<p class="hero-sub">' + list.length + (list.length === 1 ? ' spend' : ' spends') + ' in ' + Y.y + (curYear ? ' so far' : '') + '</p></section>';
    if (!list.length) return out + '<section class="card empty"><h2>Nothing shared yet</h2><p>Spends from ' + Y.y + ' will show up here.</p></section>';
    if (Y.range.end < t || (curYear && t.slice(5, 7) === '12')) out += storyCard(Y.y, false, Y.range.end >= t);
    const basis = done.length ? done : started, avgM = Math.round(basis.reduce((a, m) => a + m.total, 0) / basis.length), useB = C.budget > 0;
    let k2;
    if (useB && done.length) {
      const under = done.filter((m) => m.towards <= C.budget).length;
      k2 = kpi('Under budget', under + ' of ' + done.length, done.length === 1 ? 'month' : 'months');
    } else {
      const bm = started.slice().sort((a, b) => b.total - a.total)[0];
      k2 = kpi('Biggest month', L.fmtRound(bm.total), L.MONTHS_FULL[bm.p.m]);
    }
    out += '<div class="kpis">' + kpi('Per month', L.fmtRound(avgM), done.length ? 'on average' : 'so far', avgM, 'k-pm-' + Y.y) + k2 + kpi('Typical spend', L.fmtRound(Math.round(total / list.length)), 'on average', Math.round(total / list.length), 'k-ts-' + Y.y) + '</div>';
    const markedY = useB && L.budgetTotals(list, C.budgetSkip).markedN > 0;
    const rows = started.map((m) => [L.periodLabel(m.p, t) + (m.current ? ' so far' : ''), L.fmt(m.total),
      useB ? (C.budget - m.towards >= 0 ? L.fmtRound(C.budget - m.towards) + ' under' : L.fmtRound(m.towards - C.budget) + ' over') : String(m.n)]);
    out += '<section class="card"><div class="card-head"><h2>Month by month</h2></div>' +
      (useB && (C.budgetSkip.length || markedY) ? '<p class="hint" style="margin:-6px 0 0">Bars show what counts towards the budget, so they leave out ' +
        esc(listNames(C.budgetSkip.concat(markedY ? ['spends marked not in it'] : []))) + '.</p>' : '') +
      monthsChart(Y) + tableView(['Month', 'Shared spend', useB ? 'Vs budget' : 'Spends'], rows) + '</section>';
    out += catCard(list, (c, v) => L.fmtRound(Math.round(v / started.length)) + ' a month on average');
    const w = weekdayStats(list, Y.range), all = w.days ? sumAmt(list) / w.days : 0, top = w.avg.indexOf(Math.max.apply(null, w.avg));
    const lead = all && w.avg[top] >= all * 1.25 ? WEEK[top] + 's are your big day, at about ' + (Math.round(w.avg[top] / all * 10) / 10) + ' times an average day.' : 'Spending is spread fairly evenly across the week.';
    out += '<section class="card"><div class="card-head"><h2>Days of the week</h2></div><p class="muted">' + esc(lead) + '</p>' + daysChart(list, Y.range) +
      tableView(['Day', 'Average', 'Total'], WEEK.map((d, i) => [d, L.fmt(w.avg[i]), L.fmt(w.tot[i])])) + '</section>';
    return out + whoPaidCard(list) + placesCard(list) + rentSummary(Y.range) + pointsCard(list);
  }

  /* Columns: one series, the picked column darker with its value on a tag, an optional dashed reference line. */
  function colsHtml(o) {
    const n = o.items.length, H = (v) => Math.max(0, Math.min(100, v / o.yMax * 100)).toFixed(1);
    let h = '<div class="cols" id="' + o.id + '" style="--n:' + n + '"><div class="cols-plot" role="group" aria-label="' + esc(o.label) + '">';
    if (o.ref) h += '<span class="cols-ref" style="bottom:' + H(o.ref) + '%" aria-hidden="true"></span>';
    o.items.forEach((it, i) => {
      if (it.off) { h += '<span class="col off" aria-hidden="true"></span>'; return; }
      const on = i === o.sel, hh = H(it.v);
      h += '<button type="button" class="col' + (on ? ' on' : '') + '" style="--ci:' + i + '" data-act="' + o.act + '" data-arg="' + i + '" aria-pressed="' + on + '" aria-label="' + esc(it.aria || it.name + ', ' + L.fmt(it.v)) + '">' +
        '<span class="col-fill" style="height:' + hh + '%"></span>' +
        (on ? '<span class="col-tip' + (i === 0 ? ' l' : i === n - 1 ? ' r' : '') + '" style="bottom:' + hh + '%">' + esc(L.fmtRound(it.v)) + '</span>' : '') + '</button>';
    });
    h += '</div><div class="cols-x" aria-hidden="true">' + o.items.map((it, i) => '<span' + (i === o.sel ? ' class="on"' : '') + '>' + esc(it.x) + '</span>').join('') + '</div>';
    if (o.ref) h += '<p class="cols-key"><span class="cols-key-l" aria-hidden="true"></span>' + esc(o.refLabel) + '</p>';
    return h + '<p class="cols-cap">' + o.cap + '</p></div>';
  }
  function monthsChart(Y) {
    const C = cfg(), t = today(), useB = C.budget > 0, sel = insSelMonth(Y), m = Y.months[sel], v = (x) => (useB ? x.towards : x.total);
    const started = Y.months.filter((x) => !x.future), avg = started.length ? Math.round(started.reduce((a, x) => a + v(x), 0) / started.length) : 0;
    const ref = useB ? C.budget : avg, yMax = Math.max.apply(null, [ref, 100].concat(Y.months.map(v))) * 1.12;
    let cap = '<strong>' + esc(L.periodLabel(m.p, t) + (m.current ? ' so far' : '')) + '</strong>: ' + L.fmt(m.total) + ' across ' + m.n + (m.n === 1 ? ' spend' : ' spends');
    if (useB) { const d = C.budget - m.towards; cap += ', ' + (d >= 0 ? L.fmtRound(d) + (m.current ? ' left' : ' under budget') : L.fmtRound(-d) + ' over budget'); }
    cap += '. <button class="link sm" data-act="insopen" data-arg="' + sel + '">Open ' + esc(m.p.r === 1 ? L.MONTHS_FULL[m.p.m] : 'this month') + '</button>';
    return colsHtml({ id: 'insMonths', act: 'insbar', label: 'Shared spend by month', sel, yMax, ref, refLabel: (useB ? 'Budget ' : 'Average ') + L.fmtRound(ref), cap,
      items: Y.months.map((x) => ({ x: L.MONTHS[x.p.m].charAt(0), name: L.periodLabel(x.p, t), v: v(x), off: x.future })) });
  }
  function weekdayStats(list, range) {
    const t = today(), first = list.reduce((m, e) => (e.date < m ? e.date : m), range.end);
    const from = first > range.start ? first : range.start, to = range.end < t ? range.end : t;
    const occ = [0, 0, 0, 0, 0, 0, 0], tot = [0, 0, 0, 0, 0, 0, 0];
    for (let d = from, g = 0; d <= to && g < 400; d = L.addDays(d, 1), g++) occ[monIdx(d)]++;
    list.forEach((e) => { tot[monIdx(e.date)] += e.amount; });
    return { occ, tot, avg: tot.map((v, i) => (occ[i] ? Math.round(v / occ[i]) : 0)), days: occ.reduce((a, b) => a + b, 0) };
  }
  function daysChart(list, range) {
    const w = weekdayStats(list, range), all = w.days ? Math.round(sumAmt(list) / w.days) : 0;
    const top = w.avg.indexOf(Math.max.apply(null, w.avg)), sel = S.insDay != null ? S.insDay : top;
    const cap = '<strong>' + WEEK[sel] + 's</strong>: ' + L.fmt(w.avg[sel]) + ' on average, ' + L.fmt(w.tot[sel]) + ' over ' + w.occ[sel] + ' ' + WEEK[sel] + (w.occ[sel] === 1 ? '' : 's') + '.';
    return colsHtml({ id: 'insDays', act: 'insday', label: 'Average spend by day of the week', sel, yMax: Math.max.apply(null, [all, 100].concat(w.avg)) * 1.15, ref: all, refLabel: 'Average day ' + L.fmtRound(all), cap,
      items: WEEK.map((d, i) => ({ x: d.charAt(0), aria: d + ', ' + L.fmt(w.avg[i]) + ' on average', v: w.avg[i] })) });
  }
  /* Picking a column redraws just that chart, keeping focus on the column for keyboard use. */
  function insPick(kind, i) {
    const id = kind === 'm' ? 'insMonths' : 'insDays', box = document.getElementById(id);
    if ((kind === 'm' ? S.insSel : S.insDay) === i && box && box.querySelector('.col.on[data-arg="' + i + '"]')) return;
    if (kind === 'm') S.insSel = i; else S.insDay = i;
    if (!box) return;
    const had = box.contains(document.activeElement), Y = insYearData();
    box.outerHTML = kind === 'm' ? monthsChart(Y) : daysChart(Y.list, Y.range);
    if (had) { const b = document.querySelector('#' + id + ' [data-arg="' + i + '"]'); if (b) b.focus({ preventScroll: true }); }
  }
  function tableView(head, rows) {
    return '<details class="tv"><summary>Show the numbers</summary><table><thead><tr>' + head.map((h, i) => '<th scope="col"' + (i ? ' class="n"' : '') + '>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map((r) => '<tr>' + r.map((c, i) => (i ? '<td class="n">' + esc(c) + '</td>' : '<th scope="row">' + esc(c) + '</th>')).join('') + '</tr>').join('') + '</tbody></table></details>';
  }
  /* Where it went: each category as a bar against the biggest, in the scheme's four colours in turn. Tap one to see
     what's in it. */
  const INS_COLS = ['var(--marigold)', 'var(--fern)', 'var(--coral)', 'var(--cobalt)'];
  function catCard(list, noteFn) {
    const total = sumAmt(list) || 1, cats = byCat(list), keys = Object.keys(cats).sort((a, b) => cats[b] - cats[a]), cmax = cats[keys[0]] || 1;
    return '<section class="card ins-cats"><div class="card-head"><h2>Where it went</h2></div><p class="hint" style="margin:-8px 0 10px">Tap one to see what\'s in it.</p>' + keys.map((c, i) => {
      const note = noteFn ? noteFn(c, cats[c]) : '', pc = Math.round(cats[c] / total * 100);
      return '<button type="button" class="hbar hbar-btn ins-row" data-act="inscat" data-arg="' + esc(c) + '" aria-label="' + esc(c + ', ' + L.fmt(cats[c]) + ', ' + pc + ' percent' + (note ? ', ' + note : '')) + '">' +
        '<span class="ins-row-n">' + esc(c) + '</span><span class="ins-row-bar" aria-hidden="true"><i class="hbar-fill" style="width:' + Math.max(2, Math.round(cats[c] / cmax * 100)) + '%;background:' + INS_COLS[i % 4] + '"></i></span>' +
        '<span class="ins-row-a">' + L.fmtRound(cats[c]) + '</span>' + (note ? '<span class="hbar-note">' + esc(note) + '</span>' : '') + '</button>';
    }).join('') + '</section>';
  }
  /* Which day of the week the money goes on, Monday to Sunday, the biggest in the second colour. */
  const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  function weekdayCard(list, isCurrent) {
    const sums = [0, 0, 0, 0, 0, 0, 0];
    list.forEach((e) => { sums[(L.parseYmd(e.date).getDay() + 6) % 7] += e.amount; });
    const max = Math.max.apply(null, sums);
    if (!max) return '';
    const top = sums.indexOf(max);
    return '<section class="card ins-week"><div class="card-head"><h2>By day of the week</h2></div>' +
      '<div class="wk-bars" role="img" aria-label="' + esc('Spend by day of the week: ' + WEEKDAYS[top] + ' is the biggest, ' + L.fmtRound(max)) + '">' + sums.map((v, i) =>
        '<div class="wk-col"><div class="wk-track"><div class="wk-bar' + (i === top ? ' top' : v ? '' : ' zero') + '" style="height:' + (v ? Math.max(6, Math.round(v / max * 100)) : 0) + '%"></div></div><span>' + WEEKDAYS[i].slice(0, 3) + '</span></div>').join('') + '</div>' +
      '<p class="wk-read">' + WEEKDAYS[top] + 's are your biggest day: <strong>' + L.fmtRound(max) + '</strong>' + (isCurrent ? ' so far' : '') + '.</p>' +
      tableView(['Day', 'Spent'], sums.map((v, i) => [WEEKDAYS[i], L.fmt(v)])) + '</section>';
  }
  /* What the Insights screen is showing right now: this month, another month, or a year. */
  function insContext() {
    const t = today();
    if (S.insMode === 'year') { const Y = insYearData(); return { label: Y.y + (S.insYearOff === 0 ? ' so far' : ''), list: Y.list }; }
    const p = L.shiftPeriod(curPeriod(), S.recapOffset);
    return { label: L.periodLabel(p, t) + (S.recapOffset === 0 ? ' so far' : ''), list: spendsIn(p) };
  }
  function insCatDialog(d) {
    const ctx = insContext(), C = cfg();
    const items = ctx.list.filter((e) => (e.category || 'Other') === d.cat).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.amount - a.amount));
    const total = sumAmt(items), g = {};
    items.forEach((e) => { const k = String(e.title || 'Spend').trim().toLowerCase().replace(/\s+/g, ' '); const x = g[k] || (g[k] = { name: cap1(String(e.title || 'Spend').trim()), n: 0, total: 0 }); x.n++; x.total += e.amount; });
    const groups = Object.keys(g).map((k) => g[k]).sort((a, b) => b.total - a.total).slice(0, 5);
    const cats = C.categories.concat(C.categories.indexOf('Other') >= 0 ? [] : ['Other']).filter((c) => c !== d.cat);
    let h = '<p class="eyebrow">' + esc(ctx.label) + '</p><h2 id="dlgT">' + esc(d.cat) + '</h2>' +
      '<p class="muted">' + L.fmt(total) + ' across ' + items.length + (items.length === 1 ? ' spend' : ' spends') + '.</p>';
    if (!items.length) return h + '<div class="dialog-actions"><button class="btn btn-primary" data-act="dlgclose">Done</button></div>';
    if (groups.length > 1) {
      h += '<h3 class="sub-h">Most of it</h3><ul class="places">' + groups.map((x) => '<li class="place"><span class="place-n">' + esc(x.name) + '</span><span class="place-c">' + (x.n === 1 ? 'once' : x.n + ' times') + '</span><span class="place-t">' + L.fmt(x.total) + '</span></li>').join('') + '</ul>';
    }
    h += '<h3 class="sub-h">Every spend</h3>' + (S.readOnly ? '' : '<p class="hint" style="margin:-4px 0 6px">Tap one to move it to another category.</p>') + '<ul class="cat-list">' + items.slice(0, 300).map((e) =>
      '<li><button type="button" class="cat-row" data-act="inscatopen" data-arg="' + esc(e.id) + '"' + (S.readOnly ? ' disabled' : '') + ' aria-expanded="' + (d.open === e.id) + '"><span class="cr-d">' + esc(shortDay(e.date)) + '</span><span class="cr-t">' + esc(e.title || 'Spend') + (e.offBudget && C.budget ? '<span class="cr-nb">Not in budget</span>' : '') + '</span><span class="cr-a">' + L.fmt(e.amount) + '</span></button>' +
      (d.open === e.id ? '<div class="chips cat-move">' + cats.map((c) => '<button type="button" class="chip" data-act="inscatset" data-arg="' + esc(e.id + '|' + c) + '">' + esc(c) + '</button>').join('') + '</div>' : '') + '</li>').join('') + '</ul>' +
      '<div class="dialog-actions"><button class="btn btn-primary" data-act="dlgclose">Done</button></div>';
    return h;
  }
  function paidBy(list) {
    const paid = { a: 0, b: 0 };
    list.forEach((e) => { paid.a += (e.paid && e.paid.a) || 0; paid.b += (e.paid && e.paid.b) || 0; });
    return paid;
  }
  function whoPaidCard(list) {
    const C = cfg(), paid = paidBy(list);
    const pmax = Math.max(1, paid.a, paid.b), sum = paid.a + paid.b || 1;
    return '<section class="card"><div class="card-head"><h2>Who paid</h2></div>' + ['a', 'b'].map((x) => '<div class="hbar"><div class="hbar-top"><span>' + esc(nm(x)) + '</span><span>' + L.fmt(paid[x]) + ' <span class="muted">' + Math.round(paid[x] / sum * 100) + '%</span></span></div>' +
      '<div class="hbar-track" aria-hidden="true"><span class="hbar-fill" style="width:' + Math.max(paid[x] ? 2 : 0, Math.round(paid[x] / pmax * 100)) + '%;background:' + colOf(x).main + '"></span></div></div>').join('') +
      '<p class="hint">Each of you owes ' + C.splitA + '/' + (100 - C.splitA) + ' unless you set a custom split. The balance on Home keeps track.</p></section>';
  }
  /* Places you keep going back to: names seen at least twice, most visits first. */
  function topPlaces(list) {
    const g = {};
    list.forEach((e) => {
      const name = String(e.title || '').trim();
      if (!name) return;
      const k = name.toLowerCase().replace(/\s+/g, ' '), x = g[k] || (g[k] = { name, count: 0, total: 0, last: '' });
      x.count++; x.total += e.amount;
      if (e.date >= x.last) { x.last = e.date; x.name = name; }
    });
    return Object.keys(g).map((k) => g[k]).filter((x) => x.count >= 2).sort((a, b) => b.count - a.count || b.total - a.total).slice(0, 5);
  }
  function placesCard(list) {
    const top = topPlaces(list);
    if (!top.length) return '';
    return '<section class="card"><div class="card-head"><h2>Where you go most</h2></div><ul class="places">' + top.map((x) =>
      '<li class="place"><span class="place-n">' + esc(cap1(x.name)) + '</span><span class="place-c">' + x.count + ' times</span><span class="place-t">' + L.fmt(x.total) + '</span></li>').join('') + '</ul></section>';
  }
  function rentSummary(range) {
    const rentIn = S.entries.filter((e) => e.kind === 'rent' && L.inPeriod(e.date, range));
    if (!rentIn.length) return '';
    const rf = payerOf(rentIn[rentIn.length - 1]) === 'a' ? 'a' : 'b';
    return '<section class="card"><div class="card-head"><h2>Rent</h2><span class="amt">' + L.fmt(sumAmt(rentIn)) + '</span></div><p class="muted">' + esc(nm(rf)) + ' to ' + esc(nm(other(rf))) + '. It\'s in the balance on Home, not in shared spend.</p></section>';
  }
  /* What went on the shared card, and the points it's likely to have earned (null when the card's earn rate isn't set). */
  function cardPoints(list) {
    const cardList = list.filter((e) => e.onCard);
    return { cardList, onCard: sumAmt(cardList), est: L.estimatePoints(cardList, cfg().card) };
  }
  function pointsCard(list) {
    if (!hasCard()) return '';
    const C = cfg(), H = holder(), cp = cardPoints(list), onCard = cp.onCard, est = cp.est;
    let out = '<section class="card"><div class="card-head"><h2>' + esc(programLabel()) + ' points</h2></div>';
    if (C.card.pointsBal != null && C.card.pointsAsOf) {
      // every card spend earns, shared or not, so the running balance counts all of them since the statement date
      const since = S.entries.filter((e) => e.kind === 'expense' && e.onCard && e.date > C.card.pointsAsOf && e.date <= today());
      const e2 = L.estimatePoints(since, C.card), add = e2 ? e2.velocity : 0;
      out += '<div class="stat"><span class="muted" style="font-weight:700">Balance now, about</span><span class="big">' + (C.card.pointsBal + add).toLocaleString('en-AU') + '</span></div>' +
        '<p class="hint" style="margin-bottom:14px">' + C.card.pointsBal.toLocaleString('en-AU') + ' on ' + esc(dateY(C.card.pointsAsOf)) +
        (e2 ? (add ? ', plus about ' + add.toLocaleString('en-AU') + ' from ' + since.length + (since.length === 1 ? ' card spend' : ' card spends') + ' since.' : '. No card spends brought in since then yet.') : '. Pick how the card earns in Customise to keep it going.') + '</p>';
    }
    if (est) {
      const kinds = [];
      if (est.byType.everyday) kinds.push(L.fmt(est.byType.everyday) + ' at supermarkets, petrol and utilities');
      if (est.byType.other) kinds.push(L.fmt(est.byType.other) + ' on everything else');
      if (est.byType.intl) kinds.push(L.fmt(est.byType.intl) + ' overseas');
      out += '<div class="stat"><span class="muted" style="font-weight:700">' + L.fmt(onCard) + ' on ' + esc(poss(nm(H))) + ' card</span><span class="big">' + est.velocity.toLocaleString('en-AU') + '</span></div>' +
        (C.card.earns === 'altitude' ? '<p class="hint">From ' + est.points.toLocaleString('en-AU') + ' Altitude Points, at ' + est.ratio + ' to 1 Velocity Point.</p>' : '') +
        (kinds.length ? '<p class="hint">' + esc(listNames(kinds)) + '.</p>' : '') +
        '<p class="hint">' + (L.CARD_PRESETS[C.card.earns] ? 'An estimate from Westpac\'s published rates.' : 'An estimate at ' + C.card.rate + ' points per $1.') + ' Only spends marked as on the card count, so Splitwise history isn\'t included.</p>';
    } else {
      out += '<p class="muted" style="margin-bottom:8px">' + L.fmt(onCard) + ' of shared spend went on ' + esc(poss(nm(H))) + ' ' + esc(cardLabel()) + '.</p>' +
        '<button class="link" data-act="go" data-arg="custom">Pick how the card earns points</button>';
    }
    return out + '</section>';
  }

  /* ---------- our year ---------- */
  /* A finished year told a slide at a time, like a story: tap the right two-thirds of the screen to go on, the left
     third to go back, or swipe. Every number comes from the same sums as Insights' Year view, and a slide with nothing
     to say is left out. It stays in the app: nothing to share or save. Each slide wears one of the saved scheme's four
     person colours (never Christmas, as the story is a January thing), with that colour's own ink for the words. */
  const ST_COLS = ['cobalt', 'coral', 'marigold', 'fern'];
  /* Confetti: left %, top in vh, size, shape, turn. */
  const ST_BITS = [[7, 9, 16, 'dot', 0], [21, 15, 26, 'pill', 28], [37, 8, 14, 'sq', 18], [52, 17, 18, 'dot', 0], [66, 11, 30, 'pill', -24],
    [86, 16, 14, 'sq', 42], [12, 21, 12, 'dot', 0], [80, 22, 20, 'dot', 0], [31, 22, 16, 'sq', -14], [57, 21, 24, 'pill', 64]];
  const storyPeople = () => { const k = cfg().scheme; return (SCHEMES[k] && k !== 'xmas' && k.indexOf('trip-') !== 0 ? SCHEMES[k] : SCHEMES.warm).people; };
  function storyCard(y, home, soFar) {
    return '<button class="card row-card ys-card' + (home ? ' ys-home' : '') + '" data-act="yearstory" data-arg="' + y + '"><span class="row-lead"><span class="ys-card-ic" aria-hidden="true">' + icon('star') + '</span><span>' +
      '<span class="row-t">' + (soFar ? 'Our ' + y + ' so far' : home ? 'Our ' + y + ' is ready' : 'Our ' + y) + '</span><span class="k">' + (home ? 'Your year together, one tap at a time' : 'Your year in review') + '</span></span></span>' + icon('arrow') + '</button>';
  }
  function storySlides(y) {
    const Y = insYearData(y), list = Y.list, total = sumAmt(list), C = cfg(), out = [];
    if (!list.length) return out;
    out.push({ k: 'cover', kick: nm('a') + ' and ' + nm('b'), title: 'Our ' + Y.y, big: L.fmtRound(total), sub: 'shared across ' + list.length + (list.length === 1 ? ' spend' : ' spends'),
      hint: 'Tap to see your year' });
    // the biggest month, as Insights' Biggest month works it out, with all twelve in a strip
    const bm = Y.months.filter((m) => !m.future).sort((a, b) => b.total - a.total)[0];
    if (bm && bm.total > 0) {
      const mx = Math.max.apply(null, Y.months.map((m) => m.total));
      out.push({ k: 'month', kick: 'Your biggest month', title: L.MONTHS_FULL[bm.p.m], big: L.fmtRound(bm.total), sub: 'across ' + bm.n + (bm.n === 1 ? ' spend' : ' spends'),
        extra: '<div class="ys-strip" aria-hidden="true">' + Y.months.map((m) => '<span class="ys-sb' + (m === bm ? ' on' : '') + '"><span class="ys-tr"><i style="height:' +
          (m.total ? Math.max(6, Math.round(m.total / mx * 100)) : 3) + '%"></i></span><b>' + L.MONTHS[m.p.m].charAt(0) + '</b></span>').join('') + '</div>' });
    }
    // the top category and its share, as in Where it went
    const cats = byCat(list), ck = Object.keys(cats).sort((a, b) => cats[b] - cats[a]);
    if (ck.length && !(ck.length === 1 && ck[0] === 'Other')) {
      out.push({ k: 'cat', kick: 'Where most of it went', title: ck[0], big: Math.round(cats[ck[0]] / (total || 1) * 100) + '%', sub: L.fmtRound(cats[ck[0]]) + ' of everything you shared' });
    }
    const pl = topPlaces(list)[0];
    if (pl) out.push({ k: 'place', kick: 'The place you went most', title: cap1(pl.name), big: pl.count + ' times', sub: L.fmtRound(pl.total) + ' all up' });
    // the busiest day of the week, by the average on that day, as in Days of the week
    const w = weekdayStats(list, Y.range), all = w.days ? total / w.days : 0, top = w.avg.indexOf(Math.max.apply(null, w.avg));
    if (w.avg[top] > 0) {
      const x = all ? Math.round(w.avg[top] / all * 10) / 10 : 0;
      /* How much busier it is reads bigger than a small average, so that's the big number when it stands out. */
      out.push(x >= 1.25 ? { k: 'day', kick: 'Your busiest day', title: WEEK[top] + 's', big: x + '×', sub: 'a usual day\'s spending, about ' + L.fmtRound(w.avg[top]) + ' on an average ' + WEEK[top] }
        : { k: 'day', kick: 'Your busiest day', title: WEEK[top] + 's', big: L.fmtRound(w.avg[top]), sub: 'on an average ' + WEEK[top] });
    }
    // who paid, as in Who paid
    const paid = paidBy(list), ps = paid.a + paid.b;
    if (ps > 0) {
      const ppl = storyPeople(), col = (p) => (ppl[C.colours[p]] || ppl[p === 'a' ? 'cobalt' : 'coral']).main, pc = (p) => Math.round(paid[p] / ps * 100);
      out.push({ k: 'who', kick: 'Who paid', title: Math.abs(pc('a') - pc('b')) <= 6 ? 'Right down the middle' : 'A team effort',
        extra: '<div class="ys-split" aria-hidden="true">' + ['a', 'b'].map((p) => '<i style="width:' + (paid[p] / ps * 100).toFixed(2) + '%;background:' + col(p) + '"></i>').join('') + '</div>' +
          '<ul class="ys-who">' + ['a', 'b'].map((p) => '<li><span class="ys-dot" style="background:' + col(p) + '" aria-hidden="true"></span><span class="ys-wn">' + esc(nm(p)) +
            '<span class="ys-wa">' + L.fmtRound(paid[p]) + '</span></span><span class="ys-wp">' + pc(p) + '%</span></li>').join('') + '</ul>' });
    }
    // points on the card, as in the points card
    const cp = hasCard() ? cardPoints(list) : null;
    if (cp && cp.est && cp.est.velocity > 0) {
      out.push({ k: 'points', kick: 'On ' + poss(nm(holder())) + ' card', title: cap1(programLabel()) + ' points', big: cp.est.velocity.toLocaleString('en-AU'),
        sub: 'earned on ' + L.fmtRound(cp.onCard) + ' of shared spends, give or take' });
    }
    out.push({ k: 'end', kick: 'That\'s ' + Y.y + ' done', title: 'Here\'s to ' + (Y.y + 1), sub: 'Thanks for sharing the big shops, the little treats and everything in between.' });
    // a different colour from the slide before; Who paid avoids your own two colours so the split shows
    const ppl = storyPeople(), mine = [C.colours.a, C.colours.b];
    let prev = '';
    out.forEach((s, i) => {
      let opts = ST_COLS.filter((c) => c !== prev);
      if (s.k === 'who') { const o2 = opts.filter((c) => mine.indexOf(c) < 0); if (o2.length) opts = o2; }
      const c = opts.indexOf(ST_COLS[i % 4]) >= 0 ? ST_COLS[i % 4] : opts[0];
      s.bg = ppl[c].main; s.fg = ppl[c].on; s.col = c; prev = c;
    });
    return out;
  }
  function storyHtml(d) {
    const sl = storySlides(d.year);
    if (!sl.length) return '';
    const n = sl.length, i = Math.max(0, Math.min(n - 1, d.i || 0)), s = sl[i], fresh = performance.now() - (d.at || 0) < 700;
    d.i = i; d.n = n;
    /* Confetti on the first and last slides, in the scheme's other colours; a soft blob, like Home's card, on the rest. */
    const ppl = storyPeople(), others = ST_COLS.filter((c) => c !== s.col).map((c) => ppl[c].main);
    const deco = s.k === 'cover' || s.k === 'end'
      ? '<div class="ys-confetti' + (fresh ? ' ys-fresh' : '') + '" aria-hidden="true">' + ST_BITS.map((b, j) => '<i class="' + b[3] + '" style="left:' + b[0] + '%;top:' + b[1] + 'vh;--s:' + b[2] + 'px;--r:' + b[4] + 'deg;background:' + others[j % others.length] + '"></i>').join('') + '</div>'
      : '<span class="ys-blob" aria-hidden="true"></span>';
    return '<div class="ystory" role="dialog" aria-modal="true" aria-labelledby="ysT" data-swipe="storyswipe" data-slide="' + s.k + '" style="--ys-bg:' + s.bg + ';--ys-fg:' + s.fg + '">' + deco +
      '<button type="button" class="ys-zone ys-prev" data-act="storystep" data-arg="-1" aria-label="Back"' + (i ? '' : ' disabled') + '><span class="ys-cue">' + icon('left') + '</span></button>' +
      '<button type="button" class="ys-zone ys-next" data-act="storystep" data-arg="1" aria-label="' + (i === n - 1 ? 'Close' : 'Next') + '"><span class="ys-cue">' + icon(i === n - 1 ? 'close' : 'right') + '</span></button>' +
      '<div class="ys-in"><div class="ys-bars" aria-hidden="true">' + sl.map((x, j) => '<span' + (j < i ? ' class="done"' : j === i ? ' class="on"' : '') + '></span>').join('') + '</div>' +
      '<button type="button" class="ys-close" data-act="storyclose" aria-label="Close">' + icon('close') + '</button>' +
      '<div class="ys-slide' + (fresh ? ' ys-fresh' + (d.dir < 0 ? ' ys-back' : '') : '') + '"><p class="sr">' + (i + 1) + ' of ' + n + '</p>' +
        (s.kick ? '<p class="ys-k">' + esc(s.kick) + '</p>' : '') + '<h2 class="ys-t" id="ysT">' + esc(s.title) + '</h2>' +
        (s.big ? '<p class="ys-big">' + esc(s.big) + '</p>' : '') + (s.sub ? '<p class="ys-sub">' + esc(s.sub) + '</p>' : '') + (s.extra || '') + '</div>' +
      (s.hint ? '<p class="ys-hint">' + esc(s.hint) + '</p>' : '') +
      (i === n - 1 ? '<button type="button" class="ys-done" data-act="storyclose">Done</button>' : '') + '</div></div>';
  }
  /* One step on or back. A tap past the last slide closes the story; a key or a swipe stops there. A swipe ends with
     the finger lifting over a tap zone, so a tap straight after one is ignored. */
  let storySwiped = -1e9;
  function storyGo(n, endCloses) {
    const d = S.dialog;
    if (!d || d.type !== 'yearstory') return;
    const j = (d.i || 0) + (n > 0 ? 1 : -1);
    if (j < 0) return;
    if (j >= (d.n || 0)) { if (endCloses) closeDialog(); return; }
    d.i = j; d.at = performance.now(); d.dir = n > 0 ? 1 : -1;
    render();
  }

  /* ---------- fun fact ---------- */
  /* A different fact each time the app opens, worked out from this year's shared spends. A fact only makes the
     list when there's enough behind it, and they're all told kindly: nothing that reads as a dig at either of you. */
  const DAY_BATCH = /(^|\s)(expenses?|spends?)$/i;
  function funFacts() {
    const t = today(), y = t.slice(0, 4), list = S.entries.filter((e) => isDaily(e) && e.date.slice(0, 4) === y && e.date <= t);
    if (list.length < 10) return [];
    const out = [], total = sumAmt(list), by = {};
    list.forEach((e) => { const k = String(e.title || '').trim().toLowerCase().replace(/\s+/g, ' '); if (!k || DAY_BATCH.test(k)) return; const x = by[k] || (by[k] = { name: cap1(String(e.title).trim()), n: 0, sum: 0, cats: {} }); x.n++; x.sum += e.amount; x.cats[e.category || 'Other'] = 1; });
    const named = Object.keys(by).map((k) => by[k]);
    const place = named.slice().sort((a, b) => b.n - a.n || b.sum - a.sum)[0];
    if (place && place.n >= 3) out.push(place.name + ' is your most visited spot this year: ' + place.n + ' trips, about ' + L.fmtRound(Math.round(place.sum / place.n)) + ' a go.');
    const treat = named.filter((x) => x.cats['Dining out'] || x.cats['Eating out']).sort((a, b) => b.n - a.n || b.sum - a.sum)[0];
    if (treat && treat.n >= 3 && treat !== place) out.push(treat.name + ' is your go-to treat: ' + treat.n + ' times this year.');
    const range = { start: y + '-01-01', end: y + '-12-31' }, w = weekdayStats(list, range), all = w.days ? total / w.days : 0;
    const top = w.avg.indexOf(Math.max.apply(null, w.avg)), low = w.avg.indexOf(Math.min.apply(null, w.avg));
    if (all && w.avg[top] >= all * 1.3) out.push(WEEK[top] + 's are your big day: about ' + (Math.round(w.avg[top] / all * 10) / 10) + ' times an average day.');
    if (all && low !== top) out.push(WEEK[low] + 's are your quietest day, at about ' + L.fmtRound(w.avg[low]) + ' on average.');
    const weekend = list.filter((e) => monIdx(e.date) >= 5).reduce((a, e) => a + e.amount, 0), share = Math.round(weekend / total * 100);
    if (share >= 35) out.push(share + '% of your shared spending happens on weekends.');
    const sorted = list.map((e) => e.amount).sort((a, b) => a - b), median = sorted[Math.floor(sorted.length / 2)];
    out.push('Your typical shared spend is about ' + L.fmtRound(median) + '.');
    const months = {};
    list.forEach((e) => { const m = e.date.slice(0, 7); if (m < t.slice(0, 7)) months[m] = (months[m] || 0) + e.amount; });
    const mk = Object.keys(months).sort((a, b) => months[b] - months[a]);
    if (mk.length >= 3) out.push(L.MONTHS_FULL[Number(mk[0].slice(5)) - 1] + ' was your biggest month so far this year, at ' + L.fmtRound(months[mk[0]]) + '.');
    const days = {}; list.forEach((e) => { days[e.date] = 1; });
    const first = list.reduce((m, e) => (e.date < m ? e.date : m), t);
    let run = 0, best = 0, bestEnd = '';
    for (let d = first, g = 0; d <= t && g < 400; d = L.addDays(d, 1), g++) { if (days[d]) run = 0; else { run++; if (run > best) { best = run; bestEnd = d; } } }
    if (best >= 4) out.push('Your longest stretch without a shared spend this year was ' + best + ' days, up to ' + L.fmtDay(bestEnd) + '.');
    const weeks = Math.max(1, daysTo(first, t) / 7);
    out.push("You've shared " + list.length + ' spends together this year, about ' + Math.max(1, Math.round(list.length / weeks)) + ' a week.');
    const catN = {}; list.forEach((e) => { const c = e.category || 'Other'; if (c !== 'Other') catN[c] = (catN[c] || 0) + 1; });
    const ck = Object.keys(catN).sort((a, b) => catN[b] - catN[a])[0];
    if (ck && catN[ck] >= 5) out.push(ck + ' has come up ' + catN[ck] + ' times this year, about once every ' + Math.max(1, Math.round(daysTo(first, t) / catN[ck])) + ' days.');
    const p = curPeriod(), prev = L.shiftPeriod(p, -1), el = L.daysBetweenInclusive(p.start, t), cut = L.addDays(prev.start, el - 1);
    const now = sumAmt(spendsIn({ start: p.start, end: t })), then = sumAmt(spendsIn({ start: prev.start, end: cut < prev.end ? cut : prev.end }));
    if (then > 0 && now > 0) {
      const pct = Math.round((now - then) / then * 100), pn = L.periodLabel(prev, t);
      if (pct <= -5) out.push("So far this month you're " + Math.abs(pct) + '% under where you were at this point in ' + pn + '. Nice work.');
      else if (pct >= 5) out.push('This month is running ' + pct + '% ahead of ' + pn + ' at the same point.');
    }
    return out;
  }
  function factCard(i, fresh) {
    const facts = funFacts();
    if (!facts.length) return '';
    const n = i == null ? S.factN : i, text = facts[((n % facts.length) + facts.length) % facts.length];
    return '<section class="card fact" id="factCard"><div class="fact-top"><span class="news-ic" aria-hidden="true">' + icon('star') + '</span><p class="k">Fun fact</p>' +
      (facts.length > 1 ? '<button class="link sm" data-act="factnext">Another</button>' : '') + '</div><p class="fact-t' + (fresh ? ' fact-in' : '') + '" aria-live="polite">' + esc(text) + '</p></section>';
  }

  /* ---------- coming up ---------- */
  /* The next rent, bills that come round again in your history (same name, steady gaps), and regular bills you add.
     Groceries and eating out repeat as well, so they're left out; anything else can be dismissed with "Not a bill". */
  const BILL_CATS = /^(water|insurance|heat\/gas|tv\/phone\/internet|electricity|energy|utilities|bills?|rates|council|strata|phone|internet|gas|rego)$/i;
  const BILL_WORDS = /\b(water|council|strata|insurance|rego|registration|gas|electricity|energy|internet|nbn|phone|mobile|rates|levy|power)\b/i;
  const NOT_BILLS = /^(groceries|dining out|eating out|liquor|takeaway|coffee)$/i;
  const daysTo = (from, to) => L.daysBetweenInclusive(from, to) - 1;
  const everyFor = (d) => (d < 10 ? 'week' : d < 21 ? 'fortnight' : d < 50 ? 'month' : d < 135 ? 'quarter' : d < 270 ? 'half' : 'year');
  function detectBills() {
    const C = cfg(), g = {};
    S.entries.forEach((e) => {
      if (!isDaily(e) || !e.title || NOT_BILLS.test(e.category || 'Other')) return;
      const k = String(e.title).trim().toLowerCase().replace(/\s+/g, ' ');
      if (k) (g[k] = g[k] || []).push(e);
    });
    const out = [];
    Object.keys(g).forEach((k) => {
      if (C.billsHide.indexOf(k) >= 0 || g[k].length < 2) return;
      const list = g[k].slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)), gaps = [];
      for (let i = 1; i < list.length; i++) gaps.push(daysTo(list[i - 1].date, list[i].date));
      const sorted = gaps.slice().sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
      if (med < 25 || med > 400 || sorted[sorted.length - 1] > sorted[0] * 1.6) return;
      const last = list[list.length - 1], avg = Math.round(sumAmt(list) / list.length);
      if (!(BILL_CATS.test(last.category || '') || BILL_WORDS.test(k) || (avg >= 15000 && med >= 60))) return;
      out.push({ key: k, name: cap1(String(last.title).trim()), amount: avg, gap: med, last: last.date });
    });
    return out;
  }
  /* The next due date of a bill you added: its first due date moved on by its schedule until it's from 3 days ago on. */
  function billNext(b, t) {
    let d = b.from;
    const back = L.addDays(t, -3);
    for (let i = 0; d < back && i < 800; i++) {
      if (b.every === 'week' || b.every === 'fortnight') d = L.addDays(d, EVERY_DAYS[b.every]);
      else {
        const x = L.parseYmd(b.from), n = { month: 1, quarter: 3, half: 6, year: 12 }[b.every] * (i + 1);
        const m = L.addMonths(x.getFullYear(), x.getMonth(), n), dim = L.daysInMonth(m[0], m[1]);
        d = L.ymd(new Date(m[0], m[1], Math.min(x.getDate(), dim)));
      }
    }
    return d;
  }
  function nextWeekday(t, day) { const d = L.parseYmd(t), add = (Number(day) - d.getDay() + 7) % 7; return L.addDays(t, add); }
  const whenLabel = (ds, t) => { const n = daysTo(t, ds); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : L.fmtDay(ds); };
  function comingUpRows() {
    const C = cfg(), t = today(), rows = [];
    if (C.rent.on && C.rent.amount) rows.push({ when: nextWeekday(t, C.rent.day), name: 'Rent', sub: nm(C.rent.from) + ' to ' + nm(other(C.rent.from)), amount: C.rent.amount, rent: true });
    detectBills().forEach((b) => {
      const next = L.addDays(b.last, b.gap), d = daysTo(t, next);
      if (d > 45 || d < -60) return;
      rows.push({ when: d < 0 ? t : next, due: d < 0, name: b.name, sub: 'about ' + EVERY_LABEL[everyFor(b.gap)] + ' · last ' + shortDay(b.last), amount: b.amount, approx: true, key: b.key });
    });
    C.bills.forEach((b) => {
      const next = billNext(b, t), d = daysTo(t, next);
      if (d <= 45) rows.push({ when: next, due: d < 0, name: b.name, sub: EVERY_LABEL[b.every], amount: b.amount });
    });
    return rows.sort((a, b) => (a.when < b.when ? -1 : a.when > b.when ? 1 : (b.due ? 1 : 0) - (a.due ? 1 : 0)));
  }
  function comingUpCard() {
    const t = today(), rows = comingUpRows();
    const add = S.readOnly ? '' : '<button class="link sm" data-act="billsopen">Add a bill</button>';
    if (!rows.length) {
      return '<section class="card soon"><div class="card-head"><h2>Coming up</h2>' + add + '</div><p class="muted">Bills that repeat in your spends show up here before they\'re due. Add ones you pay on a schedule, like strata or insurance.</p></section>';
    }
    const month = rows.filter((r) => !r.rent && daysTo(t, r.when) <= 30).reduce((a, r) => a + r.amount, 0);
    return '<section class="card soon"><div class="card-head"><h2>Coming up</h2>' + add + '</div>' +
      (month ? '<p class="muted soon-sum">About ' + L.fmtRound(month) + ' in bills over the next 30 days.</p>' : '') +
      soonListHtml(rows, t) + '</section>';
  }
  function soonListHtml(rows, t) {
    return '<ul class="soon-list">' + rows.map((r) => '<li class="soon-row"><span class="soon-when' + (r.due ? ' due' : '') + '">' + esc(r.due ? 'Looks due' : whenLabel(r.when, t)) + '</span>' +
      '<span class="soon-main"><span class="soon-n">' + esc(r.name) + '</span><span class="k">' + esc(r.sub) + '</span>' +
      (r.key && !S.readOnly ? '<button class="link sm soon-x" data-act="billhide" data-arg="' + esc(r.key) + '">Not a bill</button>' : '') + '</span>' +
      '<span class="soon-a">' + (r.approx ? '<span class="sr">about </span><span aria-hidden="true">~</span>' : '') + L.fmtRound(r.amount) + '</span></li>').join('') + '</ul>';
  }
  function billsDialog(d) {
    const C = cfg(), t = today(), F = d.form;
    const opt = (v) => '<option value="' + v + '"' + (F.every === v ? ' selected' : '') + '>' + cap1(EVERY_LABEL[v]) + '</option>';
    return '<h2 id="dlgT">Regular bills</h2><p class="muted">Add bills you pay on a schedule, like strata or insurance. They show on Home in the six weeks before they\'re due.</p>' +
      (C.bills.length ? '<ul class="bill-list">' + C.bills.map((b) => '<li><span class="soon-main"><span class="soon-n">' + esc(b.name) + '</span><span class="k">' + esc(cap1(EVERY_LABEL[b.every])) + ' · next ' + esc(L.fmtDay(billNext(b, t))) + '</span></span>' +
        '<span class="soon-a">' + L.fmtRound(b.amount) + '</span><button class="link sm danger" data-act="billdel" data-arg="' + esc(b.id) + '">Remove</button></li>').join('') + '</ul>' : '') +
      '<div class="bill-form"><label class="field"><span>Bill</span><input class="input" id="billName" maxlength="40" placeholder="Strata" autocomplete="off" data-bind="dialog.form.name" value="' + esc(F.name) + '"></label>' +
      '<div class="row2"><label class="field"><span>About</span><div class="money"><input class="input" id="billAmt" inputmode="decimal" placeholder="0" data-bind="dialog.form.amount" value="' + esc(F.amount) + '"></div></label>' +
      '<label class="field"><span>How often</span><select class="input" id="billEvery" data-bind="dialog.form.every">' + ['month', 'quarter', 'half', 'year', 'week', 'fortnight'].map(opt).join('') + '</select></label></div>' +
      '<label class="field"><span>Next due</span><input class="input" id="billFrom" type="date" data-bind="dialog.form.from" value="' + esc(F.from) + '"></label>' +
      (d.error ? '<p class="err-text" role="alert">' + esc(d.error) + '</p>' : '') +
      '<button class="btn btn-secondary btn-block" data-act="billadd">' + icon('plus') + 'Add this bill</button></div>' +
      '<div class="dialog-actions"><button class="btn btn-primary" data-act="dlgclose">Done</button></div>';
  }

  /* ---------- out and about ---------- */
  /* Things to do around Sydney, for the households it's switched on for: a pilot, as the picks are Sydney's and "near
     home" means near us. Two files from the repo, read like deals.json:
     picks.json on the "out" branch: each month's picks from our Out and About scan, with nothing in it about where we
       live. It holds this month and next, so the last of December's picks stay after January's arrive.
     events.json on the "events" branch: what Concrete Playground and Secret Sydney have posted lately, from the daily
       GitHub job.
     Which ones we're going to is shared in settings.going (key month:id), so it shows on both phones and in the
     Calendar. A key set to null is one nobody's going to any more. */
  const OUT_KINDS = { market: 'Market', carols: 'Carols', lights: 'Lights', film: 'Film', nye: 'New Year\'s Eve', art: 'Art', food: 'Food', music: 'Music', festival: 'Festival', daytrip: 'Day trip' };
  const OUT_FILTERS = [['all', 'All'], ['top', 'Top picks'], ['near', 'Near home'], ['free', 'Free'], ['going', 'Going']];
  const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/, OUT_KEY = /^\d{4}-\d{2}:[a-z0-9-]{1,40}$/;
  const URL_OK = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s"'<>\\`]*)?$/i;
  const urlOk = (u) => (typeof u === 'string' && u.length <= 400 && URL_OK.test(u) ? u : '');
  const FIND_OK = /^https:\/\/(www\.)?(concreteplayground\.com|secretsydney\.com)\/[^\s"'<>\\`]*$/;
  const txt = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
  /* Christmas dress for December. Back to normal on 1 January. */
  const festive = (t) => (t || today()).slice(5, 7) === '12';
  function repoUrl(branch, file) {
    const m = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname || ''), repo = (location.pathname || '').split('/').filter(Boolean)[0];
    return m && repo ? 'https://raw.githubusercontent.com/' + m[1] + '/' + repo + '/' + branch + '/' + file : '';
  }
  const picksUrl = () => (window.HH_PICKS_URL ? String(window.HH_PICKS_URL) : repoUrl('out', 'picks.json'));
  const findsUrl = () => (window.HH_EVENTS_URL ? String(window.HH_EVENTS_URL) : repoUrl('events', 'events.json'));
  function cleanPick(x, month) {
    if (!x || typeof x !== 'object' || !/^[a-z0-9-]{1,40}$/.test(x.id || '') || !txt(x.title, 120)) return null;
    const one = ISO_DAY.test(x.date || ''), span = ISO_DAY.test(x.from || '') && ISO_DAY.test(x.to || '') && x.from <= x.to;
    if (!one && !span) return null;
    const p = {
      key: month + ':' + x.id, title: txt(x.title, 120), kind: OUT_KINDS[x.kind] ? x.kind : '', when: txt(x.when, 140), where: txt(x.where, 120), place: txt(x.place, 120),
      cost: txt(x.cost, 60), travel: txt(x.travel, 100), why: txt(x.why, 300), tip: txt(x.tip, 240), buzz: txt(x.buzz, 300), buzzUrl: urlOk(x.buzzUrl), url: urlOk(x.url),
      near: x.near === true, free: x.free === true, top: x.top === true, tbc: x.tbc === true
    };
    if (one) { p.date = x.date; p.start = HHMM.test(x.start || '') ? x.start : ''; p.end = HHMM.test(x.end || '') ? x.end : ''; } else { p.from = x.from; p.to = x.to; }
    return p;
  }
  function cleanPicks(j) {
    if (!j || typeof j !== 'object' || !Array.isArray(j.months)) return null;
    const months = j.months.filter((m) => m && typeof m === 'object' && /^\d{4}-\d{2}$/.test(m.month || '')).slice(-3).map((m) => ({
      month: m.month, lede: txt(m.lede, 240),
      plans: (Array.isArray(m.plans) ? m.plans : []).map((x) => (x && typeof x === 'object' ? { title: txt(x.title, 100), text: txt(x.text, 300) } : null)).filter((x) => x && x.title && x.text).slice(0, 6),
      notes: (Array.isArray(m.notes) ? m.notes : []).map((x) => txt(x, 300)).filter(Boolean).slice(0, 8),
      items: (Array.isArray(m.items) ? m.items : []).slice(0, 40).map((x) => cleanPick(x, m.month)).filter(Boolean)
    }));
    return months.length ? { updated: ISO_DAY.test(j.updated || '') ? j.updated : '', next: ISO_DAY.test(j.next || '') ? j.next : '', months } : null;
  }
  function cleanFinds(j) {
    if (!j || typeof j !== 'object' || !Array.isArray(j.articles)) return null;
    return {
      updated: typeof j.updated === 'string' ? j.updated.slice(0, 10) : '',
      articles: j.articles.filter((a) => a && typeof a === 'object' && FIND_OK.test(a.link || '') && a.link.length <= 400 && txt(a.title, 160) && ISO_DAY.test(a.date || '')).slice(0, 80)
        .map((a) => ({ src: txt(a.src, 40), title: txt(a.title, 160), link: a.link, date: a.date, festive: a.festive === true, blurb: txt(a.blurb, 220) }))
    };
  }
  function loadOut(force) {
    if (!pilot('out')) return;
    const O = S.outLoad;
    if (O.busy || (!force && O.at && Date.now() - O.at < 30 * 60000)) return;
    const get = (url, clean, key, field) => (url ? fetch(url, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => { const v = clean(j); if (!v) throw new Error('bad'); S[field] = v; lsSet(key, JSON.stringify(field === 'picks' ? j : v)); return true; }).catch(() => false) : Promise.resolve(false));
    O.busy = true;
    /* The picks are kept as they came (they're small); the finds as cleaned, which reads back the same way. */
    Promise.all([get(picksUrl(), cleanPicks, 'hh.picks', 'picks'), get(findsUrl(), cleanFinds, 'hh.finds', 'finds')]).then((ok) => {
      O.busy = false; O.at = Date.now(); O.err = !ok[0];
      if (S.settings && S.me) safeRender();
    });
  }
  /* Every pick that hasn't finished, newest month's copy first if both months list it. */
  function outItems() {
    const P = S.picks, t = today(), seen = {}, out = [];
    if (!P) return out;
    P.months.slice().reverse().forEach((m) => m.items.forEach((x) => {
      const id = x.key.slice(8), name = x.title.toLowerCase().replace(/[^a-z0-9]+/g, '');
      if (seen['i' + id] || seen['n' + name] || (x.date ? x.date < t : x.to < t)) return;
      seen['i' + id] = seen['n' + name] = true;
      out.push(x);
    }));
    return out;
  }
  function goingMap() {
    const g = S.settings && S.settings.going && typeof S.settings.going === 'object' ? S.settings.going : {}, out = {};
    Object.keys(g).slice(0, 300).forEach((k) => {
      const v = g[k];
      if (!OUT_KEY.test(k) || !v || typeof v !== 'object' || !Array.isArray(v.who)) return;
      const who = ['a', 'b'].filter((p) => v.who.indexOf(p) >= 0);
      if (who.length) out[k] = { who, title: txt(v.title, 120), date: ISO_DAY.test(v.date || '') ? v.date : '', to: ISO_DAY.test(v.to || '') ? v.to : '' };
    });
    return out;
  }
  /* One-night picks one of us is going to, by day, for the Calendar. */
  function goingDays(from, to) {
    const g = goingMap(), by = {};
    Object.keys(g).forEach((k) => { const v = g[k]; if (v.date && v.date >= from && v.date <= to) (by[v.date] = by[v.date] || []).push(Object.assign({ key: k }, v)); });
    return by;
  }
  function outGo(key) {
    if (S.readOnly || !S.me || !OUT_KEY.test(key)) return;
    const x = outItems().filter((i) => i.key === key)[0], g = goingMap(), t = today(), patch = {};
    /* Ones that finished over a week ago are cleared as we go. */
    Object.keys(g).forEach((k) => { if (k !== key && g[k].to && g[k].to < L.addDays(t, -7)) patch[k] = null; });
    const who = g[key] ? g[key].who.slice() : [], i = who.indexOf(S.me);
    if (i >= 0) who.splice(i, 1); else who.push(S.me);
    const base = x ? { title: x.title, date: x.date || '', to: x.date || x.to } : g[key] || { title: '', date: '', to: '' };
    patch[key] = who.length ? Object.assign({}, base, { who }) : null;
    const merged = Object.assign({}, S.settings && S.settings.going && typeof S.settings.going === 'object' ? S.settings.going : {}, patch);
    S.settings = Object.assign({}, S.settings, { going: merged });
    upsert('hh/settings', { going: patch }, defaults());
    render();
    if (i < 0 && x) toast(who.length === 2 ? 'You\'re both going to ' + x.title : 'Going. ' + nm(other(S.me)) + ' sees it too.');
  }
  function hm(s) {
    if (!s) return '';
    const h = Number(s.slice(0, 2)), m = s.slice(3);
    return (h % 12 || 12) + (m === '00' ? '' : ':' + m) + (h < 12 ? 'am' : 'pm');
  }
  const ymdCompact = (d) => d.replace(/-/g, '');
  function gcalUrl(x) {
    const dates = x.date ? (x.start ? ymdCompact(x.date) + 'T' + x.start.replace(':', '') + '00/' + ymdCompact(x.date) + 'T' + (x.end || x.start).replace(':', '') + '00' : ymdCompact(x.date) + '/' + ymdCompact(L.addDays(x.date, 1)))
      : ymdCompact(x.from) + '/' + ymdCompact(L.addDays(x.to, 1));
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(x.title) + '&dates=' + dates + '&ctz=Australia%2FSydney' +
      '&location=' + encodeURIComponent(x.place || x.where) + '&details=' + encodeURIComponent([x.when, x.cost, x.url].filter(Boolean).join('\n'));
  }
  /* Google Maps' own link: opens the Google Maps app when it's on the phone, or Google Maps in the browser. */
  const mapsUrl = (x) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(x.place || x.where);
  /* A calendar file for Apple Calendar, in local time (we're both in Sydney). */
  function outIcs(x) {
    const e = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const when = x.date ? (x.start ? ['DTSTART:' + ymdCompact(x.date) + 'T' + x.start.replace(':', '') + '00', 'DTEND:' + ymdCompact(x.date) + 'T' + (x.end || x.start).replace(':', '') + '00']
      : ['DTSTART;VALUE=DATE:' + ymdCompact(x.date), 'DTEND;VALUE=DATE:' + ymdCompact(L.addDays(x.date, 1))])
      : ['DTSTART;VALUE=DATE:' + ymdCompact(x.from), 'DTEND;VALUE=DATE:' + ymdCompact(L.addDays(x.to, 1))];
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Two of Us//Out and about//EN', 'BEGIN:VEVENT', 'UID:' + x.key.replace(':', '-') + '@two-of-us', 'DTSTAMP:' + stamp]
      .concat(when, ['SUMMARY:' + e(x.title), 'LOCATION:' + e(x.where), 'DESCRIPTION:' + e([x.when, x.cost, x.why].filter(Boolean).join('\n')), x.url ? 'URL:' + x.url : '', 'END:VEVENT', 'END:VCALENDAR'])
      .filter(Boolean).join('\r\n') + '\r\n';
  }
  function outIcsSave(key) {
    const x = outItems().filter((i) => i.key === key)[0];
    if (!x) return;
    const text = outIcs(x), name = x.title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + '.ics';
    window.__lastIcs = text;
    try {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' })), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) { toast('That didn\'t open. Try Google Calendar instead.'); return; }
    outBack(); render();
  }
  const LIGHTS = (() => {
    let s = '<svg class="lights" viewBox="0 0 400 44" preserveAspectRatio="none" aria-hidden="true"><path class="wire" d="M-4 6 Q 50 30 100 8 T 200 8 T 300 8 T 404 6"/>';
    const pts = [[18, 15], [50, 19], [82, 13], [118, 12], [150, 19], [182, 13], [218, 12], [250, 19], [282, 13], [318, 12], [350, 19], [382, 13]];
    pts.forEach((p, i) => { const dl = 'animation-delay:' + (i * 0.37 % 2.4).toFixed(2) + 's'; s += '<g transform="translate(' + p[0] + ' ' + p[1] + ')"><ellipse class="h b' + (i % 4 + 1) + '" cx="0" cy="10" rx="10" ry="13" filter="url(#hhGlow)" style="' + dl + '"/><rect class="cap" x="-3" y="-2" width="6" height="5" rx="1"/><ellipse class="b b' + (i % 4 + 1) + '" cx="0" cy="10" rx="5.5" ry="8" style="' + dl + '"/></g>'; });
    return s + '</svg>';
  })();
  function outCountdown(t) {
    const y = Number(t.slice(0, 4)), md = t.slice(5);
    if (md < '12-25' && md >= '12-01') { const n = L.daysBetweenInclusive(t, y + '-12-25') - 1; return n === 1 ? 'One sleep till Christmas' : n + ' sleeps till Christmas'; }
    if (md === '12-25') return 'Merry Christmas';
    if (md > '12-25') { const n = L.daysBetweenInclusive(t, (y + 1) + '-01-01') - 1; return n === 0 ? 'Happy New Year' : n === 1 ? 'New Year\'s Eve!' : n + ' days till New Year'; }
    return '';
  }
  /* Which months have picks, and what's on in the one you're looking at: one-night picks by day, then the ones on for a while.
     The day strip, the filter counts, the list and the sheet's Previous and Next all come from here, so they always agree. */
  function outScope() {
    const t = today(), all = outItems(), G = goingMap(), f = S.outF || 'all', months = [];
    all.forEach((x) => { const m = (x.date || (x.from > t ? x.from : t)).slice(0, 7); if (months.indexOf(m) < 0) months.push(m); });
    months.sort();
    const month = months.indexOf(S.outM) >= 0 ? S.outM : months.indexOf(t.slice(0, 7)) >= 0 ? t.slice(0, 7) : months[0] || t.slice(0, 7);
    const y = Number(month.slice(0, 4)), mo = Number(month.slice(5));
    const first = month === t.slice(0, 7) ? t : month + '-01', last = month + '-' + ('0' + new Date(y, mo, 0).getDate()).slice(-2);
    const day = S.outDay && S.outDay !== 'all' && S.outDay >= first && S.outDay <= last ? S.outDay : 'all';
    const match = (x) => f === 'top' ? x.top : f === 'near' ? x.near : f === 'free' ? x.free : f === 'going' ? !!G[x.key] : true;
    const inMonth = (x) => x.date ? x.date >= first && x.date <= last : x.from <= last && x.to >= first;
    const onDay = (x) => day === 'all' || (x.date ? x.date === day : x.from <= day && x.to >= day);
    const monthAll = all.filter(inMonth), scope = monthAll.filter(onDay), list = scope.filter(match);
    const nights = list.filter((x) => x.date).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.start || '') < (b.start || '') ? -1 : (a.start || '') > (b.start || '') ? 1 : a.title < b.title ? -1 : 1);
    const spans = list.filter((x) => !x.date).sort((a, b) => ((a.from > t) - (b.from > t)) || ((a.from <= t ? a.to : a.from) < (b.from <= t ? b.to : b.from) ? -1 : 1));
    const dayN = {};
    monthAll.forEach((x) => { if (x.date && match(x)) dayN[x.date] = (dayN[x.date] || 0) + 1; });
    return { t, all, G, f, months, month, first, last, day, monthAll, scope, list, nights, spans, dayN, order: nights.concat(spans).map((x) => x.key) };
  }
  const outWho = (g) => g.who.length === 2 ? 'You\'re both going' : g.who[0] === S.me ? 'You\'re going' : nm(g.who[0]) + '\'s keen';
  const outShort = (s) => String(s || '').split(/[,;(]/)[0].trim();
  /* The start time, or All day, or Time TBC when the organisers haven't said. */
  function outTime(x, t) {
    if (!x.date) { const d = L.parseYmd(x.from > t ? x.from : x.to); return '<span class="out-k">' + (x.from > t ? 'From' : 'Till') + '</span><span class="out-h sm">' + d.getDate() + ' ' + L.MONTHS[d.getMonth()] + '</span>'; }
    if (x.start) return '<span class="out-h' + (x.start.slice(3) === '00' ? '' : ' mm') + '">' + hm(x.start) + '</span>';
    return '<span class="out-h sm">' + (x.tbc || /confirm|not announced|not listed/i.test(x.when || '') ? 'Time TBC' : 'All day') + '</span>';
  }
  function outRow(x, t, G) {
    const g = G[x.key];
    const meta = [outShort(x.where), x.free ? 'Free' : outShort(x.cost), String(x.travel || '').replace(/^About /, '')].filter(Boolean).join(' · ');
    return '<button type="button" class="out-row' + (g ? ' is-going' : '') + '" data-act="outpick" data-arg="' + esc(x.key) + '">' +
      '<span class="out-time">' + outTime(x, t) + '</span>' +
      '<span class="out-mid"><span class="out-t">' + esc(x.title) + '</span><span class="out-m">' + esc(meta) + '</span></span>' +
      '<span class="out-end"><span class="out-badges">' + (x.top ? '<span class="out-star">' + icon('star') + '<span class="out-vh">Top pick.</span></span>' : '') +
        (g ? '<span class="out-going">' + icon('heart') + '<span class="out-avs">' + g.who.map((p) => av(p, true)).join('') + '</span><span class="out-vh">' + esc(outWho(g)) + '.</span></span>' : '') +
        '</span><span class="out-chev">' + icon('right') + '</span></span></button>';
  }
  /* Make a night of it, Before you go and Fresh from Sydney: closed until you open them, and they stay how you left them. */
  function outMore(id, title, extra, body) {
    const open = !!(S.outOpen && S.outOpen[id]);
    return '<section class="card out-more" id="out' + id[0].toUpperCase() + id.slice(1) + '"><h2><button type="button" class="out-more-h" data-act="outmore" data-arg="' + id + '" aria-expanded="' + open + '" aria-controls="outMoreB-' + id + '">' +
      '<span>' + title + '</span>' + (extra ? '<span class="k">' + extra + '</span>' : '') + icon('right') + '</button></h2>' +
      '<div class="out-more-b" id="outMoreB-' + id + '"' + (open ? '' : ' hidden') + '>' + (open ? body : '') + '</div></section>';
  }
  function viewOut() {
    if (!pilot('out')) return viewHome();
    loadOut();
    const P = S.picks, xm = xmasOn(), sc = outScope(), t = sc.t, G = sc.G, f = sc.f, day = sc.day, cd = xm ? outCountdown(t) : '';
    let out = '<header class="top"><div><h1 class="title">Out and about</h1>' + (cd ? '<p class="xmas-cd">' + esc(cd) + '</p>' : '') + '</div></header>';
    const mName = L.MONTHS_FULL[Number(sc.month.slice(5)) - 1], nGo = sc.monthAll.filter((x) => G[x.key]).length;
    const line = P ? sc.monthAll.length + (sc.monthAll.length === 1 ? ' pick in ' : ' picks in ') + mName + (nGo ? ' · ' + nGo + ' going' : '') : 'Plans for two';
    out += '<section class="out-strip' + (xm ? ' xmas' : '') + '">' + (xm ? LIGHTS + '<span class="snow" aria-hidden="true"></span>' : '') + '<p class="out-strip-t">' + esc(line) + '</p></section>';
    if (!P) {
      const busy = S.outLoad.busy || !S.outLoad.at;
      return out + '<section class="card empty" id="outEmpty"><h2>' + (busy ? 'Getting the picks' : 'No picks to show yet') + '</h2><p class="muted">' +
        (busy ? 'Just a moment.' : picksUrl() ? 'They couldn\'t be reached. Check you\'re online, then try again.' : 'The picks show in the app on your phones.') + '</p>' +
        (!busy && picksUrl() ? '<button class="btn btn-secondary btn-block" style="margin-top:12px" data-act="outreload">Try again</button>' : '') + '</section>';
    }
    if (sc.months.length > 1) out += '<div class="seg out-months" role="group" aria-label="Month">' + sc.months.map((m) => '<button type="button" data-act="outmonth" data-arg="' + m + '" aria-pressed="' + (m === sc.month) + '">' + L.MONTHS_FULL[Number(m.slice(5)) - 1] + '</button>').join('') + '</div>';
    let strip = '<button type="button" class="out-dchip all" data-act="outday" data-arg="all" aria-pressed="' + (day === 'all') + '" aria-label="Every day in ' + mName + '"><span class="d">All</span></button>';
    for (let d = sc.first; d <= sc.last; d = L.addDays(d, 1)) {
      const n = sc.dayN[d] || 0, dt = L.parseYmd(d), sel = d === day;
      strip += '<button type="button" class="out-dchip' + (d === t ? ' today' : '') + (n ? '' : ' none') + '" data-act="outday" data-arg="' + d + '" aria-pressed="' + sel + '"' + (n || sel ? '' : ' disabled') +
        ' aria-label="' + esc((d === t ? 'Today, ' : '') + L.fmtDayLong(d) + ', ' + (n ? n + (n === 1 ? ' pick' : ' picks') : 'nothing on')) + '"><span class="w">' + L.DAYS[dt.getDay()] + '</span><span class="d">' + dt.getDate() + '</span>' +
        '<span class="dots" aria-hidden="true">' + '<i></i>'.repeat(Math.min(3, n)) + '</span></button>';
    }
    out += '<div class="out-days" role="group" aria-label="Day">' + strip + '</div>';
    out += '<div class="chips out-filters hscroll" role="group" aria-label="Show">' + OUT_FILTERS.map((o) => {
      const n = o[0] === 'all' ? sc.scope.length : o[0] === 'going' ? sc.scope.filter((x) => G[x.key]).length : sc.scope.filter((x) => x[o[0]]).length;
      return '<button class="chip sm" data-act="outf" data-arg="' + o[0] + '" aria-pressed="' + (f === o[0]) + '">' + o[1] + ' <span class="n">' + n + '</span></button>';
    }).join('') + '</div>';
    if (!sc.list.length) {
      const fl = (OUT_FILTERS.filter((o) => o[0] === f)[0] || ['', ''])[1].toLowerCase();
      out += '<section class="card empty out-none"><h2>' + (f === 'going' ? 'Nothing picked yet' : 'Nothing on ' + (day !== 'all' ? esc(L.fmtDay(day)) : 'in ' + mName) + (f !== 'all' ? ' in ' + fl : '')) + '</h2><p class="muted">' +
        (f === 'going' ? 'Tap a pick, then Let\'s go. It shows on both phones and in the Calendar.' : 'Try another day, or show everything.') + '</p>' +
        '<div class="out-none-acts">' + (f !== 'all' ? '<button class="btn btn-secondary" data-act="outf" data-arg="all">Show all picks</button>' : '') +
        (day !== 'all' ? '<button class="btn btn-secondary" data-act="outday" data-arg="all">Every day</button>' : '') + '</div></section>';
    } else {
      const byDay = {}, days = [];
      sc.nights.forEach((x) => { if (!byDay[x.date]) { byDay[x.date] = []; days.push(x.date); } byDay[x.date].push(x); });
      const tmr = L.addDays(t, 1);
      days.forEach((d) => {
        out += '<section class="out-group"><h2 class="out-dh">' + (d === t ? 'Today · ' : d === tmr ? 'Tomorrow · ' : '') + esc(L.fmtDay(d)) + '</h2><div class="card out-rows">' + byDay[d].map((x) => outRow(x, t, G)).join('') + '</div></section>';
      });
      if (sc.spans.length) out += '<section class="out-group"><h2 class="out-dh">On for a while</h2><div class="card out-rows">' + sc.spans.map((x) => outRow(x, t, G)).join('') + '</div></section>';
    }
    const month = P.months.filter((m) => m.month === sc.month)[0], plans = month ? month.plans : [], notes = month ? month.notes : [];
    if (plans.length) out += outMore('plans', 'Make a night of it', plans.length, '<ul class="out-plans">' + plans.map((p) => '<li><strong>' + esc(p.title) + '</strong><span>' + esc(p.text) + '</span></li>').join('') + '</ul>');
    if (notes.length) out += outMore('notes', 'Before you go', notes.length, '<ul class="out-notes">' + notes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul>');
    const F = S.finds, since = L.addDays(t, -14);
    const finds = F ? F.articles.filter((a) => a.date >= since).sort((a, b) => (b.festive - a.festive) || (a.date < b.date ? 1 : -1)) : [];
    if (finds.length) {
      const shown = S.outFindsAll ? finds.slice(0, 20) : finds.slice(0, 5);
      out += outMore('finds', 'Fresh from Sydney', 'Updated daily', '<ul class="out-finds">' + shown.map((a) => '<li><a href="' + esc(a.link) + '" target="_blank" rel="noopener noreferrer">' +
        '<span class="k">' + esc(a.src) + ' · ' + esc(L.fmtDay(a.date)) + (a.festive && xm ? ' · Festive' : '') + '</span><strong>' + esc(a.title) + '</strong>' + (a.blurb ? '<span class="muted">' + esc(a.blurb) + '</span>' : '') + '</a></li>').join('') + '</ul>' +
        (finds.length > 5 ? '<button class="link sm" data-act="outfinds">' + (S.outFindsAll ? 'Fewer' : 'See ' + (Math.min(20, finds.length) - 5) + ' more') + '</button>' : ''));
    }
    out += '<p class="hint out-foot">' + (P.updated ? 'Picks checked ' + esc(L.fmtDay(P.updated)) + '. ' : '') + (P.next && P.next >= t ? 'The next lot lands around ' + esc(L.fmtDay(P.next)) + '. ' : '') + 'Always check times on the organiser\'s page before you head out.</p>';
    return out;
  }
  /* One pick, full size, in a bottom sheet: everything about it, Let's go, Calendar, Map and Details, and Previous and
     Next through the list as it's showing now. */
  function outPickDialog(d) {
    const sc = outScope(), x = sc.all.filter((i) => i.key === d.key)[0];
    if (!x) return '';
    const t = sc.t, g = sc.G[x.key], mine = !!(g && g.who.indexOf(S.me) >= 0), i = sc.order.indexOf(x.key), n = sc.order.length;
    const rel = (s) => s === t ? 'Today · ' : s === L.addDays(t, 1) ? 'Tomorrow · ' : '';
    /* The date big, then the times: the picks' own words, without the date again, or else the start and end. */
    const big = x.date ? rel(x.date) + L.fmtDay(x.date) : (x.from > t ? 'From ' + L.fmtDay(x.from) : 'Till ' + L.fmtDay(x.to));
    let sub = x.when || '';
    if (x.date && sub.indexOf(L.fmtDay(x.date) + ', ') === 0) sub = sub.slice(L.fmtDay(x.date).length + 2);
    sub = sub.charAt(0).toUpperCase() + sub.slice(1);
    if (!sub) sub = x.date ? (x.start ? hm(x.start) + (x.end ? ' to ' + hm(x.end) : '') : '') : L.fmtDay(x.from) + ' to ' + L.fmtDay(x.to);
    const tags = (x.top ? '<span class="op-tag t-pick">' + icon('star') + 'Top pick</span>' : '') + (x.free ? '<span class="op-tag t-free">Free</span>' : '') +
      (x.near ? '<span class="op-tag t-near">Near home</span>' : '') + (x.kind ? '<span class="op-tag">' + esc(OUT_KINDS[x.kind]) + '</span>' : '') +
      (x.tbc ? '<span class="op-tag t-tbc">Date to be confirmed</span>' : '');
    const cost = x.cost && !(x.free && /^free$/i.test(x.cost)) ? x.cost : x.free ? 'Free' : '';
    return '<div class="op" data-swipe="outstep"><p class="op-when">' + esc(big) + '</p>' + (sub ? '<p class="op-sub">' + esc(sub) + '</p>' : '') +
      '<h2 id="dlgT">' + esc(x.title) + '</h2>' + (tags ? '<p class="op-tags">' + tags + '</p>' : '') +
      '<dl class="op-facts"><div><dt>' + icon('pin') + '<span class="out-vh">Where</span></dt><dd>' + esc(x.where) + (x.travel ? '<span>' + esc(x.travel) + '</span>' : '') + '</dd></div>' +
        (cost ? '<div><dt><span class="op-dollar" aria-hidden="true">$</span><span class="out-vh">Cost</span></dt><dd>' + esc(cost) + '</dd></div>' : '') + '</dl>' +
      (x.why ? '<p class="op-why">' + esc(x.why) + '</p>' : '') +
      (x.tip ? '<p class="op-tip"><strong>Tip:</strong> ' + esc(x.tip) + '</p>' : '') +
      (x.buzz ? '<p class="op-buzz">' + icon('chart') + '<span>' + esc(x.buzz) + (x.buzzUrl ? ' <a href="' + esc(x.buzzUrl) + '" target="_blank" rel="noopener noreferrer">Source</a>' : '') + '</span></p>' : '') +
      (g ? '<p class="op-who">' + g.who.map((p) => av(p, true)).join('') + '<span>' + esc(outWho(g)) + '</span></p>' : '') +
      (S.readOnly ? '' : '<button type="button" class="btn btn-primary btn-block op-go" data-act="outgo" data-arg="' + esc(x.key) + '" aria-pressed="' + mine + '">' + icon(mine ? 'check' : 'heart') + '<span>' + (mine ? 'Going' : 'Let\'s go') + '</span></button>') +
      '<div class="op-acts"><button type="button" class="op-act" data-act="outcal" data-arg="' + esc(x.key) + '">' + icon('cal') + '<span>Calendar</span></button>' +
        '<a class="op-act" href="' + esc(mapsUrl(x)) + '" target="_blank" rel="noopener noreferrer">' + icon('pin') + '<span>Map</span></a>' +
        (x.url ? '<a class="op-act" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + icon('arrow') + '<span>Details</span></a>' : '') + '</div>' +
      '<div class="op-nav"><button type="button" class="op-step" data-act="outstep" data-arg="-1" aria-label="Previous pick"' + (i > 0 ? '' : ' disabled') + '>' + icon('left') + '<span>Previous</span></button>' +
        '<span class="op-pos" aria-live="polite">' + (i >= 0 ? (i + 1) + ' of ' + n : '') + '</span>' +
        '<button type="button" class="op-step" data-act="outstep" data-arg="1" aria-label="Next pick"' + (i >= 0 && i < n - 1 ? '' : ' disabled') + '><span>Next</span>' + icon('right') + '</button></div>' +
      '<button type="button" class="btn btn-secondary btn-block op-close" data-act="dlgclose">Close</button></div>';
  }
  /* Back to the pick's sheet after the calendar choice, if that's where you came from. */
  function outBack() { const b = S.dialog && S.dialog.back; S.dialog = b && typeof b === 'object' ? { type: b.type, key: b.key } : null; }
  /* The day strip keeps its place when the page redraws, and the chosen day stays in view. */
  function outStripKeep() {
    const s = root.querySelector('.out-days');
    if (!s) return;
    s.scrollLeft = S.outDaysX || 0;
    const c = s.querySelector('[aria-pressed="true"]');
    if (c && (c.offsetLeft < s.scrollLeft || c.offsetLeft + c.offsetWidth > s.scrollLeft + s.clientWidth)) s.scrollLeft = Math.max(0, c.offsetLeft - 16);
    S.outDaysX = s.scrollLeft;
  }
  /* On Home: what we're going to this week, or else this week's top pick. */
  function outHomeCard() {
    if (!pilot('out')) return '';
    loadOut();
    const t = today(), G = goingMap(), wk = L.addDays(t, 6);
    const go = Object.keys(G).map((k) => Object.assign({ key: k }, G[k])).filter((v) => v.date && v.date >= t && v.date <= wk).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    const pick = go ? null : outItems().filter((x) => x.date && x.date <= wk && x.top).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    const v = go || pick;
    if (!v) return '';
    const when = v.date === t ? 'Tonight' : v.date === L.addDays(t, 1) ? 'Tomorrow' : L.fmtDay(v.date);
    return homeRow('go', 'out', festive(t) ? 'tree' : 'star', v.title, (go ? (go.who.length === 2 ? 'You\'re both going' : 'Going out') : 'Out and about') + ' · ' + when, 'hl-out');
  }
  function outCalDialog(d) {
    const x = outItems().filter((i) => i.key === d.key)[0];
    if (!x) return '';
    return '<h2 id="dlgT">Add to calendar</h2><p class="muted">' + esc(x.title) + ', ' + esc(x.when || (x.date ? L.fmtDay(x.date) : 'till ' + L.fmtDay(x.to))) + '</p>' +
      '<div class="out-calopts"><button class="btn btn-primary btn-block" data-act="outics" data-arg="' + esc(x.key) + '">' + icon('cal') + 'Apple Calendar</button>' +
      '<button class="btn btn-secondary btn-block" data-act="outgcal" data-arg="' + esc(x.key) + '">' + icon('cal') + 'Google Calendar</button></div>' +
      '<div class="dialog-actions"><button class="btn btn-secondary" data-act="dlgclose">Not now</button></div>';
  }

  /* ---------- deals ---------- */
  /* Sale days (a shop's regular sale, like a monthly 20% off Saturday) and this week's supermarket specials.
     Sale days, the watch list and what you're keen on live in hh/deals with the rest of your data. Specials come from
     deals.json, which a free GitHub job builds every morning from public sources. Each phone filters it, so nothing about
     the two of you goes into that file. */
  const SALE_IDEAS = [
    { key: 'luckymart', store: 'Lucky Mart', offer: 'Up to 20% off', where: 'Shop 2, 2 Wilkes Ave, Artarmon', rule: { k: 'nth', n: 2, dow: 6 },
      link: 'https://www.sushifactory.com.au/our-group/', note: 'Japanese grocer by Artarmon station. Its sale is the 2nd Saturday of every month.' }
  ];
  const DEALS_BASE = { sales: [], watch: [], keen: {}, list: [] };
  const centsOk = (v) => (typeof v === 'number' && isFinite(v) && v > 0 && v < 1e7 ? Math.round(v) : 0);
  const LINK_OK = /^https:\/\/(www\.)?(ozbargain\.com\.au|coles\.com\.au|woolworths\.com\.au|harrisfarm\.com\.au|umall\.com\.au|meatemporium\.com\.au|sushifactory\.com\.au|syd\.jfconline\.com\.au)\/[^\s"'<>]*$/;
  const linkOk = (u) => (LINK_OK.test(String(u || '')) ? String(u).slice(0, 300) : '');
  const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
  /* Specials read from our screenshots (see the reader further down): their categories match the shops' own, so they land in the right aisle. */
  const SNAP_CATS = ['Fruit & Veg', 'Meat & Seafood', 'Deli', 'Dairy, Eggs & Fridge', 'Bakery', 'Pantry', 'Freezer', 'Snacks & Confectionery', 'Drinks', 'Liquor',
    'Household', 'Health & Beauty', 'Baby', 'Pet', 'Other'];
  const SNAP_MAX = 400, SNAP_FILES = 12;
  const flat = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  /* Specials read from the shops' own websites in the browser on our laptop each week: Coles fresh food and Liquorland
     from Coles' (src/agent/coles-specials.js), Woolies fresh food from Woolworths' (src/agent/woolies-specials.js).
     Kept in hh/deals as one line each, so the pop-up job can read them too, with each shop's own week. */
  const WEB_SHOPS = ['Coles', 'Liquorland', 'Woolworths'], WEB_MAX = 2500;
  const WEB_PATHS = { Woolworths: /^\/shop\/productdetails\/\d+\/[a-z0-9-]+$/, other: /^\/product\/[a-z0-9.\-]+-\d+$/ };
  const webPath = (s, p) => ((WEB_PATHS[s] || WEB_PATHS.other).test(String(p || '')) ? String(p) : '');
  const webSite = (s) => (s === 'Woolworths' ? 'https://www.woolworths.com.au' : 'https://www.coles.com.au');
  const shopLabel = (s) => (s === 'Woolworths' ? 'Woolies' : s);
  function saleRule(r) {
    if (!r || typeof r !== 'object') return null;
    if (r.k === 'once') return ISO_DAY.test(r.date || '') ? { k: 'once', date: r.date } : null;
    if (r.k === 'weekly') return { k: 'weekly', dow: L.clamp(r.dow, 0, 6) };
    if (r.k === 'monthly') return { k: 'monthly', day: L.clamp(r.day, 1, 31) };
    if (r.k === 'nth') return { k: 'nth', n: L.clamp(r.n, 1, 5), dow: L.clamp(r.dow, 0, 6) };
    return null;
  }
  function dealsCfg() {
    const d = S.dealsDoc && typeof S.dealsDoc === 'object' ? S.dealsDoc : {};
    const days = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string' && ISO_DAY.test(x)).slice(-60) : []);
    return {
      sales: (Array.isArray(d.sales) ? d.sales : []).filter((x) => x && typeof x.id === 'string' && typeof x.store === 'string' && x.store.trim() && saleRule(x.rule)).slice(0, 30).map((x) => ({
        id: x.id.slice(0, 24), key: typeof x.key === 'string' ? x.key.slice(0, 24) : '', store: x.store.trim().slice(0, 40), offer: String(x.offer || '').slice(0, 60),
        where: String(x.where || '').slice(0, 80), note: String(x.note || '').slice(0, 160), link: linkOk(x.link), rule: saleRule(x.rule),
        keen: x.keen !== false, skip: days(x.skip), on: days(x.on)
      })),
      watch: (Array.isArray(d.watch) ? d.watch : []).filter((w) => typeof w === 'string' && w.trim()).map((w) => w.trim().slice(0, 30)).slice(0, 30),
      list: (Array.isArray(d.list) ? d.list : []).filter((x) => x && typeof x.id === 'string' && typeof x.n === 'string' && x.n.trim()).slice(0, 80).map((x) => ({
        id: x.id.slice(0, 24), n: x.n.trim().replace(/\s+/g, ' ').slice(0, 80), s: typeof x.s === 'string' ? x.s.trim().slice(0, 30) : '',
        p: centsOk(x.p), w: centsOk(x.w), link: linkOk(x.link), to: ISO_DAY.test(x.to || '') ? x.to : '', done: x.done === true
      })),
      snaps: (Array.isArray(d.snaps) ? d.snaps : []).filter((x) => x && typeof x.n === 'string' && x.n.trim() && centsOk(x.now) && ISO_DAY.test(x.to || '')).slice(-SNAP_MAX).map((x) => ({
        id: typeof x.id === 'string' ? x.id.slice(0, 24) : '', s: L.storeName(String(x.s || '').trim().replace(/\s+/g, ' ').slice(0, 40)) || 'Specials',
        n: x.n.trim().replace(/\s+/g, ' ').slice(0, 120), now: centsOk(x.now), was: centsOk(x.was), promo: String(x.promo || '').trim().replace(/\s+/g, ' ').slice(0, 30),
        cat: SNAP_CATS.indexOf(x.cat) >= 0 ? x.cat : 'Other', to: x.to, by: x.by === 'b' ? 'b' : 'a'
      }))
    };
  }
  /* Saved right away on this phone too, so a tap shows straight away instead of after the round trip. */
  function saveDeals(patch) {
    S.dealsDoc = Object.assign({}, S.dealsDoc || DEALS_BASE, clone(patch));
    return upsert('hh/deals', patch, DEALS_BASE);
  }
  /* Every sale day from one date to another, and whether you're keen on that one. */
  function saleDays(from, to) {
    const out = [];
    dealsCfg().sales.forEach((s) => {
      L.saleDates(s.rule, from, to).forEach((d) => out.push({ sale: s, date: d, keen: s.keen ? s.skip.indexOf(d) < 0 : s.on.indexOf(d) >= 0 }));
    });
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.sale.store.localeCompare(b.sale.store)));
  }
  const nextSale = (s, t) => L.saleDates(s.rule, t, L.addDays(t, 400))[0] || '';
  function saleIdeas() {
    const D = dealsCfg();
    return SALE_IDEAS.filter((x) => !D.sales.some((s) => s.key === x.key || s.store.toLowerCase() === x.store.toLowerCase()));
  }

  /* This week's specials file. On GitHub Pages it's next door on the repo's "deals" branch. Straight after a refresh,
     GitHub's API has the new file within a minute, where the plain link can take five. */
  function dealsUrl(fresh) {
    if (window.HH_DEALS_URL) return String(window.HH_DEALS_URL);
    const m = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname || ''), repo = (location.pathname || '').split('/').filter(Boolean)[0];
    if (!m || !repo) return '';
    return fresh ? 'https://api.github.com/repos/' + m[1] + '/' + repo + '/contents/deals.json?ref=deals' : 'https://raw.githubusercontent.com/' + m[1] + '/' + repo + '/deals/deals.json';
  }
  /* Only what the app expects gets through: plain text, whole cents, real dates, links to the stores and OzBargain. */
  /* Product photos from Harris Farm, Umall and Meat Emporium's Shopify stores: only plain image files on Shopify's image CDN, asked for
     at the size they're shown (three times over, for the iPhone's screen). */
  const IMG_OK = /^https:\/\/cdn\.shopify\.com\/s\/files\/[A-Za-z0-9_./%-]+\.(?:jpe?g|png|webp)(?:\?v=\d+)?$/i;
  const imgOk = (u) => (typeof u === 'string' && u.length <= 300 && IMG_OK.test(u) ? u : '');
  const thumb = (x, px) => (x && x.img ? '<img class="sp-img" src="' + esc(x.img + (x.img.indexOf('?') >= 0 ? '&' : '?') + 'width=' + px * 3) + '" alt="" width="' + px + '" height="' + px + '" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '');
  function cleanFeed(j) {
    if (!j || typeof j !== 'object' || j.v !== 1) return null;
    const str = (x, n) => String(x == null ? '' : x).slice(0, n), int = (x) => (typeof x === 'number' && isFinite(x) ? Math.round(x) : 0), day = (x) => (ISO_DAY.test(x || '') ? x : '');
    const src = (x) => (x && typeof x === 'object' ? { ok: x.ok === true, stale: x.stale === true, from: day(x.from), to: day(x.to), link: linkOk(x.link), n: int(x.n) } : { ok: false });
    const so = j.sources && typeof j.sources === 'object' ? j.sources : {};
    return {
      updated: str(j.updated, 40),
      sources: { ozb: src(so.ozb), report: src(so.report), harris: src(so.harris), umall: src(so.umall), meat: src(so.meat), jfc: src(so.jfc), tcn: src(so.tcn) },
      specials: (Array.isArray(j.specials) ? j.specials : []).slice(0, 1500).filter((x) => x && typeof x.n === 'string' && x.n.trim() && int(x.now) > 0).map((x) => ({
        s: L.storeName(str(x.s, 40)), n: str(x.n, 120), was: int(x.was), now: int(x.now), off: L.clamp(int(x.off), 0, 99), cat: str(x.cat, 40), last: str(x.last, 40),
        link: linkOk(x.link), img: imgOk(x.img), src: x.src === 'hf' || x.src === 'um' || x.src === 'me' || x.src === 'jf' ? x.src : 'hp', to: day(x.to)
      })),
      deals: (Array.isArray(j.deals) ? j.deals : []).slice(0, 150).filter((x) => x && typeof x.t === 'string' && x.t.trim()).map((x) => ({
        id: str(x.id, 12), t: str(x.t, 160), s: str(x.s, 40), link: linkOk(x.link), from: day(x.from), to: day(x.to), votes: int(x.votes), hp: x.hp === true, tcn: x.tcn === true
      })),
      tcn: cleanTcn(j.tcn, str, int, day)
    };
  }
  /* The Card Network's gift cards: which shops each card is taken at, and its deals. */
  const CARD_LINK_OK = /^https:\/\/([a-z0-9-]+\.)?(thecardnetwork\.com\.au|card\.gift|choicecard\.gift)(\/[^\s"'<>]*)?$/i;
  function cleanTcn(x, str, int, day) {
    const o = x && typeof x === 'object' ? x : {}, names = (a, n, len) => (Array.isArray(a) ? a : []).filter((s) => typeof s === 'string' && s.trim()).slice(0, n).map((s) => s.trim().slice(0, len));
    const cards = (Array.isArray(o.cards) ? o.cards : []).slice(0, 40).filter((c) => c && typeof c.n === 'string' && c.n.trim()).map((c) => {
      const shops = names(c.shops, 200, 60);
      return { n: str(c.n.trim(), 40), link: CARD_LINK_OK.test(String(c.link || '')) ? String(c.link).slice(0, 200) : '', shops, top: names(c.top, 20, 60).filter((s) => shops.indexOf(s) >= 0),
        note: shops.length ? '' : str(c.note, 300).trim() };
    }).filter((c) => c.shops.length || c.note);
    const deals = (Array.isArray(o.deals) ? o.deals : []).slice(0, 20).filter((d) => d && typeof d.t === 'string' && d.t.trim()).map((d) => ({
      id: str(d.id, 12), t: str(d.t, 160), s: str(d.s, 40), link: linkOk(d.link), from: day(d.from), to: day(d.to), votes: int(d.votes),
      off: L.clamp(int(d.off), 0, 90), back: L.clamp(int(d.back), 0, 90), cards: names(d.cards, 20, 30)
    }));
    return { asAt: day(o.asAt), cards, deals };
  }
  function loadFeed(force) {
    const url = dealsUrl();
    if (!url || S.feedBusy || (!force && S.feedAt && Date.now() - S.feedAt < 30 * 60000)) return;
    S.feedBusy = true;
    fetch(url, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : Promise.reject(r.status === 404 ? 'none' : 'net')))
      .then((j) => { const f = cleanFeed(j); if (!f) throw 'bad'; S.feed = f; S.feedErr = null; lsSet('hh.deals', JSON.stringify(j)); },
        (e) => { S.feedErr = e === 'none' ? 'none' : 'net'; })
      .catch(() => { S.feedErr = 'bad'; })
      .then(() => { S.feedBusy = false; S.feedAt = Date.now(); refreshDeals(); if (S.settings && S.me) safeRender(); });
  }
  /* Which list a special belongs to: Harris Farm's and Meat Emporium's run for the specials week, Umall's carry their own end day. */
  const feedKey = (x) => (x.src === 'hf' ? 'harris' : x.src === 'me' ? 'meat' : x.src === 'jf' ? 'jfc' : 'report');
  /* Specials from our screenshots that haven't ended, shaped like the lists' own. */
  let snapMemo = { doc: undefined, day: '', list: [] };
  function snapSpecials() {
    const t = today();
    if (snapMemo.doc === S.dealsDoc && snapMemo.day === t) return snapMemo.list;
    const list = dealsCfg().snaps.filter((x) => x.to >= t).map((x) => ({ s: x.s, n: x.n, was: x.was > x.now ? x.was : 0, now: x.now,
      off: x.was > x.now ? L.clamp(Math.round((1 - x.now / x.was) * 100), 0, 99) : 0, cat: x.cat, last: '', link: '', img: '', src: 'snap', to: x.to, promo: x.promo, id: x.id, by: x.by }));
    snapMemo = { doc: S.dealsDoc, day: t, list };
    return list;
  }
  /* The same thing named two ways, like the half-price list's "Chicken Garlic Kyiv – From the Deli" and Woolworths'
     own "Woolworths Chicken Garlic Kyiv From The Deli each": at the same shop and price, every word of the shorter name
     is in the longer one. Two flavours at one price ("Shiraz", "Merlot") stay two things. */
  const NAME_SKIP = /^(woolworths|coles|each|from|the|and|or|of|with|per)$/;
  const nameWords = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length > 1 && !NAME_SKIP.test(w));
  function sameThing(a, b) {
    const A = new Set(nameWords(a)), B = new Set(nameWords(b)), small = A.size <= B.size ? A : B, big = small === A ? B : A;
    if (small.size < 2) return false;
    for (const w of small) if (!big.has(w)) return false;
    return true;
  }
  /* Specials whose week hasn't ended, then ours from screenshots and from the shops' websites, leaving out any already there.
     Worked out once for each change to the lists, so the many places that ask stay quick with a thousand or more. */
  let spMemo = { feed: undefined, doc: undefined, day: '', list: [] };
  function specialsNow() {
    const F = S.feed, t = today();
    if (spMemo.feed === F && spMemo.doc === S.dealsDoc && spMemo.day === t) return spMemo.list;
    const live = (k) => { const s = F.sources[k]; return !!(s && s.to && s.to >= t); };
    let list = F ? F.specials.filter((x) => (x.src === 'um' ? !!x.to && x.to >= t : live(feedKey(x)))) : [];
    const snaps = snapSpecials(), web = webSpecials();
    if (snaps.length || web.length) {
      const have = new Set(list.map((x) => x.s + '|' + flat(x.n))), byPrice = {};
      const priceKey = (x) => x.s + '|' + x.now + '|' + (x.was || 0);
      const note = (x) => { const k = priceKey(x); (byPrice[k] = byPrice[k] || []).push(x.n); };
      list.forEach(note);
      /* A website's own lines are each a different product, so they're only checked against the lists and screenshots. */
      const fresh = (mark) => (x) => {
        const k = x.s + '|' + flat(x.n);
        if (have.has(k) || (byPrice[priceKey(x)] || []).some((n) => sameThing(n, x.n))) return false;
        have.add(k);
        if (mark) note(x);
        return true;
      };
      list = list.concat(snaps.filter(fresh(true)), web.filter(fresh(false)));
    }
    spMemo = { feed: F, doc: S.dealsDoc, day: t, list };
    return list;
  }
  /* GitHub often runs the morning refresh hours late. When a list here has run out (Umall's picks end on Tuesdays and
     Fridays, the rest on Tuesdays), the app starts the refresh itself with the token kept for instant pop-ups, at most
     every two hours from each phone, and looks for the new lists over the next few minutes. The refresh then sends
     any pop-ups that are due, like the week's top specials. */
  const DUE_NAMES = { report: 'Coles and Woolies', harris: 'Harris Farm', umall: 'Umall', meat: 'Meat Emporium', jfc: 'JFC Online' };
  function dealsDue() {
    const F = S.feed, t = today();
    return F ? Object.keys(DUE_NAMES).filter((k) => { const s = F.sources[k]; return !!(s && s.ok && s.to && s.to < t); }) : [];
  }
  function refreshDeals() {
    const tok = ghToken(), last = Number(lsGet('hh.dealsKick') || 0);
    if (!tok || S.dealsFetch || !dealsDue().length || Date.now() - last < 2 * 3600e3) return;
    lsSet('hh.dealsKick', String(Date.now()));
    startJob(tok, 'deals.yml').then((st) => {
      if (st === -1) lsSet('hh.dealsKick', '');
      if (!jobOk(st)) return;
      const polls = window.HH_FEED_POLLS || [90, 180, 300, 480];
      S.dealsFetch = dealsDue();
      polls.forEach((sec, i) => setTimeout(() => pollFeed(i === polls.length - 1), sec * 1000));
      if (S.settings && S.me) safeRender();
    });
  }
  function pollFeed(lastTry) {
    if (!S.dealsFetch) return;
    fetch(dealsUrl(true), { cache: 'no-store', headers: window.HH_DEALS_URL ? {} : { Accept: 'application/vnd.github.raw' } })
      .then((r) => (r.ok ? r.json() : null)).then((j) => {
        const f = j && cleanFeed(j);
        if (f) { S.feed = f; S.feedErr = null; S.feedAt = Date.now(); lsSet('hh.deals', JSON.stringify(j)); }
      }, () => {})
      .then(() => {
        if (lastTry || !dealsDue().length) S.dealsFetch = null;
        if (S.settings && S.me) safeRender();
      });
  }
  /* Shops you actually go to, from this past year of shared spends: Coles 19 trips and so on. */
  function shopVisits() {
    const since = L.addDays(today(), -365), n = {};
    S.entries.forEach((e) => {
      if (!isDaily(e) || e.date < since) return;
      const raw = String(e.title || '').trim(), s = L.storeName(raw);
      if (s && s !== raw) n[s] = (n[s] || 0) + 1;
      else if (/^(coles|woolworths|aldi|costco|iga)$/i.test(raw)) n[L.storeName(raw)] = (n[L.storeName(raw)] || 0) + 1;
    });
    return n;
  }
  /* How rare this price is: the half-price list notes when each item was last half price. */
  function rareWeeks(x) {
    const s = String(x.last || '').trim();
    if (!s || x.src === 'hf') return 0;
    if (/never|first/i.test(s)) return 99;
    return L.weeksSince(s) || 0;
  }
  const rareLabel = (w) => (w >= 99 ? 'First time at half price' : 'First time in ' + w + ' weeks');
  /* Aisles, from the categories on the half-price list. Everything from Harris Farm counts as fresh. */
  const AISLES = [['pantry', 'Pantry', /^(pantry|bakery|deli|dairy, eggs & fridge)$/i], ['fresh', 'Fresh', /^fruit & veg$/i],
    ['meat', 'Meat and seafood', /^(poultry, meat & seafood|meat & seafood)$/i],
    ['snacks', 'Snacks', /^snacks & confectionery$/i], ['drinks', 'Drinks', /^(drinks|beer, wine & spirits|liquor)$/i], ['freezer', 'Freezer', /^freezer$/i],
    ['cleaning', 'Cleaning', /^(cleaning & maintenance|household|home & lifestyle|pet)$/i], ['health', 'Health and beauty', /^(health & beauty|personal care|baby)$/i]];
  function aisleOf(x) {
    if (x.src === 'hf') return 'fresh';
    for (let i = 0; i < AISLES.length; i++) if (AISLES[i][2] && AISLES[i][2].test(x.cat || '')) return AISLES[i][0];
    return 'other';
  }
  /* Liquorland has a thousand or so things on special on Coles' website most weeks, mostly small cuts and "any 2 for"
     wine deals, so the list shows its ones 20% off or more, plus anything on our watch list. The rest still count for
     the watch list (a word added mid-week finds them) and a search still finds them. */
  const LIQ_MIN_OFF = 20;
  let shownMemo = { list: null, watch: '', out: [] };
  function specialsShown() {
    const all = specialsNow(), watch = dealsCfg().watch;
    if (shownMemo.list === all && shownMemo.watch === watch.join('|')) return shownMemo.out;
    const out = all.filter((x) => !(x.src === 'web' && x.s === 'Liquorland' && (x.off || 0) < LIQ_MIN_OFF && !L.watchHits(x.n, watch).length));
    shownMemo = { list: all, watch: watch.join('|'), out };
    return out;
  }
  /* Specials after the shop, watch-list and search filters, before the aisle one. */
  function spBase() {
    const D = dealsCfg(), q = String(S.spQuery || '').trim().toLowerCase();
    let list = q ? specialsNow() : specialsShown();
    if (S.spStore !== 'all') list = list.filter((x) => x.s === S.spStore);
    if (S.spWatch) list = list.filter((x) => L.watchHits(x.n, D.watch).length);
    if (q) list = list.filter((x) => (x.n + ' ' + x.cat).toLowerCase().indexOf(q) >= 0);
    return list;
  }
  function spFiltered() {
    const list = S.spAisle === 'all' ? spBase() : spBase().filter((x) => aisleOf(x) === S.spAisle);
    return spSorted(L.sortSpecials(list, dealsCfg().watch));
  }
  /* The sort button beside the filters. Best for us is the usual order: our watch list first, then the biggest
     discounts. The others keep that order for ties. Harris Farm only gives its special price, so it has no saving. */
  const SP_SORTS = [['best', 'Best for us'], ['save', 'Biggest saving'], ['off', 'Biggest % off'], ['low', 'Lowest price'], ['az', 'A to Z']];
  const sortName = (k) => (SP_SORTS.filter((o) => o[0] === k)[0] || SP_SORTS[0])[1];
  function spSorted(list) {
    const k = S.spSort, num = { save: (x) => (x.was > x.now ? x.was - x.now : 0), off: (x) => x.off || 0, low: (x) => -x.now }[k];
    if (num) return list.slice().sort((a, b) => num(b) - num(a));
    if (k === 'az') return list.slice().sort((a, b) => a.n.localeCompare(b.n, 'en-AU', { sensitivity: 'base' }));
    return list;
  }
  /* ---------- the weekend shopping list ---------- */
  /* Kept with the watch list in hh/deals, so both phones share it. Specials carry their price and when the special ends. */
  const spKey = (x) => (x.src || '') + '|' + x.s + '|' + x.n;
  const findSpecial = (k) => specialsNow().filter((x) => spKey(x) === k)[0] || null;
  const listKey = (i) => (i.s || '') + '|' + String(i.n).toLowerCase();
  let listMemo = { doc: undefined, keys: null };
  function onList(x) {
    if (listMemo.doc !== S.dealsDoc) listMemo = { doc: S.dealsDoc, keys: new Set(dealsCfg().list.filter((i) => !i.done).map(listKey)) };
    return listMemo.keys.has(listKey(x));
  }
  function specialEnd(x) {
    if (x.src === 'um' || x.src === 'snap' || x.src === 'web') return x.to || '';
    const F = S.feed, src = F && F.sources[feedKey(x)];
    return (src && ISO_DAY.test(src.to || '') && src.to) || '';
  }
  /* When a special's list starts, if that's after today: next week's half-price list is sometimes all there is. */
  function specialStart(x) {
    if (x.src === 'um' || x.src === 'snap' || x.src === 'web') return '';
    const F = S.feed, src = F && F.sources[feedKey(x)], f = src && ISO_DAY.test(src.from || '') ? src.from : '';
    return f > today() ? f : '';
  }
  /* A starting word for the watch list from a product name: the first few words, without the size. */
  function watchWord(n) {
    const w = String(n || '').replace(/\b\d+(\.\d+)?\s*(g|kg|ml|l|lt|pk|pack|ea|each)\b/gi, ' ').replace(/\b\d+\s*x\s*\d+\w*/gi, ' ').replace(/[^\w'&-]+/g, ' ').trim().split(/\s+/).filter(Boolean);
    return w.slice(0, 3).join(' ').slice(0, 30);
  }
  function saveList(list) { saveDeals({ list: list.slice(-80) }); }
  function addToList(it) {
    const D = dealsCfg(), k = listKey(it);
    if (D.list.some((i) => !i.done && listKey(i) === k)) return false;
    saveList(D.list.filter((i) => listKey(i) !== k).concat([Object.assign({ id: uid('l'), s: '', p: 0, w: 0, link: '', to: '', done: false }, it)]));
    return true;
  }
  const addBtn = (x) => (S.readOnly ? '' : '<button class="sp-add' + (onList(x) ? ' on' : '') + '" data-act="spitem" data-arg="' + esc(spKey(x)) + '" aria-label="' +
    esc((onList(x) ? 'On the weekend list: ' : 'Add to a list: ') + x.n) + '">' + icon(onList(x) ? 'check' : 'plus') + '</button>');
  function spItemDialog(d) {
    const x = findSpecial(d.key), head = (t) => '<div class="dlg-head"><h2 id="dlgT">' + esc(t) + '</h2><button class="icon-btn" data-act="dlgclose" aria-label="Close">' + icon('close') + '</button></div>';
    if (!x) return head('That special has finished') + '<p class="muted">The specials have moved on since. Have a look at this week\'s.</p><div class="dialog-actions"><button class="btn btn-primary" data-act="dlgclose">Done</button></div>';
    const k = esc(spKey(x)), on = onList(x), words = L.watchHits(x.n, dealsCfg().watch), end = specialEnd(x);
    const line = '<p class="muted">' + esc([shopLabel(x.s), L.fmt(x.now) + (x.was > x.now ? ', was ' + L.fmt(x.was) : ''), x.promo || '', end ? 'special till ' + L.fmtDay(end) : ''].filter(Boolean).join(' · ')) + '</p>' +
      (x.src === 'snap' ? '<p class="hint">Read from ' + esc(poss(nm(x.by))) + ' screenshot.' + (S.readOnly ? '' : ' <button class="link sm" data-act="snapdel" data-arg="' + esc(x.id) + '">Got it wrong? Take it off</button>') + '</p>' : '');
    return head(x.n) + (x.img ? '<div class="sp-item-head">' + thumb(x, 88) + line + '</div>' : line) +
      '<div class="item-acts">' +
      (on ? '<button class="btn btn-secondary btn-block" data-act="listoff" data-arg="' + k + '">' + icon('check') + 'On the weekend list. Take it off</button>'
        : '<button class="btn btn-primary btn-block" data-act="listadd" data-arg="' + k + '">' + icon('cart') + 'Add to our weekend list</button>') +
      (words.length ? '<p class="hint">On the watch list as ' + esc(listNames(words)) + '.</p>'
        : '<button class="btn btn-secondary btn-block" data-act="watchfor" data-arg="' + k + '">' + icon('bell') + 'Put it on the watch list</button>') +
      (x.link ? '<a class="link sm" href="' + esc(x.link) + '" target="_blank" rel="noopener">See it at ' + esc(shopLabel(x.s)) + '</a>' : '') + '</div>';
  }
  /* Two links under each item still to get: the same thing searched for at Coles and at Woolies, to see what it costs on the shelf. */
  function checkPrice(i) {
    const u = i.done ? null : L.priceLinks(i.n);
    return u ? '<span class="sl-chk"><span>Check price</span><a href="' + esc(u.coles) + '" target="_blank" rel="noopener" aria-label="Search for ' + esc(i.n) + ' at Coles">Coles</a>' +
      '<a href="' + esc(u.woolies) + '" target="_blank" rel="noopener" aria-label="Search for ' + esc(i.n) + ' at Woolies">Woolies</a></span>' : '';
  }
  function shopListDialog() {
    const D = dealsCfg(), t = today(), list = D.list, left = list.filter((i) => !i.done), ticked = list.length - left.length, sum = left.reduce((a, i) => a + i.p, 0);
    const groups = {};
    list.forEach((i) => { (groups[i.s] = groups[i.s] || []).push(i); });
    const order = Object.keys(groups).sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)));
    const row = (i) => '<li class="sl-row' + (i.done ? ' done' : '') + '">' +
      '<button class="sl-tick" role="checkbox" aria-checked="' + i.done + '" data-act="listtick" data-arg="' + esc(i.id) + '" aria-label="' + esc(i.n) + '">' + (i.done ? icon('check') : '') + '</button>' +
      '<span class="sl-main"><span class="sl-n">' + esc(i.n) + '</span>' +
      (i.w > i.p || i.to ? '<span class="k">' + esc([i.w > i.p ? 'was ' + L.fmt(i.w) : '', i.to ? (i.to < t ? 'special has finished' : 'special till ' + L.fmtDay(i.to)) : ''].filter(Boolean).join(' · ')) + '</span>' : '') + '</span>' +
      (i.p ? '<span class="sl-p">' + L.fmt(i.p) + '</span>' : '<span></span>') +
      (S.readOnly ? '' : '<button class="sl-del" data-act="listdel" data-arg="' + esc(i.id) + '" aria-label="Take ' + esc(i.n) + ' off the list">' + icon('close') + '</button>') + checkPrice(i) + '</li>';
    return '<div class="dlg-head"><h2 id="dlgT">Weekend shopping list</h2><button class="icon-btn" data-act="dlgclose" aria-label="Close">' + icon('close') + '</button></div>' +
      '<p class="muted">' + (list.length ? (left.length ? left.length + ' to get' + (sum ? ', about <strong>' + L.fmt(sum) + '</strong> at the special prices' : '') + '.' : 'All ticked off.')
        : 'Nothing on it yet. Tap + on any special in Deals to add it, or add your own below.') + '</p>' +
      order.map((g) => '<p class="sp-sec">' + esc(g ? shopLabel(g) : 'Anywhere') + '</p><ul class="sl-list">' + groups[g].map(row).join('') + '</ul>').join('') +
      (S.readOnly ? '' : '<div class="watch-add"><label class="sr" for="listIn">Add to the list</label><input class="input" id="listIn" maxlength="60" placeholder="Add something else, like bread" autocomplete="off" enterkeyhint="done" data-bind="listNew" data-enter="listnew" value="' + esc(S.listNew) + '">' +
        '<button class="btn btn-secondary btn-small" data-act="listnew">Add</button></div>') +
      '<div class="dialog-actions">' + (ticked && !S.readOnly ? '<button class="btn btn-secondary" data-act="listclear">Clear ' + ticked + ' ticked</button>' : '') + '<button class="btn btn-primary" data-act="dlgclose">Done</button></div>';
  }
  /* ---------- specials from screenshots ---------- */
  /* Coles and Liquorland don't let other sites read their specials, so we bring them in ourselves: screenshots of a shop's
     specials page (or Safari's full-page PDF of it) go to Gemini, which reads each product and price the way it reads
     receipts. They're kept in hh/deals for both phones until their last day, and join the watch list and pop-ups. */
  const SPECIALS_PROMPT = 'These are screenshots, or a saved page, of the specials in an Australian shop\'s app or website, such as Coles, Woolworths, ALDI or Liquorland. ' +
    'Read every product on special that is shown in full: its name with the brand and size, the special price, the usual price, any deal words, and the best category. ' +
    'Give the shop, and the last day of the specials if it is shown. Leave out ads, banners, recipes, and products that are cut off or not on special. If there are no specials, give no items.';
  function specialsSchema() {
    return { type: 'object', properties: {
      shop: { type: 'string', description: 'The shop these specials are from, such as Coles or Liquorland. Empty if it is not shown.' },
      ends: { type: 'string', description: 'The last day of these specials as YYYY-MM-DD, or empty if it is not shown.' },
      items: { type: 'array', items: { type: 'object', properties: {
        name: { type: 'string', description: 'The product with its brand and size, as written. For example: Coles Australian Pork Loin Chops 1kg.' },
        price: { type: 'number', description: 'The special price for one, in dollars.' },
        was: { type: 'number', description: 'The usual price for one in dollars, as shown, or the special price plus the saving when it says Save $3. Otherwise 0.' },
        deal: { type: 'string', description: 'Deal words shown on it, such as Half price, 2 for $10 or Save $3. Empty if there are none.' },
        category: { type: 'string', enum: SNAP_CATS } }, required: ['name', 'price', 'was', 'deal', 'category'] } }
    }, required: ['shop', 'ends', 'items'] };
  }
  const isPdf = (f) => /pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || '');
  /* A screenshot keeps its full size, so small print stays readable. A PDF goes as it is, up to Gemini's limit. */
  function shotData(file) {
    if (!isPdf(file)) return shrinkPhoto(file, true).then((data) => ({ data, mime: 'image/jpeg' }));
    if (file.size > 14e6) { const e = new Error('too big'); e.big = true; return Promise.reject(e); }
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res({ data: String(r.result || '').split(',')[1] || '', mime: 'application/pdf' });
      r.onerror = () => { const e = new Error('photo'); e.photo = true; rej(e); };
      r.readAsDataURL(file);
    });
  }
  function snapError(e) {
    if (e && e.big) return 'That PDF is too big to send. Take screenshots of the page instead.';
    if (e && e.photo) return 'That screenshot couldn\'t be opened. Try another one.';
    const m = receiptError(e);
    return /^Couldn't read that receipt/.test(m) ? 'Couldn\'t read those specials. Try a clearer screenshot.' : m.replace(' Type this one in, or try again later.', ' Try again later.');
  }
  /* What Gemini read, tidied: whole cents, a known category, and each product once (screenshots overlap as you scroll). */
  function snapItems(j, seen) {
    const cents = (v) => Math.round((typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[^0-9.-]/g, ''))) * 100) || 0;
    return (Array.isArray(j && j.items) ? j.items : []).slice(0, 150).map((x) => {
      const n = String((x && x.name) || '').trim().replace(/\s+/g, ' ').slice(0, 120), now = cents(x && x.price), was = cents(x && x.was);
      return { n, now, was: was > now ? was : 0, promo: String((x && x.deal) || '').trim().replace(/\s+/g, ' ').slice(0, 30), cat: SNAP_CATS.indexOf(x && x.category) >= 0 ? x.category : 'Other', on: true };
    }).filter((x) => {
      const k = flat(x.n);
      if (!k || x.now <= 0 || x.now >= 1e6 || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  /* Reads each file in turn, so a long scroll of screenshots shows how far it's got. A file that can't be read is skipped;
     if Gemini itself says no (not set up, App Check, its limit), the rest would fail the same way, so it stops. */
  function startSnaps(files) {
    const list = files.filter(Boolean).slice(0, SNAP_FILES);
    if (!list.length) return;
    const d = { type: 'snaps', tok: uid('s'), busy: true, n: list.length, at: 1, form: null, fails: 0, last: null, err: null, why: '', fix: '', error: null };
    const t = today(), seen = new Set(), form = { shop: '', to: '', items: [] }, skipped = files.length - list.length;
    S.dialog = d;
    render();
    const mine = () => S.dialog === d;
    const done = () => {
      d.busy = false;
      if (form.items.length) {
        if (!form.to) form.to = L.specialsWeek(t).to;
        d.form = form; d.skipped = skipped;
      } else {
        const e = d.last;
        d.err = e ? snapError(e) : 'No specials in ' + (list.length > 1 ? 'those' : 'that') + '. Screenshot the shop\'s specials page, with the prices showing.';
        d.why = e && !e.photo && !e.big ? errDetail(e) : '';
        d.fix = e && !S.readOnly && /appCheck\/|app ?check|attestation/i.test(String(e.code || '') + ' ' + String(e.message || '')) ? 'aitoken' : '';
      }
      render();
    };
    const next = (i) => {
      if (!mine()) return;
      if (i >= list.length) { done(); return; }
      if (d.at !== i + 1) { d.at = i + 1; render(); }
      shotData(list[i]).then((x) => aiRead(SPECIALS_PROMPT, specialsSchema(), x.data, x.mime)).then((j) => {
        const shop = L.storeName(String((j && j.shop) || '').trim().replace(/\s+/g, ' ').slice(0, 40)), ends = String((j && j.ends) || '');
        if (!form.shop && shop) form.shop = shop;
        if (!form.to && ISO_DAY.test(ends) && ends >= t && ends <= L.addDays(t, 60)) form.to = ends;
        form.items = form.items.concat(snapItems(j, seen));
        next(i + 1);
      }, (e) => {
        d.fails++; d.last = e;
        next(e && (e.photo || e.big) ? i + 1 : list.length);
      });
    };
    next(0);
  }
  const snapLabel = (n) => (n ? 'Add ' + n + (n === 1 ? ' special' : ' specials') : 'Tick the ones to add');
  function snapsDialog(d) {
    const head = '<div class="dlg-head"><h2 id="dlgT">' + (d.form ? 'Check the specials' : 'Reading the specials') + '</h2><button class="icon-btn" data-act="dlgclose" aria-label="Close">' + icon('close') + '</button></div>';
    if (d.busy) {
      return head + '<div class="rcp-busy" role="status"><span class="spin" aria-hidden="true"></span><p><strong>' + (d.n > 1 ? 'Reading ' + d.at + ' of ' + d.n : 'Reading the screenshot') + '</strong></p>' +
        '<p class="muted">Gemini is reading each product and its price. It takes a few seconds for each one.</p></div>';
    }
    const again = (t) => '<label class="btn btn-secondary file-btn">' + t + '<input type="file" accept="image/*,application/pdf" multiple data-change="snapfile" aria-label="Choose screenshots of a shop\'s specials"></label>';
    if (d.err) {
      return head + '<p class="err-text" role="alert">' + esc(d.err) + '</p>' + (d.why ? '<p class="hint err-why">Details: ' + esc(d.why) + '</p>' : '') + '<div class="dialog-actions">' +
        (d.fix === 'aitoken' ? '<button class="btn btn-secondary" data-act="dlgclose">Not now</button><button class="btn btn-primary" data-act="aitoken">Set it up</button>' : again('Try other screenshots')) + '</div>';
    }
    const f = d.form, n = f.items.filter((x) => x.on).length, t = today();
    const rows = f.items.map((x, i) => '<li><label class="snap-row"><input type="checkbox" data-bind="dialog.form.items.' + i + '.on" data-change="snapcount"' + (x.on ? ' checked' : '') + '>' +
      '<span class="snap-main"><span class="snap-n">' + esc(x.n) + '</span><span class="k">' + esc([x.cat, x.promo].filter(Boolean).join(' · ')) + '</span></span>' +
      '<span class="sp-price"><span class="sp-now">' + L.fmt(x.now) + '</span>' + (x.was > x.now ? '<s class="sp-was"><span class="sr">was </span>' + L.fmt(x.was) + '</s>' : '') + '</span></label></li>').join('');
    const missed = d.fails ? (d.fails === 1 ? ' One file couldn\'t be read.' : ' ' + d.fails + ' files couldn\'t be read.') : '';
    return head + '<p class="muted">Gemini found ' + f.items.length + (f.items.length === 1 ? ' special' : ' specials') + '. Untick any it got wrong.' + esc(missed) +
      (d.skipped ? ' It read the first ' + SNAP_FILES + ' files. Add the rest after.' : '') + '</p>' +
      '<div class="row2"><label class="field"><span>Shop</span><input class="input" id="snapShop" maxlength="40" autocomplete="off" placeholder="Coles" data-bind="dialog.form.shop" value="' + esc(f.shop) + '"></label>' +
      '<label class="field"><span>On special till</span><input class="input" id="snapTo" type="date" min="' + t + '" max="' + L.addDays(t, 60) + '" data-bind="dialog.form.to" value="' + esc(f.to) + '"></label></div>' +
      '<ul class="snap-list">' + rows + '</ul>' +
      (d.error ? '<p class="err-text" role="alert">' + esc(d.error) + '</p>' : '') +
      '<div class="dialog-actions"><button class="btn btn-primary" id="snapGo" data-act="snapsave">' + snapLabel(n) + '</button></div>';
  }
  /* Saved with the rest of hh/deals. The same product from the same shop replaces the one before, and finished ones go. */
  function saveSnaps() {
    const d = S.dialog, f = d && d.form;
    if (!f) return;
    const t = today(), shop = L.storeName(String(f.shop || '').trim().replace(/\s+/g, ' ').slice(0, 40)), to = String(f.to || ''), pick = f.items.filter((x) => x.on);
    const stop = (m) => { d.error = m; render(); };
    if (!shop) return stop('Enter the shop.');
    if (!ISO_DAY.test(to) || to < t) return stop('Pick the last day of these specials.');
    if (!pick.length) return stop('Tick at least one special.');
    const key = (x) => x.s + '|' + flat(x.n), by = S.me === 'b' ? 'b' : 'a';
    const add = pick.map((x) => ({ id: uid('s'), s: shop, n: x.n, now: x.now, was: x.was > x.now ? x.was : 0, promo: x.promo, cat: x.cat, to, by }));
    const fresh = new Set(add.map(key));
    saveDeals({ snaps: dealsCfg().snaps.filter((x) => x.to >= t && !fresh.has(key(x))).concat(add).slice(-SNAP_MAX) });
    Object.assign(S, { dialog: null, spStore: shop, spAisle: 'all', spWatch: false, spQuery: '', spAll: false });
    toast('Added ' + add.length + (add.length === 1 ? ' special' : ' specials') + ' from ' + shopLabel(shop));
    render();
  }
  /* ---------- specials from the shops' websites ---------- */
  /* Once a week, the browser on our laptop reads Coles' fresh food and Liquorland specials from Coles' own pages, then
     Woolies' fresh food from Woolworths', and each time opens the app with them packed into the link after the #
     (src/agent/coles-specials.js and woolies-specials.js). They wait on this device until we're signed in and the
     household has loaded, then go into hh/deals for both phones, replacing those shops' last week's and leaving the
     others' as they are. */
  function webHash() {
    const m = /^#web=([A-Za-z0-9_-]{20,})$/.exec(location.hash || '');
    if (!m) return false;
    lsSet('hh.webIn', JSON.stringify({ at: Date.now(), d: m[1] }));
    S.view = 'deals';
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* fine either way */ }
    return true;
  }
  function unpackWeb(b64) {
    return Promise.resolve().then(() => {
      if (typeof DecompressionStream !== 'function') throw new Error('This browser can\'t unpack them.');
      const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/')), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    }).then((t) => { if (t.length > 3e6) throw new Error('too big'); return JSON.parse(t); });
  }
  /* Only what the app expects: Coles, Liquorland or Woolies, plain text without tabs, whole cents, a known aisle, a product
     link on that shop's own website. */
  function webLines(j) {
    const clean = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
    const seen = new Set(), out = [];
    (j && j.v === 1 && Array.isArray(j.items) ? j.items : []).slice(0, WEB_MAX).forEach((x) => {
      if (!Array.isArray(x)) return;
      const s = L.storeName(clean(x[0], 40)), n = clean(x[1], 120), now = centsOk(x[2]), was = centsOk(x[3]), k = s + '|' + flat(n);
      if (WEB_SHOPS.indexOf(s) < 0 || !flat(n) || !now || seen.has(k)) return;
      seen.add(k);
      out.push([s, n, now, was > now ? was : 0, clean(x[4], 40), SNAP_CATS.indexOf(x[5]) >= 0 ? x[5] : 'Other', clean(x[6], 30), webPath(s, x[7])].join('\t'));
    });
    return out;
  }
  const lineShop = (l) => l.slice(0, l.indexOf('\t'));
  /* Each shop's last read: when, on whose laptop and till when it's on special. Before Woolies joined there was one of
     each for the lot, and the lot was Coles and Liquorland. */
  function webShops(w) {
    const out = {};
    if (!w || typeof w !== 'object') return out;
    const sh = w.shops && typeof w.shops === 'object' ? w.shops : null;
    WEB_SHOPS.forEach((s) => {
      const x = sh ? sh[s] : (s === 'Woolworths' ? null : w);
      if (x && typeof x === 'object' && ISO_DAY.test(x.to || '')) out[s] = { at: typeof x.at === 'string' ? x.at : '', by: x.by === 'b' ? 'b' : 'a', to: x.to, n: Number(x.n) || 0 };
    });
    return out;
  }
  /* The website specials: one shared copy for every household, read on the owner's laptop. Before households they
     lived in hh/deals. */
  const webDoc = () => (S.hid ? S.webDoc || (S.dealsDoc && S.dealsDoc.web) : S.dealsDoc && S.dealsDoc.web) || null;
  /* If the shared copy isn't there yet (the other phone moved the household across), the owner's own copy fills it. */
  function seedShared() {
    if (!S.hid || !S.isAdmin || !S.sharedLoaded || S.webDoc || S.readOnly || !S.dealsDoc || !S.dealsDoc.web || seedShared.done) return;
    seedShared.done = true;
    S.db.doc('/shared/web').set(S.dealsDoc.web).catch(noop);
  }
  const webMine = () => !S.hid || S.isAdmin || !!(S.house && S.house.legacy);
  let webBusy = false;
  function webPending() {
    if (webBusy || S.mode !== 'firebase' || !S.me || S.readOnly || !S.hhLoaded || (S.hid && !S.adminChecked)) return;
    let st = null;
    try { st = JSON.parse(lsGet('hh.webIn') || 'null'); } catch (e) { st = null; }
    if (!st || typeof st.d !== 'string') return;
    lsSet('hh.webIn', '');
    if (S.hid && !S.isAdmin) { S.dialog = { type: 'webdone', err: 'Shop specials can only be read in on the laptop of the person who runs Two of Us.' }; safeRender(); return; }
    if (!(Date.now() - Number(st.at) < 3 * 864e5)) return;
    webBusy = true;
    unpackWeb(st.d).then((j) => {
      const lines = webLines(j);
      if (!lines.length) throw new Error('There were no specials in it.');
      /* The shops this read covered, even one with nothing on special this week; an older reader just sends its lines. */
      const read = (Array.isArray(j.shops) ? j.shops : []).map((s) => L.storeName(String(s))).filter((s) => WEB_SHOPS.indexOf(s) >= 0);
      lines.forEach((l) => { if (read.indexOf(lineShop(l)) < 0) read.push(lineShop(l)); });
      const t = today(), to = L.specialsWeek(t).to, at = new Date().toISOString(), prev = webDoc(), before = webShops(prev), shops = {}, per = {};
      /* Each shop's specials replace only its own last ones: a Woolies read leaves Coles' as they are, and the other way round. */
      Object.keys(before).forEach((s) => { if (read.indexOf(s) < 0 && before[s].to >= t) shops[s] = before[s]; });
      read.forEach((s) => { shops[s] = { at, by: S.me, to, n: lines.filter((l) => lineShop(l) === s).length }; });
      const kept = (prev && Array.isArray(prev.items) ? prev.items : []).filter((l) => typeof l === 'string' && read.indexOf(lineShop(l)) < 0 && !!shops[lineShop(l)]);
      lines.forEach((l) => { const f = l.split('\t'), k = f[0] === 'Liquorland' ? f[0] : f[0] + '|' + f[5]; per[k] = (per[k] || 0) + 1; });
      const web = { at, by: S.me, to: Object.keys(shops).map((s) => shops[s].to).sort().pop() || to, items: lines.concat(kept).slice(0, WEB_MAX), shops };
      let save;
      if (S.hid) {
        S.webDoc = web;
        save = enqueue('/shared/web', (ref) => ref.set(web));
      } else save = saveDeals({ web });
      /* Noted on this browser too, for each shop, so the weekly run's Thursday catch-up can see Wednesday's went in. */
      let last = null;
      try { last = JSON.parse(lsGet('hh.webLast') || 'null'); } catch (e) { last = null; }
      const lastShops = last && last.shops && typeof last.shops === 'object' ? last.shops
        : last && ISO_DAY.test(last.to || '') ? { Coles: { at: last.at, to: last.to, n: 0 }, Liquorland: { at: last.at, to: last.to, n: 0 } } : {};
      read.forEach((s) => { lastShops[s] = { at, to, n: shops[s].n }; });
      lsSet('hh.webLast', JSON.stringify({ at, to, n: lines.length, shops: lastShops }));
      S.dialog = { type: 'webdone', n: lines.length, per, to, shops: read };
      S.spStore = 'all'; S.spAisle = 'all'; S.spWatch = false; S.spQuery = ''; S.spAll = false;
      /* The deals refresh runs the pop-ups after it, so a watch-list match from Coles pops up now, not tomorrow morning. */
      const tok = ghToken();
      if (tok) startJob(tok, 'deals.yml');
      return save;
    }).catch((e) => { S.dialog = { type: 'webdone', err: String((e && e.message) || 'That link couldn\'t be read.').slice(0, 160) }; })
      .then(() => { webBusy = false; safeRender(); });
  }
  let webMemo = { doc: undefined, day: '', list: [] };
  function webSpecials() {
    const t = today();
    const w = webDoc();
    if (webMemo.doc === w && webMemo.day === t) return webMemo.list;
    const sh = webShops(w), list = [];
    if (w && Array.isArray(w.items)) {
      w.items.slice(0, WEB_MAX).forEach((line) => {
        if (typeof line !== 'string') return;
        const f = line.split('\t'), s = L.storeName(f[0]), info = sh[s], now = centsOk(Number(f[2])), was = centsOk(Number(f[3])), path = webPath(s, f[7]);
        if (WEB_SHOPS.indexOf(s) < 0 || !info || info.to < t || !f[1] || !now) return;
        list.push({ s, n: f[1].slice(0, 120), was: was > now ? was : 0, now, off: was > now ? L.clamp(Math.round((1 - now / was) * 100), 0, 99) : 0,
          cat: SNAP_CATS.indexOf(f[5]) >= 0 ? f[5] : 'Other', sub: String(f[6] || '').slice(0, 30), last: '', link: path ? linkOk(webSite(s) + path) : '',
          img: '', src: 'web', to: info.to, promo: String(f[4] || '').slice(0, 40) });
      });
    }
    webMemo = { doc: w, day: t, list };
    return list;
  }
  /* When each website's specials were last read, and on whose laptop, while they're still running. */
  function webInfo() {
    const sh = webShops(webDoc()), live = {};
    webSpecials().forEach((x) => { live[x.s] = true; });
    const one = (s) => (live[s] && sh[s] && sh[s].at ? { at: sh[s].at, by: sh[s].by } : null);
    return { coles: one('Coles') || one('Liquorland'), ww: one('Woolworths') };
  }
  const WEB_NAMES = { 'Coles|Fruit & Veg': 'Coles fruit and veg', 'Coles|Meat & Seafood': 'Coles meat and seafood', Liquorland: 'Liquorland',
    'Woolworths|Fruit & Veg': 'Woolies fruit and veg', 'Woolworths|Meat & Seafood': 'Woolies meat and seafood' };
  function webDoneDialog(d) {
    const head = '<div class="dlg-head"><h2 id="dlgT">' + (d.err ? 'Those specials didn\'t come through' : 'This week\'s specials are in') + '</h2>' +
      '<button class="icon-btn" data-act="dlgclose" aria-label="Close">' + icon('close') + '</button></div>';
    if (d.err) return head + '<p class="err-text" role="alert" id="webDone" data-ok="0">' + esc(d.err) + '</p><div class="dialog-actions"><button class="btn btn-primary" data-act="dlgclose">OK</button></div>';
    const parts = Object.keys(d.per).map((k) => d.per[k] + ' ' + (WEB_NAMES[k] || 'other ' + shopLabel(k.split('|')[0])));
    const wwOnly = (d.shops || []).length > 0 && (d.shops || []).every((s) => s === 'Woolworths');
    return head + '<p id="webDone" data-ok="1" data-n="' + d.n + '" role="status">Saved ' + d.n + ' specials for both phones: ' + esc(listNames(parts)) + '. On special till ' + esc(L.fmtDay(d.to)) + '.</p>' +
      '<p class="hint">' + (wwOnly ? 'Read from Woolworths\' website. Coles\' specials stay as they were, and watch-list matches pop up as usual.'
        : 'Read from Coles\' website. Deals shows Liquorland\'s ' + LIQ_MIN_OFF + '% off or more, plus anything on our watch list, which pops up as usual. A search finds the rest.') + '</p>' +
      '<div class="dialog-actions"><button class="btn btn-primary" data-act="dlgclose">See them</button></div>';
  }
  function snapAdd() {
    if (!snapReady()) return '';
    return '<div class="sp-snap"><label class="btn btn-secondary btn-block file-btn">' + icon('image') + 'Add specials from screenshots' +
      '<input type="file" accept="image/*,application/pdf" multiple data-change="snapfile" aria-label="Choose screenshots of a shop\'s specials"></label>' +
      '<p class="hint">For a shop the lists miss, like ALDI or IGA: screenshot its specials page and Gemini reads in each product and price.</p></div>';
  }
  function spRow(x, words) {
    const hit = L.watchHits(x.n, words).length > 0, w = rareWeeks(x), st = specialStart(x);
    const name = x.link ? '<a class="sp-n" href="' + esc(x.link) + '" target="_blank" rel="noopener">' + esc(x.n) + '</a>' : '<span class="sp-n">' + esc(x.n) + '</span>';
    return '<li class="sp-row' + (hit ? ' hit' : '') + (S.readOnly ? '' : ' has-add') + (x.img ? ' has-img' : '') + '">' + thumb(x, 48) + '<span class="sp-main">' +
      '<span class="k sp-meta">' + esc([shopLabel(x.s), x.sub || x.cat, st ? 'from ' + L.fmtDay(st) : ''].filter(Boolean).join(' · ')) + (hit ? ' · <span class="sp-tag">On our list</span>' : '') + '</span>' + name +
      (w >= 8 || x.src === 'snap' ? '<span class="sp-tags">' + (w >= 8 ? '<span class="tag rare">' + esc(rareLabel(w)) + '</span>' : '') +
        (x.src === 'snap' ? '<span class="tag snap">From a screenshot</span>' : '') + '</span>' : '') + '</span>' +
      '<span class="sp-price"><span class="sp-now">' + L.fmt(x.now) + '</span><span class="sp-was-line">' + (x.was > x.now ? 'was <s class="sp-was">' + L.fmt(x.was) + '</s>' : '') +
      (x.was > x.now && (x.off || x.src === 'hf' || x.promo) ? ' · ' : '') +
      (x.off ? '<span class="sp-off">' + x.off + '% off</span>' : x.src === 'hf' ? '<span class="sp-off">Special</span>' : x.promo ? '<span class="sp-off">' + esc(x.promo) + '</span>' : '') + '</span></span>' + addBtn(x) + '</li>';
  }
  /* With no filter on, a few rarely-cheap picks and a button for the lot; otherwise the list itself. */
  function spListHtml() {
    const D = dealsCfg(), list = spFiltered(), q = String(S.spQuery || '').trim();
    if (!list.length) return '<p class="muted sp-none">' + (q ? 'Nothing on special matches that this week.' : 'Nothing here this week.') + '</p>';
    if (!S.spAll && !q && S.spAisle === 'all' && !S.spWatch && S.spSort === 'best') {
      const rare = list.filter((x) => rareWeeks(x) >= 8).sort((a, b) => rareWeeks(b) - rareWeeks(a) || b.off - a.off).slice(0, 3), rest = list.filter((x) => rare.indexOf(x) < 0).slice(0, 8);
      return (rare.length ? '<div class="sp-rare"><p class="sp-sec">Rarely this cheap <span>Not half price for months</span></p><ul class="sp-list">' + rare.map((x) => spRow(x, D.watch)).join('') + '</ul></div>' : '') +
        (rest.length ? '<p class="sp-sec">Top specials <span>' + (D.watch.length ? 'Our list first, then the biggest discounts' : 'Biggest discounts first') + '</span></p><ul class="sp-list">' + rest.map((x) => spRow(x, D.watch)).join('') + '</ul>' : '') +
        (list.length > rare.length + rest.length ? '<button class="btn btn-secondary btn-block sp-more" data-act="spmore">See all ' + list.length + ' specials</button>' : '');
    }
    const shown = S.spAll ? list.slice(0, 500) : list.slice(0, 40);
    return (S.spSort !== 'best' ? '<p class="sp-sec">' + esc(sortName(S.spSort)) + ' first <button class="link sm" data-act="spsortbest">Back to best for us</button></p>' : '') + '<ul class="sp-list">' + shown.map((x) => spRow(x, D.watch)).join('') + '</ul>' +
      (list.length > shown.length ? '<button class="btn btn-secondary btn-block sp-more" data-act="spmore">Show all ' + list.length + '</button>'
        : S.spAll && !q && S.spAisle === 'all' && !S.spWatch ? '<button class="btn btn-secondary btn-block sp-more" data-act="spmore">Show fewer</button>' : '');
  }
  function agoLabel(iso) {
    const t = Date.parse(iso || '');
    if (!t) return '';
    const mins = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (mins < 60) return mins <= 1 ? 'just now' : mins + ' minutes ago';
    const d = new Date(t), day = L.ymd(d), hm = d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '').toLowerCase();
    return day === today() ? 'at ' + hm + ' today' : day === L.addDays(today(), -1) ? 'yesterday at ' + hm : 'on ' + L.fmtDay(day);
  }
  function feedWhy() {
    return !dealsUrl() ? 'Specials show here in the app on your phones.' : S.feedBusy || !S.feedAt ? 'Getting this week\'s specials.'
      : S.feedErr === 'none' ? 'The deals job hasn\'t run yet. It runs every morning, and the specials change on Wednesdays.' : 'This week\'s specials couldn\'t be reached. Check your connection.';
  }
  /* Everything on special this week, with shop and aisle filters and a search. */
  function everythingCard() {
    const F = S.feed, every = specialsNow(), all = specialsShown(), q0 = String(S.spQuery || '').trim();
    const head = (n) => '<div class="card-head"><h2>Everything on special</h2>' + (n ? '<span class="k">' + n + ' this week</span>' : '') + '</div>';
    if (!F && !all.length) {
      return '<section class="card bold specials" id="spCard">' + head(0) + '<p class="muted">' + esc(feedWhy()) + '</p>' +
        (S.feedErr === 'net' || S.feedErr === 'bad' ? '<button class="link sm" data-act="feedretry">Try again</button>' : '') + snapAdd() + '</section>';
    }
    const fetching = S.dealsFetch && S.dealsFetch.length ? '<p class="hint sp-fetch" role="status">Getting the new lists from ' + esc(listNames(S.dealsFetch.map((k) => DUE_NAMES[k]))) + '. They\'ll show here in a minute or two.</p>' : '';
    if (!all.length) return '<section class="card bold specials" id="spCard">' + head(0) + (fetching || '<p class="muted">This week\'s specials haven\'t come through yet. The new ones come in on Wednesday mornings.</p>') + snapAdd() + '</section>';
    const counts = {};
    (q0 ? every : all).forEach((x) => { counts[x.s] = (counts[x.s] || 0) + 1; });
    const visits = shopVisits(), stores = Object.keys(counts).sort((a, b) => (visits[b] || 0) - (visits[a] || 0) || counts[b] - counts[a]);
    if (S.spStore !== 'all' && !counts[S.spStore]) S.spStore = 'all';
    /* Search, then two drop-downs, the shop and the category (with our watch list as one of them), and the sort button.
       Unfiltered, each shows its name, which fits beside the sort button on a phone. */
    const D = dealsCfg(), q = String(S.spQuery || '').trim().toLowerCase();
    const pre = (q ? every : all).filter((x) => (S.spStore === 'all' || x.s === S.spStore) && (!q || (x.n + ' ' + x.cat).toLowerCase().indexOf(q) >= 0)), ac = {};
    pre.forEach((x) => { const a = aisleOf(x); ac[a] = (ac[a] || 0) + 1; });
    const wn = D.watch.length ? pre.filter((x) => L.watchHits(x.n, D.watch).length).length : 0;
    if (S.spAisle !== 'all' && !ac[S.spAisle]) S.spAisle = 'all';
    const aisles = AISLES.map((a) => [a[0], a[1]]).concat([['other', 'Other']]).filter((a) => ac[a[0]]);
    const opt = (v, label, n, on) => '<option value="' + esc(v) + '"' + (on ? ' selected' : '') + '>' + esc(label) + (n == null ? '' : ' · ' + n) + '</option>';
    /* A drop-down that shows its own short label, with the phone's picker over it: the list can say All categories
       while the closed one says Categories, which fits beside the sort button. */
    const pick = (id, act, name, shown, options) => '<label class="sp-pick" for="' + id + '"><span class="sp-pick-t">' + esc(shown) + '</span>' +
      '<select id="' + id + '" data-change="' + act + '" aria-label="' + esc(name) + '">' + options + '</select></label>';
    const cat = S.spWatch ? 'watch' : S.spAisle;
    /* Shops as a row of chips, the ones we go to most first. */
    const chip = (v, label, n) => '<button type="button" class="chip sm" data-act="spstore" data-arg="' + esc(v) + '" aria-pressed="' + (S.spStore === v) + '">' + esc(label) + ' <span class="n">' + n + '</span></button>';
    const shopChips = '<div class="chips sp-shops hscroll" role="group" aria-label="Shop">' + chip('all', 'All', (q ? every : all).length) + stores.map((x) => chip(x, shopLabel(x), counts[x])).join('') + '</div>';
    return '<section class="specials sp-open" id="spCard"><h2 class="sr">Everything on special</h2>' + shopChips + fetching +
      '<div class="sp-filters">' +
      '<label class="sr" for="spQ">Search specials</label><input class="input sp-search" id="spQ" type="search" placeholder="Search ' + every.length + (every.length === 1 ? ' special' : ' specials') + '" autocomplete="off" enterkeyhint="search" data-bind="spQuery" data-input="spsearch" value="' + esc(S.spQuery) + '">' +
      pick('spCat', 'spcatsel', 'Category', cat === 'all' ? 'Categories' : cat === 'watch' ? 'Our watch list · ' + wn : ((aisles.filter((a) => a[0] === cat)[0] || [0, 'Categories'])[1] + ' · ' + ac[cat]),
        opt('all', 'All categories', null, cat === 'all') + (D.watch.length ? opt('watch', 'Our watch list', wn, cat === 'watch') : '') + aisles.map((a) => opt(a[0], a[1], ac[a[0]], cat === a[0])).join('')) +
      '<label class="sp-sort' + (S.spSort !== 'best' ? ' on' : '') + '" for="spSort">' + icon('sort') + '<span class="sr">Sort by</span>' +
        '<select id="spSort" data-change="spsortsel" aria-label="Sort by, now ' + esc(sortName(S.spSort)) + '">' + SP_SORTS.map((o) => opt(o[0], o[1], null, S.spSort === o[0])).join('') + '</select></label>' +
      '</div>' +
      '<div id="spList">' + spListHtml() + '</div>' + snapAdd() + '</section>';
  }
  /* For each word on the watch list, what matches it this week: specials first, best first, then OzBargain posts. */
  function watchByWord() {
    const D = dealsCfg(), F = S.feed, t = today();
    if (!F) return [];
    const sp = specialsNow(), deals = F.deals.filter((d) => !d.hp && (!d.to || d.to >= t));
    return D.watch.map((w) => {
      const hits = L.sortSpecials(sp.filter((x) => L.watchHits(x.n, [w]).length), [w]);
      const dh = deals.filter((d) => L.watchHits(d.t + ' ' + d.s, [w]).length).map((d) => ({ n: d.t, s: L.storeName(d.s), link: d.link, deal: true, now: 0, was: 0 }));
      return { w, hits: hits.concat(dh), sp: hits.length };
    });
  }
  const thingsLine = (on) => (on.length === 1 ? cap1(on[0].w) + ' is on special' : on.length + ' things we buy are on special');
  /* The watch list's best deal for each word. */
  function matchesCard() {
    const D = dealsCfg();
    if (!D.watch.length) {
      return '<section class="card matches"><p class="k">Our watch list</p><h2>Tell it what we buy</h2><p class="muted">Add things like coffee or Weet-Bix. When one is on special it shows here, goes to the top of the specials, and our phones pop up when the new specials come in.</p>' +
        (S.readOnly ? '' : '<button class="btn btn-secondary btn-block" style="margin-top:14px" data-act="watchopen">Add to the watch list</button>') + '</section>';
    }
    if (!S.feed) return '';
    const by = watchByWord(), on = by.filter((x) => x.hits.length), none = by.filter((x) => !x.hits.length);
    const m = on.reduce((a, x) => a + x.sp, 0), save = on.reduce((a, x) => a + (x.hits[0].was > x.hits[0].now ? x.hits[0].was - x.hits[0].now : 0), 0);
    const rows = on.map((x) => {
      const h = x.hits[0], name = h.link ? '<a class="match-n" href="' + esc(h.link) + '" target="_blank" rel="noopener">' + esc(h.n) + '</a>' : '<span class="match-n">' + esc(h.n) + '</span>';
      return '<li class="match-row' + (h.deal || S.readOnly ? '' : ' has-add') + (h.img ? ' has-img' : '') + '">' + thumb(h, 48) + '<span class="match-main">' + name + '<span class="match-meta"><span class="wpill">' + esc(x.w) + ' <span class="n">' + x.hits.length + '</span></span>' +
        '<span>' + esc([shopLabel(h.s), h.was > h.now ? 'was ' + L.fmt(h.was) : ''].filter(Boolean).join(' · ')) + '</span></span></span>' +
        '<span class="sp-price">' + (h.now ? '<span class="sp-now">' + L.fmt(h.now) + '</span>' : '') + '<span class="sp-off">' + (h.deal ? 'Deal' : h.off ? h.off + '% off' : 'Special') + '</span></span>' + (h.deal ? '' : addBtn(h)) + '</li>';
    }).join('');
    return '<section class="card matches" id="matchCard"><div class="match-head"><span class="news-ic" aria-hidden="true">' + icon('tag') + '</span><p class="k">On our watch list this week</p></div>' +
      '<h2>' + esc(on.length ? thingsLine(on) : 'Nothing we buy is on special this week') + '</h2>' +
      '<p class="muted">' + (on.length ? m + (m === 1 ? ' match' : ' matches') + (save ? '. The top pick of each saves <strong>' + L.fmt(save) + '</strong> on the usual price.' : '.') : 'New specials come in on Wednesday.') + '</p>' +
      (rows ? '<ul class="match-list">' + rows + '</ul>' : '') +
      (none.length && on.length ? '<p class="hint match-none">Nothing on special for ' + esc(listNames(none.map((x) => x.w))) + '.</p>' : '') +
      '<div class="match-btns">' + (m ? '<button class="btn btn-secondary" data-act="spwatch">See all ' + m + (m === 1 ? ' match' : ' matches') + '</button>' : '') +
      (S.readOnly ? '' : '<button class="btn btn-secondary" data-act="watchopen">' + icon('pencil') + 'Edit list</button>') + '</div></section>';
  }
  function watchDialog() {
    const D = dealsCfg(), count = {};
    watchByWord().forEach((x) => { count[x.w] = x.hits.length; });
    return '<div class="dlg-head"><h2 id="dlgT">Our watch list</h2><button class="icon-btn" data-act="dlgclose" aria-label="Close">' + icon('close') + '</button></div>' +
      '<p class="muted">Things we buy. When one is on special it goes to the top of Deals, and our phones pop up when the new specials come in.' + (S.feed ? ' The number is this week\'s matches.' : '') + '</p>' +
      '<div class="watch">' + (D.watch.length ? '<div class="chips">' + D.watch.map((w) => '<button class="chip sm' + (count[w] ? ' hit' : '') + '" data-act="watchdel" data-arg="' + esc(w) + '">' + esc(w) +
        (count[w] ? ' <span class="n">' + count[w] + '</span>' : '') + '<span aria-hidden="true">' + icon('close') + '</span><span class="sr">, remove</span></button>').join('') + '</div>'
        : '<p class="hint">Nothing on it yet. Add things you buy, like coffee or Weet-Bix.</p>') +
      (S.readOnly ? '' : '<div class="watch-add"><label class="sr" for="watchIn">Add to the watch list</label><input class="input" id="watchIn" maxlength="30" placeholder="Add something we buy" autocomplete="off" enterkeyhint="done" data-bind="watchNew" data-enter="watchadd" value="' + esc(S.watchNew) + '">' +
        '<button class="btn btn-secondary btn-small" data-act="watchadd">Add</button></div>') + '</div>' +
      '<div class="dialog-actions"><button class="btn btn-primary" data-act="dlgclose">Done</button></div>';
  }
  function dealsFoot() {
    const F = S.feed;
    if (!F) return '';
    const rep = F.sources.report, hf = F.sources.harris, srcs = [];
    if (rep.ok || rep.stale) srcs.push('Coles and Woolies from the weekly half-price list posted on ' + (rep.link ? '<a href="' + esc(rep.link) + '" target="_blank" rel="noopener">OzBargain</a>' : 'OzBargain'));
    if (hf.ok || hf.stale) srcs.push('Harris Farm from its online specials');
    if (F.sources.umall.ok || F.sources.umall.stale) srcs.push('Umall, Sydney\'s online Asian supermarket, from its half-price and weekly specials (delivery only)');
    if (F.sources.meat.ok || F.sources.meat.stale) srcs.push('Meat Emporium, Sydney\'s big meat market, from what its online shop has marked down');
    if (F.sources.jfc && (F.sources.jfc.ok || F.sources.jfc.stale) && F.sources.jfc.n > 0) srcs.push('JFC Online, the Japanese grocer, from what its Sydney online shop has marked down (delivery only)');
    const W = webInfo(), mine = webMine(), onLaptop = (x) => (mine ? 'read in the browser on ' + esc(poss(nm(x.by))) + ' laptop ' : 'read ') + esc(agoLabel(x.at));
    if (W.coles) srcs.push('Coles fresh food and Liquorland from Coles\' website (Liquorland\'s ' + LIQ_MIN_OFF + '% off or more' + (mine ? ', plus anything on our watch list' : '') + '), ' + onLaptop(W.coles));
    if (W.ww) srcs.push('Woolies fresh food from Woolworths\' website, ' + onLaptop(W.ww));
    return srcs.length ? '<p class="hint sp-src">' + srcs.join('. ') + '. Updated ' + esc(agoLabel(F.updated)) + '. Prices can differ by store.</p>' : '';
  }
  /* OzBargain deals at our shops or on the watch list, most votes first. */
  function ozbCard() {
    const F = S.feed, t = today();
    if (!F || !F.deals.length) return '';
    const D = dealsCfg(), shops = /^(Coles|Woolworths|Harris Farm|ALDI|Costco|IGA|Lucky Mart|Liquorland|Meat Emporium|United Meat Co|JFC)$/;
    const list = F.deals.filter((d) => !d.hp && (!d.to || d.to >= t)).map((d) => Object.assign({ shop: L.storeName(d.s), ours: L.watchHits(d.t + ' ' + d.s, D.watch).length > 0 }, d))
      .sort((a, b) => (b.votes || 0) - (a.votes || 0));
    if (!list.length) return '';
    const mine = list.filter((d) => shops.test(d.shop) || d.ours), shown = S.ozbAll ? list.slice(0, 40) : mine.slice(0, 5);
    return '<section class="card specials ozb"><div class="card-head"><h2>From OzBargain</h2><span class="k">' + list.length + (list.length === 1 ? ' deal' : ' deals') + '</span></div>' +
      '<p class="muted">Deals people posted for the shops we use, most votes first.</p>' +
      (shown.length ? '<ul class="ozb-list">' + shown.map((d) => '<li class="ozb-row"><span class="ozb-main">' + (d.link ? '<a class="ozb-t" href="' + esc(d.link) + '" target="_blank" rel="noopener">' + esc(d.t) + '</a>' : '<span class="ozb-t">' + esc(d.t) + '</span>') +
        '<span class="k">' + esc([shopLabel(d.shop || d.s), d.to ? 'ends ' + L.fmtDay(d.to) : ''].filter(Boolean).join(' · ')) + '</span>' + (d.ours ? '<span class="tag hit">On our list</span>' : '') + '</span>' +
        (d.votes > 0 ? '<span class="votes">' + icon('up') + d.votes + '<span class="sr"> votes</span></span>' : '') + '</li>').join('') + '</ul>'
        : '<p class="muted" style="margin-top:8px">Nothing for our shops right now.</p>') +
      (list.length > shown.length || S.ozbAll ? '<button class="link sm" style="margin-top:8px" data-act="ozball">' + (S.ozbAll ? 'Just our shops' : 'See all ' + list.length + ' grocery deals') + '</button>' : '') + '</section>';
  }
  /* The Card Network's gift cards: its deals while they run, a search for which cards a shop takes, and every card's
     shops, from OzBargain's gift card wiki. The cards taken at a kind of place, not a list of shops, are described. */
  const TCN_KINDS = [['TCN Good Food', 'Restaurants, cafes and bars, but not fast food'], ['TCN Cinema', 'Cinemas that take eftpos'],
    ['TCN Pamper', 'Hair and beauty salons, day spas, and hotels and resorts']];
  /* The cards taken at a kind of place: ours described simply, then any other the wiki describes by merchant category. */
  function tcnKinds(T) {
    const out = TCN_KINDS.map((k) => { const w = T.cards.filter((c) => c.n === k[0] && c.note)[0]; return [k[0], k[1], w ? w.note : '']; });
    const plain = (s) => s.replace(/^merchants around australia categori[sz]ed as\s*/i, '').replace(/\s*\(MCC \d+\)/g, '').replace(/\.\s*Gift card subject to[\s\S]*$/i, '').replace(/\.$/, '');
    T.cards.filter((c) => c.note && !TCN_KINDS.some((k) => k[0] === c.n)).forEach((c) => { const s = plain(c.note); out.push([c.n, s.charAt(0).toUpperCase() + s.slice(1), c.note]); });
    return out;
  }
  const tcnShort = (n) => String(n || '').replace(/^TCN\s+/i, '');
  function tcnLive() {
    const F = S.feed, t = today();
    return F && F.tcn ? F.tcn.deals.filter((d) => !d.to || d.to >= t) : [];
  }
  function tcnDealHtml(d, t) {
    const F = S.feed, byName = {}, popular = [];
    F.tcn.cards.forEach((c) => { byName[tcnShort(c.n).toLowerCase()] = c; });
    d.cards.forEach((n) => { const c = byName[n.toLowerCase()]; if (c) c.top.forEach((s) => { if (popular.indexOf(s) < 0) popular.push(s); }); });
    const what = d.off ? d.off + '% off' : d.back ? 'About ' + d.back + '% back in points' : 'Deal', shop = String(d.s || '').replace(/\s*\(.*$/, '').trim();
    const when = d.from && d.from > t ? 'From ' + L.fmtDay(d.from) + (d.to ? ' to ' + L.fmtDay(d.to) : '') : d.to ? 'Till ' + L.fmtDay(d.to) : '';
    const inner = '<span class="tcn-off">' + esc(what + (shop ? ' at ' + shopLabel(L.storeName(shop)) : '')) + '</span>' +
      '<span class="tcn-cards">' + esc(d.cards.length ? listNames(d.cards.map((n) => 'TCN ' + n)) : d.t) + '</span>' +
      (popular.length ? '<span class="k">Covers ' + esc(listNames(popular.slice(0, 6))) + '</span>' : '') + (when ? '<span class="k">' + esc(when) + '</span>' : '');
    return '<li class="tcn-deal' + (d.from && d.from > t ? ' soon' : '') + '">' + (d.link ? '<a class="tcn-deal-main" href="' + esc(d.link) + '" target="_blank" rel="noopener">' + inner + '</a>' : '<span class="tcn-deal-main">' + inner + '</span>') + '</li>';
  }
  function tcnListHtml() {
    const F = S.feed, T = F && F.tcn;
    if (!T) return '';
    const q = String(S.tcnQuery || '').trim().toLowerCase(), cards = T.cards.filter((c) => c.shops.length), allKinds = tcnKinds(T);
    if (q) {
      const hits = cards.map((c) => ({ c, m: c.shops.filter((s) => s.toLowerCase().indexOf(q) >= 0) })).filter((x) => x.m.length);
      const kinds = allKinds.filter((k) => k.join(' ').toLowerCase().indexOf(q) >= 0);
      if (!hits.length && !kinds.length) return '<p class="muted tcn-none">No TCN card lists “' + esc(S.tcnQuery.trim()) + '”.</p>';
      return '<p class="k tcn-count">' + (hits.length + kinds.length) + (hits.length + kinds.length === 1 ? ' card takes it' : ' cards take it') + '</p><ul class="tcn-list">' +
        hits.map((x) => '<li class="tcn-row hit"><span class="tcn-n">' + esc(x.c.n) + '</span><span class="k">' + esc(listNames(x.m.slice(0, 6))) + (x.m.length > 6 ? ' and ' + (x.m.length - 6) + ' more' : '') + '</span></li>').join('') +
        kinds.map((k) => '<li class="tcn-row hit"><span class="tcn-n">' + esc(k[0]) + '</span><span class="k">' + esc(k[1]) + '</span></li>').join('') + '</ul>';
    }
    const live = {}, t = today();
    tcnLive().filter((d) => !d.from || d.from <= t).forEach((d) => d.cards.forEach((n) => { live[n.toLowerCase()] = true; }));
    const list = cards.slice().sort((a, b) => (live[tcnShort(b.n).toLowerCase()] ? 1 : 0) - (live[tcnShort(a.n).toLowerCase()] ? 1 : 0) || b.top.length - a.top.length || b.shops.length - a.shops.length);
    const shown = S.tcnAll ? list : list.slice(0, 5);
    const row = (c) => {
      const open = S.tcnOpen === c.n, on = live[tcnShort(c.n).toLowerCase()];
      return '<li class="tcn-row' + (open ? ' open' : '') + '"><button class="tcn-head" data-act="tcnopen" data-arg="' + esc(c.n) + '" aria-expanded="' + open + '">' +
        '<span class="tcn-n">' + esc(c.n) + (on ? '<span class="tag hit">On special</span>' : '') + '</span><span class="k">' + c.shops.length + ' shops' + (c.top.length ? ', including ' + esc(listNames(c.top.slice(0, 3))) : '') + '</span>' + icon('arrow') + '</button>' +
        (open ? '<div class="tcn-shops"><p>' + c.shops.map((s) => (c.top.indexOf(s) >= 0 ? '<strong>' + esc(s) + '</strong>' : esc(s))).join(', ') + '</p>' +
          (c.link ? '<a class="link sm" href="' + esc(c.link) + '" target="_blank" rel="noopener">TCN’s own list for ' + esc(c.n) + '</a>' : '') + '</div>' : '') + '</li>';
    };
    return '<ul class="tcn-list">' + shown.map(row).join('') + (S.tcnAll ? allKinds.map((k) => '<li class="tcn-row kind"><span class="tcn-head"><span class="tcn-n">' + esc(k[0]) + '</span><span class="k">' + esc(k[1]) + '</span></span></li>').join('') : '') + '</ul>' +
      (list.length > 5 || allKinds.length ? '<button class="link sm tcn-more" data-act="tcnall">' + (S.tcnAll ? 'Fewer cards' : 'See all ' + (list.length + allKinds.length) + ' cards') + '</button>' : '');
  }
  function tcnSorted() {
    const t = today();
    return tcnLive().sort((a, b) => (a.from > t ? 1 : 0) - (b.from > t ? 1 : 0) || (b.off || b.back) - (a.off || a.back));
  }
  function tcnDealsHtml() {
    const t = today(), live = tcnSorted();
    return live.length ? '<ul class="tcn-deals">' + live.map((d) => tcnDealHtml(d, t)).join('') + '</ul>'
      : '<p class="muted">No TCN deals on right now. Your phones pop up when one of 10% or more starts.</p>';
  }
  /* Deals: TCN's deals while they run, and the way into its page. */
  function tcnCard() {
    const F = S.feed, T = F && F.tcn;
    if (!T || (!T.cards.length && !T.deals.length)) return '';
    const live = tcnSorted();
    return '<section class="card specials tcn" id="tcnCard"><div class="card-head"><h2>TCN gift cards</h2>' + (live.length ? '<span class="pill">' + live.length + (live.length === 1 ? ' deal' : ' deals') + '</span>' : '') + '</div>' +
      tcnDealsHtml() + '<button class="btn btn-secondary btn-block tcn-open" data-act="go" data-arg="tcn">' + icon('tag') + 'Where to use them, and the best way to pay</button></section>';
  }
  /* ---------- the TCN page ---------- */
  /* What we earn and what it's worth, to weigh paying as usual against TCN cards bought on special at Coles or
     Woolworths, and against paying with Qantas Points. Amex Platinum earns 2.25 points a dollar and moves to Qantas at
     2 to 1; the shared card earns at its own rates (Altitude Qantas Black: 0.8 at supermarkets, 0.4 elsewhere). A
     Qantas Point is valued at 1.3c, a fair flight value; points spent on gift cards get about 0.5c (Qantas sells a $50
     TCN card for 10,030 points). */
  const TCN_PTS = { amexRate: 2.25, amexToQantas: 2, qantasC: 1.3, qantasPerDollar: 10030 / 50 };
  function tcnRates() {
    const c = cfg().card, pr = L.CARD_PRESETS.qantas, r = c.earns === 'qantas' && c.rates && c.rates.everyday != null ? c.rates : pr.rates;
    return { everyday: Number(r.everyday) || pr.rates.everyday, other: Number(r.other) || pr.rates.other };
  }
  function tcnCalc(amount, off, pay) {
    const A = Math.max(0, amount), paid = A * (1 - off / 100), R = tcnRates(), amex = pay === 'amex';
    const value = amex ? TCN_PTS.qantasC / TCN_PTS.amexToQantas : TCN_PTS.qantasC, unit = amex ? 'Amex points' : 'Qantas Points';
    const row = (key, label, spend, rate, note) => { const pts = Math.round(spend * rate), worth = pts * value / 100; return { key, label, pay: spend, pts, unit, worth, net: spend - worth, note }; };
    const qp = Math.round(A * TCN_PTS.qantasPerDollar);
    return [
      row('usual', 'Pay as usual', A, amex ? TCN_PTS.amexRate : R.other, 'At the shop, on ' + (amex ? 'the Amex' : 'the shared card')),
      row('tcn', 'TCN cards at ' + off + '% off', paid, amex ? TCN_PTS.amexRate : R.everyday, 'Bought at the supermarket on ' + (amex ? 'the Amex' : 'the shared card') + ', then used at the shop'),
      { key: 'points', label: 'Pay with Qantas Points', pay: 0, pts: qp, unit: 'Qantas Points', spent: true, worth: qp * TCN_PTS.qantasC / 100, net: qp * TCN_PTS.qantasC / 100, note: 'A TCN card from Qantas Marketplace. Those points would be worth more on flights' }
    ];
  }
  function tcnCalcHtml() {
    const live = tcnSorted().filter((d) => d.off > 0 && (!d.from || d.from <= today())), deal = live[0];
    const amt = parseFloat(String(S.tcnAmt || '').replace(/[$,\s]/g, '')), A = amt > 0 ? Math.min(amt, 100000) : 100;
    const offIn = parseFloat(S.tcnOff), off = offIn > 0 && offIn < 60 ? Math.round(offIn) : deal ? deal.off : 15;
    const rows = tcnCalc(A, off, S.tcnPay === 'card' ? 'card' : 'amex'), best = rows.reduce((b, r) => (r.net < b.net ? r : b), rows[0]), usual = rows[0];
    const money = (x) => '$' + x.toFixed(2).replace(/\.00$/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return '<p class="k tcn-for">' + (amt > 0 ? '' : 'For example, ') + 'spending ' + money(A) + ' at a shop a TCN card covers' + (deal && !(offIn > 0) ? ', with ' + deal.off + '% off on now' : '') + ':</p>' +
      '<ul class="tcn-calc">' + rows.map((r) => '<li class="tcn-opt' + (r === best ? ' best' : '') + '"><div class="tcn-opt-top"><span class="tcn-opt-n">' + esc(r.label) + '</span>' + (r === best ? '<span class="tag hit">Best</span>' : '') + '</div>' +
        '<p class="k">' + esc(r.note) + '</p>' +
        '<dl class="tcn-nums"><div><dt>You pay</dt><dd>' + money(r.pay) + '</dd></div>' +
        '<div><dt>' + (r.spent ? 'Points used' : 'Points back') + '</dt><dd>' + r.pts.toLocaleString('en-AU') + ' <span>' + esc(r.unit) + ', about ' + money(r.worth) + '</span></dd></div>' +
        '<div><dt>' + (r.spent ? 'Real cost' : 'Cost after points') + '</dt><dd>' + money(r.net) + (r.key !== 'usual' ? ' <span>' + (r.net < usual.net ? money(usual.net - r.net) + ' less' : money(r.net - usual.net) + ' more') + '</span>' : '') + '</dd></div></dl></li>').join('') + '</ul>';
  }
  function viewTcn() {
    const F = S.feed, T = F && F.tcn, back = '<button class="back-link" data-act="go" data-arg="deals">' + icon('left') + 'Deals</button>';
    const head = '<header class="top"><div>' + back + '<h1 class="title">TCN gift cards</h1></div></header>';
    if (!T || (!T.cards.length && !T.deals.length)) return head + '<section class="card"><p class="muted">TCN’s deals and cards haven’t come through yet. They come in with the rest of the deals.</p></section>';
    const live = tcnSorted(), c = cfg().card;
    return head +
      '<section class="card specials tcn" id="tcnDeals"><div class="card-head"><h2>On special</h2>' + (live.length ? '<span class="pill">' + live.length + (live.length === 1 ? ' deal' : ' deals') + '</span>' : '') + '</div>' + tcnDealsHtml() + '</section>' +
      '<section class="card tcn" id="tcnPay"><div class="card-head"><h2>Best way to pay</h2></div>' +
        '<div class="tcn-inputs"><label class="field"><span class="k">How much will you spend?</span><input class="input" id="tcnAmt" inputmode="decimal" placeholder="$100" autocomplete="off" data-bind="tcnAmt" data-input="tcncalc" value="' + esc(S.tcnAmt) + '"></label>' +
        '<label class="field"><span class="k">Discount</span><input class="input" id="tcnOff" inputmode="numeric" placeholder="' + ((live.filter((d) => d.off > 0)[0] || {}).off || 15) + '%" autocomplete="off" data-bind="tcnOff" data-input="tcncalc" value="' + esc(S.tcnOff) + '"></label></div>' +
        '<p class="k tcn-paywith">Pay with</p><div class="seg">' + segBtn('tcnpay', 'amex', S.tcnPay !== 'card', 'Amex Platinum') + segBtn('tcnpay', 'card', S.tcnPay === 'card', c.name || 'Qantas card') + '</div>' +
        '<div id="tcnCalcOut">' + tcnCalcHtml() + '</div>' +
        '<p class="hint">Amex Platinum earns 2.25 points a dollar; at 2 to 1 into Qantas that’s about 0.65c a point. The shared card earns ' + tcnRates().everyday + ' Qantas Points a dollar at supermarkets and ' + tcnRates().other + ' elsewhere (less past $10,000 in a statement). Qantas Points are counted at 1.3c, a fair flight value; spent on gift cards they get about 0.5c. TCN cards bought at Coles or Woolworths usually earn as a supermarket buy, but that isn’t guaranteed.</p></section>' +
      (T.cards.length ? '<section class="card tcn" id="tcnShops"><div class="card-head"><h2>Where can I use it?</h2><span class="k">' + T.cards.filter((x) => x.shops.length).length + ' cards</span></div>' +
        '<label class="sr" for="tcnQ">Which cards does a shop take?</label><input class="input sp-search" id="tcnQ" type="search" placeholder="Type a shop, like Uber Eats" autocomplete="off" enterkeyhint="search" data-bind="tcnQuery" data-input="tcnsearch" value="' + esc(S.tcnQuery) + '">' +
        '<div id="tcnList">' + tcnListHtml() + '</div>' +
        '<p class="hint">Which shops take each card is from OzBargain’s gift card wiki' + (T.asAt ? ', correct as at ' + esc(L.fmtDay(T.asAt)) : '') + '. TCN changes its lists every few weeks, so check its own list before you buy. Shops in bold are the popular ones.</p></section>' : '');
  }
  function saleRow(o, t) {
    const s = o.sale, past = o.date < t, what = [s.offer, L.saleRuleLabel(s.rule)].filter(Boolean).join(' · ');
    return '<li class="sale-row"><span class="soon-when">' + esc(whenLabel(o.date, t)) + '</span>' +
      '<button class="sale-main" data-act="saleopen" data-arg="' + esc(s.id) + '"><span class="soon-n">' + esc(s.store) + '</span><span class="k">' + esc(what) + '</span></button>' +
      (S.readOnly || past ? '<span></span>' : '<button class="keen-btn" data-act="salekeen" data-arg="' + esc(s.id + '|' + o.date) + '" aria-pressed="' + o.keen + '" aria-label="Keen on ' + esc(s.store) + ', ' + esc(L.fmtDayLong(o.date)) + '">' + (o.keen ? icon('check') : '') + 'Keen</button>') + '</li>';
  }
  function saleIdeaHtml() {
    if (S.readOnly) return '';
    return saleIdeas().map((x) => '<div class="idea"><p><strong>' + esc(x.store) + '</strong>, ' + esc(x.where.split(', ').pop()) + '. ' + esc(x.offer) + ', ' + esc(L.saleRuleLabel(x.rule).toLowerCase().replace(/^last/, 'the last').replace(/^(\d)/, 'the $1')) + '.</p>' +
      '<button class="btn btn-secondary btn-small" data-act="saleidea" data-arg="' + esc(x.key) + '">Add</button></div>').join('');
  }
  function saleMonthCard(c) {
    const first = ymKey(c.y, c.m) + '-01', last = ymKey(c.y, c.m) + '-' + L.pad(L.daysInMonth(c.y, c.m)), t = today(), list = saleDays(first, last);
    return '<section class="card sale-card" id="saleMonth"><div class="card-head"><h2>Sale days in ' + L.MONTHS_FULL[c.m] + '</h2>' + (list.length ? '<span class="k">' + list.length + '</span>' : '') + '</div>' +
      (list.length ? '<ul class="sale-list">' + list.map((o) => saleRow(o, t)).join('') + '</ul>'
        : '<p class="muted">' + (dealsCfg().sales.length ? 'No sale days this month.' : 'Add the days your shops run sales, like a monthly 20% off Saturday. Mark the ones you\'re keen on: Home and your phones give you a heads-up the day before.') + '</p>') +
      saleIdeaHtml() + (S.readOnly ? '' : '<button class="btn btn-secondary btn-block" style="margin-top:12px" data-act="saleadd">' + icon('plus') + 'Add a sale day</button>') + '</section>';
  }
  /* The Deals tab: our loyalty cards first, quick to reach at the checkout, then everything on special, the watch list
     and OzBargain. Sale days live in the Calendar. */
  function listBtn() {
    const n = dealsCfg().list.filter((i) => !i.done).length;
    return '<button class="icon-btn list-btn" data-act="shoplist" aria-label="Weekend shopping list' + (n ? ', ' + n + ' to get' : '') + '">' + icon('cart') + (n ? '<span class="list-n" aria-hidden="true">' + n + '</span>' : '') + '</button>';
  }
  /* ---------- loyalty cards ----------
     Our rewards cards, kept in the household's settings (only the two of us can read them), on Deals. A tap shows the
     card's barcode, drawn here from its number, to scan at the checkout. A 13-digit number with a valid check digit is
     drawn as EAN-13 like a shop's barcode; anything else as Code 128, which checkout scanners read too. Airline and hotel
     numbers default to just the number, to read out or copy. */
  const C128 = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232'.split(' ');
  const EAN_L = '0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011'.split(' ');
  const EAN_G = '0100111 0110011 0011011 0100001 0011101 0111001 0000101 0010001 0001001 0010111'.split(' ');
  const EAN_R = '1110010 1100110 1101100 1000010 1011100 1001110 1010000 1000100 1001000 1110100'.split(' ');
  const EAN_P = 'AAAAAA AABABB AABBAB AABBBA ABAABB ABBAAB ABBBAA ABABAB ABABBA ABBABA'.split(' ');
  const eanCheck = (d) => { let n = 0; for (let i = 0; i < 12; i++) n += Number(d[i]) * (i % 2 ? 3 : 1); return (10 - n % 10) % 10; };
  const ean13Ok = (s) => /^\d{13}$/.test(s) && eanCheck(s) === Number(s[12]);
  /* Code 128 as bar and space widths: digits in pairs (set C), a last odd digit or any letters in set B. */
  function code128Widths(s) {
    let v;
    if (/^\d{4,}$/.test(s)) {
      v = [105];
      for (let i = 0; i + 1 < s.length; i += 2) v.push(Number(s.slice(i, i + 2)));
      if (s.length % 2) v.push(100, s.charCodeAt(s.length - 1) - 32);
    } else if (/^[\x20-\x7e]+$/.test(s)) v = [104].concat(s.split('').map((ch) => ch.charCodeAt(0) - 32));
    else return '';
    const check = v.reduce((a, x, i) => a + x * (i || 1), 0) % 103;
    return v.concat([check]).map((x) => C128[x]).join('') + '2331112';
  }
  function ean13Bits(s) {
    const p = EAN_P[Number(s[0])];
    let b = '101';
    for (let i = 1; i <= 6; i++) b += (p[i - 1] === 'A' ? EAN_L : EAN_G)[Number(s[i])];
    b += '01010';
    for (let i = 7; i <= 12; i++) b += EAN_R[Number(s[i])];
    return b + '101';
  }
  const walletFmt = (c) => (c.fmt === 'auto' ? (ean13Ok(c.num) ? 'ean13' : 'code128') : c.fmt);
  /* What the barcode holds, where that isn't just the number under it. Boost's has a # before and a ? after, which its
     tills look for (read from a real card, Dec 2026); a Boost number typed without its BJB gets that too. */
  function walletCode(c) {
    if (/^BJB\d{4,}$/.test(c.num)) return '#' + c.num + '?';
    return /\bboost\b/i.test(c.name || '') && /^\d{6,8}$/.test(c.num) ? '#BJB' + c.num + '?' : c.num;
  }
  /* The barcode as black bars on white, with the quiet space either side that scanners need. */
  function barcodeSvg(num, fmt) {
    const runs = [];
    let x = 0;
    if (fmt === 'ean13') {
      if (!ean13Ok(num)) return '';
      const b = ean13Bits(num);
      for (let i = 0; i < b.length; i++) { if (b[i] === '1') { if (i && b[i - 1] === '1') runs[runs.length - 1][1]++; else runs.push([i, 1]); } }
      x = b.length;
    } else if (fmt === 'code128') {
      const w = code128Widths(num);
      if (!w) return '';
      for (let i = 0; i < w.length; i++) { const n = Number(w[i]); if (i % 2 === 0) runs.push([x, n]); x += n; }
    } else return '';
    const q = 12, W = x + 2 * q;
    return '<svg class="lc-bars" viewBox="0 0 ' + W + ' 50" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Barcode for the card number">' +
      '<rect width="' + W + '" height="50" fill="#fff"/><g fill="#000">' + runs.map((r) => '<rect x="' + (r[0] + q) + '" width="' + r[1] + '" height="50"/>').join('') + '</g></svg>';
  }
  const walletName = (c) => (c.prog === 'other' ? c.name || 'Card' : LOYALTY[c.prog][0]);
  const walletWho = (C, c) => (c.who === 'both' ? 'Both of us' : possName(C.names[c.who] || (c.who === 'a' ? 'Person A' : 'Person B')));
  const possName = (n) => n + '\'s';
  const walletGroups = (n) => n.replace(/(.{4})(?=.)/g, '$1 ');
  /* The order cards sit in the stack, top to bottom: the other person's, then shared, then yours, so on each phone
     your own cards sit at the front where the stack ends. The open card's arrows and swipes follow the same order. */
  function walletSorted(C) {
    const order = Object.keys(LOYALTY), mine = S.me || 'a';
    const rank = (c) => (c.who === mine ? 2 : c.who === 'both' ? 1 : 0);
    return C.wallet.slice().sort((x, y) => rank(x) - rank(y) || order.indexOf(x.prog) - order.indexOf(y.prog) || walletName(x).localeCompare(walletName(y)));
  }
  /* The open card's order: from the front of the stack back, so your own card is 1 of however many. */
  const walletDeck = (C) => walletSorted(C).reverse();
  const walletOwner = (C, who) => (who === 'both' ? 'Both' : C.names[who] || (who === 'a' ? 'Person A' : 'Person B'));
  /* One card face, used in the stack, on the open card and as the form's preview. */
  function walletFace(C, c, tag, extra) {
    const P = LOYALTY[c.prog] || LOYALTY.other, last = String(c.num || '').replace(/[\s-]/g, '').toUpperCase().slice(-4);
    const owner = c.who ? '<span class="lc-owner">' + av(c.who === 'both' ? 'both' : c.who, true) + '<span id="' + (tag === 'div' ? 'lcPrevWho' : '') + '">' + esc(walletOwner(C, c.who)) + '</span></span>' : '';
    const inner = '<span class="lc-top"><span class="lc-name"' + (tag === 'div' ? ' id="lcPrevName"' : '') + '>' + esc(c.prog === 'other' ? c.name || 'Your card' : P[0]) + '</span>' + owner + '</span>' +
      '<span class="lc-foot"><span class="lc-where">' + esc(P[2]) + '</span><span class="lc-last"' + (tag === 'div' ? ' id="lcPrevLast"' : '') + '>' +
        (last ? '<span class="sr">ending in </span><span aria-hidden="true">•••• </span>' + esc(last) : '<span aria-hidden="true">•••• ••••</span>') + '</span></span>';
    const col = walletCol(c);
    return '<' + tag + ' class="lc-face" style="--lc:' + col + ';color:' + inkOn(col) + '"' + (extra || '') + '>' + inner + '</' + tag + '>';
  }
  function walletCard() {
    if (!pilot('wallet')) return '';
    const C = cfg(), list = walletSorted(C);
    const add = list.length && !S.readOnly ? '<button class="link sm" data-act="walletadd">Add a card</button>' : '';
    /* A slim strip, yours first: each card its own colour, one tap from its barcode. */
    const stack = '<ul class="lc-strip hscroll" aria-label="Our loyalty cards">' + walletDeck(C).map((c) => { const col = walletCol(c); return '<li><button class="lc-tab" style="--lc:' + col + ';color:' + inkOn(col) + '"' +
      ' data-act="walletshow" data-arg="' + esc(c.id) + '" aria-label="' + esc(walletName(c) + ', ' + walletWho(C, c) + ', ending in ' + c.num.slice(-4)) + '">' + av(c.who === 'both' ? 'both' : c.who, true) + '<span>' + esc(walletName(c)) + '</span></button></li>'; }).join('') +
      (S.readOnly ? '' : '<li><button class="lc-tab add" data-act="walletadd" aria-label="Add a card">' + icon('plus') + '</button></li>') + '</ul>';
    const empty = S.readOnly ? '<p class="muted">No loyalty cards saved yet.</p>'
      : '<button class="lc-ghost" data-act="walletadd">' + icon('plus') + '<span class="lc-ghost-t">Add your first card</span><span class="lc-ghost-s">Everyday Rewards, Flybuys, Qantas and more. Tap it at the checkout to show the barcode.</span></button>';
    if (list.length) return '<section class="lc-slim" id="walletCard" aria-labelledby="walletH"><h2 id="walletH" class="sr">Loyalty cards</h2>' + stack + '</section>';
    return '<section class="card lc-card" id="walletCard" aria-labelledby="walletH"><div class="card-head"><h2 id="walletH">Loyalty cards</h2>' + add + '</div>' +
      (list.length ? stack : empty) + '</section>';
  }
  function walletDialog(d) {
    const C = cfg(), order = walletDeck(C), c = order.filter((x) => x.id === d.id)[0];
    if (!c) return '<h2 id="dlgT">That card\'s gone</h2><p class="muted">It may have been removed on the other phone.</p><div class="dialog-actions"><button class="btn btn-primary" data-act="dlgclose">OK</button></div>';
    const svg = barcodeSvg(walletCode(c), walletFmt(c)), col = walletCol(c);
    /* The other cards stay behind it, a tab each, so changing card is one tap as well (or a swipe). */
    const tabs = order.length > 1 ? '<div class="lc-idx hscroll" role="group" aria-label="Our cards">' + order.map((x) => { const k = walletCol(x); return '<button type="button" class="lc-ix' + (x.id === c.id ? ' on' : '') + '" style="--lc:' + k + ';color:' + inkOn(k) + '" data-act="walletpick" data-arg="' + esc(x.id) + '" aria-pressed="' + (x.id === c.id) + '">' + esc(walletName(x)) + '</button>'; }).join('') + '</div>' : '';
    return '<div class="lc-sheet" data-swipe="walletstep">' + tabs + '<div class="lc-pulled" style="--lc:' + col + ';color:' + inkOn(col) + '"><div class="lc-ph"><h2 id="dlgT">' + esc(walletName(c)) + '</h2><p>' + esc(walletWho(C, c)) + '</p></div>' +
      '<div class="lc-paper">' + (svg ? '<button type="button" class="lc-code" data-act="walletscan" data-arg="' + esc(c.id) + '" aria-label="Scan mode: the barcode on a bright white screen">' + svg + '</button>' : '') +
        '<p class="lc-num" id="lcNum">' + esc(walletGroups(c.num)) + '</p>' + (c.note ? '<p class="lc-note">' + esc(c.note) + '</p>' : '') +
        '<p class="lc-tip">' + (svg ? 'Won\'t scan? Tap the barcode.' : 'Read out or copy the number when you book or pay.') + '</p></div>' +
      '<div class="lc-acts"><button type="button" data-act="walletcopy" data-arg="' + esc(c.id) + '">Copy number</button>' + (S.readOnly ? '' : '<button type="button" data-act="walletedit" data-arg="' + esc(c.id) + '">Edit card</button>') + '<button type="button" data-act="dlgclose">Done</button></div></div></div>';
  }
  /* The pull tab above the tab bar: this phone's last used card (or its own first one), one tap from the barcode. Not
     on Deals, where every card already has a tab of its own. */
  function cardTab() {
    if (!pilot('wallet') || ['home', 'cal', 'out'].indexOf(S.view) < 0) return '';
    const list = walletDeck(cfg());
    if (!list.length) return '';
    const last = lsGet('hh.lastCard'), c = list.filter((x) => x.id === last)[0] || list[0], back = list.filter((x) => x !== c).slice(0, 2);
    return '<button type="button" class="pull" data-act="walletshow" data-arg="' + esc(c.id) + '" aria-label="' + esc('Get out ' + walletName(c) + ' to scan') + '">' + back.map((x) => '<i style="background:' + walletCol(x) + '"></i>').reverse().join('') + '<span style="background:' + walletCol(c) + ';color:' + inkOn(walletCol(c)) + '">' + icon('scan') + 'Cards</span></button>';
  }
  /* Scan mode: the barcode as big as it goes on a white screen, which reads best on a checkout scanner. A web app can't
     turn the brightness up, so it says how, and keeps the screen from dimming or locking while it's open. */
  function walletScan(d) {
    const C = cfg(), c = C.wallet.filter((x) => x.id === d.id)[0], svg = c ? barcodeSvg(walletCode(c), walletFmt(c)) : '';
    if (!c || !svg) return '<div class="scan-in"><h2 id="dlgT">That card\'s gone</h2><button class="btn btn-primary btn-block" data-act="dlgclose">Done</button></div>';
    return '<div class="scan-in"><h2 id="dlgT" class="scan-name">' + esc(walletName(c)) + '</h2><p class="scan-who">' + esc(c.who === 'both' ? 'Both of us' : poss(walletOwner(C, c.who))) + '</p>' +
      '<div class="scan-code">' + svg + '</div><p class="scan-num">' + esc(walletGroups(c.num)) + '</p>' +
      '<p class="scan-tip">' + icon('sun') + (isIOS() ? 'Screen dim? Swipe down from the top right corner and drag the sun all the way up.' : 'Screen dim? Pull down from the top of the screen and slide the brightness all the way up.') + '</p>' +
      '<button class="btn btn-primary btn-block scan-done" data-act="dlgclose">Done</button></div>';
  }
  let scanLock = null;
  function scanAwake() {
    const want = !!(S.dialog && (S.dialog.type === 'walletscan' || S.dialog.type === 'wallet')) && document.visibilityState === 'visible';
    if (want && !scanLock && navigator.wakeLock && navigator.wakeLock.request) {
      scanLock = 'asking';
      navigator.wakeLock.request('screen').then((l) => { scanLock = l; l.addEventListener('release', () => { if (scanLock === l) scanLock = null; }); if (!(S.dialog && (S.dialog.type === 'walletscan' || S.dialog.type === 'wallet'))) { l.release(); scanLock = null; } },
        () => { scanLock = null; });
    } else if (!want && scanLock && scanLock !== 'asking') { const l = scanLock; scanLock = null; l.release().catch(noop); }
  }
  document.addEventListener('visibilitychange', () => scanAwake());
  /* The My cards shortcut, once the cards have loaded: the card at the front of the stack (this phone's own, when
     there is one) opens ready to scan. With none saved, Deals just opens, with the cards at the top. */
  function cardsPending() {
    S.openCards = false;
    const list = pilot('wallet') ? walletDeck(cfg()) : [];
    if (list.length && !S.dialog) S.dialog = { type: 'wallet', id: list[0].id };
  }
  /* What the number will show as, said as you type. */
  function walletHint(F) {
    const num = String(F.num || '').replace(/[\s-]/g, '').toUpperCase();
    if (F.fmt === 'none') return 'Shows just the number.';
    if (!num) return 'Type it as it\'s printed on the card.';
    if (!/^[A-Z0-9]+$/.test(num)) return 'Letters and numbers only.';
    if (F.fmt === 'ean13') return ean13Ok(num) ? 'Shows as a shop barcode (EAN-13).' : 'Not an EAN-13 number yet. Choose Barcode and the app picks the right type.';
    if (F.fmt === 'code128') return 'Shows as a barcode (Code 128).';
    return ean13Ok(num) ? 'Shows as a shop barcode (EAN-13).' : 'Shows as a barcode (Code 128).';
  }
  function walletPreview() {
    const d = S.dialog, F = d && d.form;
    if (!F) return;
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
    const num = String(F.num || '').replace(/[\s-]/g, '').toUpperCase();
    set('lcPrevLast', num ? '•••• ' + num.slice(-4) : '•••• ••••');
    if (F.prog === 'other') set('lcPrevName', String(F.name || '').trim() || 'Your card');
    set('lcColHint', brandHint(F));
    const face = document.querySelector('.lc-preview .lc-face'), col = walletCol(F);
    if (face && face.style.getPropertyValue('--lc') !== col) { face.style.setProperty('--lc', col); face.style.color = inkOn(col); }
    const own = document.querySelector('.lc-sw.own');
    if (own && F.prog === 'other' && !HEX_RE.test(F.col || '')) { const k = walletBrand(F), c2 = LOYALTY[k][1]; own.style.setProperty('--sw', c2); own.setAttribute('aria-label', k === 'other' ? 'Plain' : LOYALTY[k][0] + ' colour'); }
    set('lcHint', walletHint(F));
  }
  /* A brand that isn't in our list: Gemini is asked for its colour as soon as the name is typed (only the name goes,
     never the number). Kept on this phone so the same name isn't asked twice, and saved with the card for the other phone. */
  const BRAND_ASK = 'Give the main brand colour of the Australian brand or loyalty program named below, as people know it from its logo, app or card. ' +
    'Answer with its proper name and the colour as a hex code. If you don\'t know this brand, or aren\'t sure of its colour, say so.\nBrand: ';
  const BRAND_SCHEMA = { type: 'object', properties: { known: { type: 'boolean', description: 'True only if you know this brand and are sure of its main colour.' },
    brand: { type: 'string', description: 'The brand\'s proper name.' }, hex: { type: 'string', description: 'The main brand colour, like #C8102E.' } }, required: ['known', 'brand', 'hex'] };
  const BRAND_CACHE = 'hh.brandCols';
  const brandKey = (n) => String(n || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  let brandTimer = 0;
  function brandLookup() {
    clearTimeout(brandTimer);
    const d = S.dialog, F = d && d.type === 'walletedit' ? d.form : null;
    if (!F || F.prog !== 'other' || walletBrand(F) !== 'other' || (F.col && F.colFrom !== 'ai')) return;
    const k = brandKey(F.name);
    if (k.length < 3) { if (F.colFrom === 'ai') { F.col = ''; F.colFrom = ''; } F.look = null; walletColPatch(); return; }
    let cache = {};
    try { cache = JSON.parse(lsGet(BRAND_CACHE) || '{}') || {}; } catch (e) { cache = {}; }
    const use = (r) => {
      if (S.dialog !== d || brandKey(F.name) !== k) return;
      F.look = r && HEX_RE.test(r.hex || '') ? { state: 'found', brand: r.brand } : { state: 'none' };
      if (F.look.state === 'found') { F.col = r.hex.toUpperCase(); F.colFrom = 'ai'; } else if (F.colFrom === 'ai') { F.col = ''; F.colFrom = ''; }
      walletColPatch();
    };
    if (cache[k] !== undefined) { use(cache[k]); return; }
    if (!snapReady()) return;
    brandTimer = setTimeout(() => {
      F.look = { state: 'asking' }; walletColPatch();
      aiRead(BRAND_ASK + String(F.name).trim().slice(0, 30), BRAND_SCHEMA).then((r) => {
        const v = r && r.known && HEX_RE.test(String(r.hex || '').trim()) ? { hex: String(r.hex).trim().toUpperCase(), brand: String(r.brand || '').slice(0, 40) } : null;
        try { cache = JSON.parse(lsGet(BRAND_CACHE) || '{}') || {}; const ks = Object.keys(cache); if (ks.length > 60) delete cache[ks[0]]; cache[k] = v; lsSet(BRAND_CACHE, JSON.stringify(cache)); } catch (e) { /* storage off */ }
        use(v);
      }, () => { if (S.dialog === d && brandKey(F.name) === k) { F.look = { state: 'off' }; walletColPatch(); } });
    }, window.HH_BRAND_WAIT != null ? Number(window.HH_BRAND_WAIT) : 700);
  }
  /* Redraws just the colour row and the preview, so the name field being typed in is left alone. */
  function walletColPatch() {
    const d = S.dialog, row = document.getElementById('lcColRow');
    if (!d || d.type !== 'walletedit') return;
    if (row) row.outerHTML = walletColRow(d.form);
    walletPreview();
  }
  function brandHint(F) {
    const b = walletBrand(F), L = F.look || {};
    if (b !== 'other') return 'The first one is ' + LOYALTY[b][0] + '\'s own colour.';
    if (F.prog !== 'other') return '';
    if (L.state === 'asking') return 'Looking up ' + String(F.name).trim() + '\'s colour…';
    if (L.state === 'found' && F.colFrom === 'ai') return 'Found ' + (L.brand || String(F.name).trim()) + '\'s colour. Not quite right? Pick another.';
    if (L.state === 'none') return 'Couldn\'t find that brand\'s colour. Pick one.';
    if (L.state === 'off') return 'Couldn\'t look it up just now. Pick a colour.';
    return 'Type the card\'s name and its brand colour comes up.';
  }
  /* The colour row: the brand's own colour first, then a few more, then any colour at all. */
  function walletColRow(F) {
    const b = walletBrand(F), cur = HEX_RE.test(F.col || '') ? F.col.toUpperCase() : '', found = F.colFrom === 'ai' && cur;
    /* A colour Gemini found sits first, as the brand's own. */
    const own = found ? cur : LOYALTY[b][1];
    const sw = (hex, label, on, extra) => '<button type="button" class="lc-sw' + (extra || '') + '" data-act="walletcol" data-arg="' + hex + '" aria-pressed="' + on + '" aria-label="' + esc(label) + '" style="--sw:' + (hex || own) + ';color:' + inkOn(hex || own) + '">' + (on ? icon('check') : '') + '</button>';
    const any = cur && LOY_COLS.indexOf(cur) < 0 && cur !== own.toUpperCase();
    return '<fieldset class="field" id="lcColRow"><legend>Colour</legend><div class="lc-cols">' +
      sw(found ? cur : '', found ? (F.look && F.look.brand ? F.look.brand : 'Brand') + ' colour' : b === 'other' ? 'Plain' : LOYALTY[b][0] + ' colour', !cur || cur === own.toUpperCase(), ' own') +
      LOY_COLS.filter((h) => h !== own.toUpperCase()).map((h) => sw(h, 'Colour ' + h, cur === h)).join('') +
      '<label class="lc-sw any' + (any ? ' on' : '') + '"' + (any ? ' style="--sw:' + cur + '"' : '') + '><input type="color" id="lcColAny" data-change="walletcolany" value="' + (cur || own) + '" aria-label="Any colour">' + (any ? icon('check') : '<span aria-hidden="true">+</span>') + '</label>' +
      '</div><p class="field-hint" id="lcColHint" role="status">' + esc(brandHint(F)) + '</p></fieldset>';
  }
  function walletEditDialog(d) {
    const C = cfg(), F = d.form, E = d.error || {};
    const opt = (v, label, on) => '<option value="' + esc(v) + '"' + (on ? ' selected' : '') + '>' + esc(label) + '</option>';
    const err = (f) => (E.f === f ? '<p class="field-err" id="lcErr" role="alert">' + esc(E.m) + '</p>' : '');
    const bad = (f) => (E.f === f ? ' aria-invalid="true" aria-describedby="lcErr"' : '');
    return '<h2 id="dlgT">' + (F.id ? 'Edit card' : 'Add a card') + '</h2>' +
      '<div class="lc-preview">' + walletFace(C, F, 'div', ' aria-hidden="true"') + '</div>' +
      '<label class="field"><span>Card</span><select class="input" id="lcProg" data-bind="dialog.form.prog" data-change="walletprog">' +
        LOY_GROUPS.map((g) => '<optgroup label="' + esc(g[0]) + '">' + g[1].filter((k) => LOYALTY[k]).map((k) => opt(k, LOYALTY[k][0], F.prog === k)).join('') + '</optgroup>').join('') +
        opt('other', 'Another card', F.prog === 'other') + '</select></label>' +
      (F.prog === 'other' ? '<label class="field"><span>Name</span><input class="input" id="lcName" maxlength="30" placeholder="Like Boost Juice" autocomplete="off" data-bind="dialog.form.name" data-input="walletform" value="' + esc(F.name) + '"' + bad('name') + '></label>' + err('name') : '') +
      '<label class="field"><span>Card number</span><input class="input lc-in" id="lcNumIn" maxlength="40" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false"' +
        (F.prog === 'other' ? '' : ' inputmode="numeric"') + ' placeholder="As it\'s printed on the card" data-bind="dialog.form.num" data-input="walletform" value="' + esc(F.num) + '"' + bad('num') + '></label>' +
      (E.f === 'num' ? err('num') : '<p class="field-hint" id="lcHint" role="status">' + esc(walletHint(F)) + '</p>') +
      walletColRow(F) +
      '<fieldset class="field"><legend>Whose card</legend><div class="seg seg3">' + ['a', 'b', 'both'].map((w) => segBtn('walletwho', w, F.who === w, w === 'both' ? 'Both of us' : walletOwner(C, w), w === 'both' ? null : w)).join('') + '</div></fieldset>' +
      '<label class="field"><span>Show it as</span><select class="input" id="lcFmt" data-bind="dialog.form.fmt" data-change="walletfmt">' + Object.keys(WALLET_FMT).map((k) => opt(k, WALLET_FMT[k], F.fmt === k)).join('') + '</select></label>' +
      '<label class="field"><span>Note <span class="k">(optional)</span></span><input class="input" id="lcNote" maxlength="80" placeholder="Like: linked to Qantas" autocomplete="off" data-bind="dialog.form.note" value="' + esc(F.note) + '"></label>' +
      (E.f === 'all' ? '<p class="err-text" role="alert">' + esc(E.m) + '</p>' : '') +
      '<div class="dialog-actions">' + (F.id ? '<button class="btn btn-danger" data-act="walletdel" data-arg="' + esc(F.id) + '">Remove</button>' : '<button class="btn btn-secondary" data-act="dlgclose">Cancel</button>') +
      '<button class="btn btn-primary" data-act="walletsave">Save card</button></div>';
  }
  function walletSave() {
    const d = S.dialog, F = d && d.form, C = cfg();
    if (!F) return;
    const num = String(F.num || '').replace(/[\s-]/g, '').toUpperCase(), prog = LOYALTY[F.prog] ? F.prog : 'other', fmt = WALLET_FMT[F.fmt] ? F.fmt : 'auto';
    const name = String(F.name || '').trim().slice(0, 30), err = (f, m) => { d.error = { f, m }; render(); const e = document.getElementById(f === 'name' ? 'lcName' : 'lcNumIn'); if (e && f !== 'all') e.focus(); };
    if (prog === 'other' && !name) return err('name', 'Give the card a name, like Boost Juice.');
    if (!/^[A-Z0-9]{4,30}$/.test(num)) return err('num', 'Type the number as it\'s printed: letters and numbers, 4 to 30 of them.');
    if (fmt === 'ean13' && !ean13Ok(num)) return err('num', 'That isn\'t an EAN-13 number. Choose Barcode under Show it as and the app picks the right type.');
    if (C.wallet.some((c) => c.id !== F.id && c.prog === prog && c.num === num)) return err('num', 'That card\'s already saved.');
    if (!F.id && C.wallet.length >= 40) return err('all', 'That\'s the most cards this can keep. Remove one you don\'t use first.');
    const col = HEX_RE.test(F.col || '') ? F.col.toUpperCase() : '';
    const card = { id: F.id || uid('lc'), prog, name: prog === 'other' ? name : '', num, col, who: ['a', 'b', 'both'].indexOf(F.who) >= 0 ? F.who : 'both', fmt, note: String(F.note || '').trim().slice(0, 80) };
    const list = F.id ? C.wallet.map((c) => (c.id === F.id ? card : c)) : C.wallet.concat([card]);
    upsert('hh/settings', { wallet: list }, defaults()).then((ok) => { if (ok) toast(F.id ? 'Card saved' : 'Added ' + walletName(card)); });
    openDialog({ type: 'wallet', id: card.id });
  }

  function dealsView() {
    const F = S.feed, t = today(), rep = F && F.sources.report, hf = F && F.sources.harris;
    const wk = F ? (rep.to >= t ? rep : hf.to >= t ? hf : null) : null;
    return '<header class="top"><div><h1 class="title">Deals</h1></div>' +
      '<div class="top-right">' + listBtn() + '</div></header>' + walletCard() + dealTabs() +
      ({ gift: tcnCard, ozb: ozbCard }[dealOn()] || (() => dealsLine(wk) + everythingCard() + matchesCard() + dealsFoot()))();
  }
  /* What Deals shows: the specials, gift cards or OzBargain. One with nothing in it has no tab, and a dot says a gift
     card deal is on. */
  const DEAL_TABS = [['sp', 'Specials'], ['gift', 'Gift cards'], ['ozb', 'OzBargain']];
  const dealHas = (k) => k === 'sp' || !!(k === 'gift' ? tcnCard() : ozbCard());
  const dealOn = () => (dealHas(S.dealTab || 'sp') ? S.dealTab || 'sp' : 'sp');
  function dealTabs() {
    const on = dealOn(), list = DEAL_TABS.filter((x) => dealHas(x[0])), t = today(), live = S.feed && S.feed.tcn && tcnLive().some((d) => !d.from || d.from <= t);
    return list.length < 2 ? '' : '<div class="seg seg3 deal-tabs" role="group" aria-label="Show">' + list.map((x) => '<button type="button" data-act="dealtab" data-arg="' + x[0] + '" aria-pressed="' + (on === x[0]) + '">' + x[1] + (x[0] === 'gift' && live ? '<i class="deal-dot" aria-hidden="true"></i><span class="sr">, a deal is on</span>' : '') + '</button>').join('') + '</div>';
  }
  function dealsLine(wk) {
    const all = S.feed ? specialsShown() : [], D = dealsCfg(), m = D.watch.length && S.feed ? watchByWord().reduce((a, x) => a + x.sp, 0) : 0;
    return '<p class="deals-line"><strong>This week\'s specials</strong><span>' + (wk && wk.from && wk.to ? esc(weekSpan(wk.from, wk.to)) : all.length ? '' : 'New ones come in on Wednesdays') + '</span></p>' +
      (m ? '<button class="sticker deals-watch" data-act="spwatch">' + m + ' from our watch list</button>' : '');
  }
  /* The week's dates, without the month twice: Wed 2 to Tue 8 Dec. */
  function weekSpan(a, b) {
    const x = L.parseYmd(a), y = L.parseYmd(b);
    return x.getMonth() === y.getMonth() && x.getFullYear() === y.getFullYear() ? L.DAYS[x.getDay()] + ' ' + x.getDate() + ' to ' + L.fmtDay(b) : L.fmtDay(a) + ' to ' + L.fmtDay(b);
  }
  /* The top of Deals: the specials week, how many are on, and how many are on our watch list (a tap shows them). */
  function dealsHero(wk) {
    const xm = xmasOn(), all = S.feed ? specialsShown() : [], shops = {};
    all.forEach((x) => { shops[x.s] = true; });
    const n = Object.keys(shops).length, D = dealsCfg(), m = D.watch.length && S.feed ? watchByWord().reduce((a, x) => a + x.sp, 0) : 0;
    return '<section class="hero deals-hero' + (xm ? ' xmas' : '') + '" aria-label="This week\'s specials">' +
      (xm ? LIGHTS + '<span class="snow" aria-hidden="true"></span>' : '<span class="blob" aria-hidden="true"></span>') +
      (wk && wk.from && wk.to ? '<p class="hero-k">' + esc(weekSpan(wk.from, wk.to)) + '</p>' : '') +
      '<h2 class="deals-hero-t">This week\'s specials</h2>' +
      '<p class="hero-sub">' + (all.length ? all.length + ' on special' + (n > 1 ? ' at ' + n + ' shops' : '') : 'New specials come in on Wednesdays.') + '</p>' +
      (m ? '<button class="sticker deals-watch" data-act="spwatch">' + m + ' from our watch list</button>' : '') + '</section>';
  }
  /* Home: the next sale day, keen ones first. */
  function nextSaleCard() {
    const t = today(), list = saleDays(t, L.addDays(t, 120)), o = list.filter((x) => x.keen)[0] || list[0];
    if (!o) return '';
    const s = o.sale, n = daysTo(t, o.date), when = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : 'In ' + n + ' days';
    return '<section class="card next-sale" aria-label="Next sale day"><div class="card-head"><p class="k">Next sale day</p><span class="pill">' + when + '</span></div>' +
      '<h2>' + esc(s.store) + '</h2><p class="ns-when">' + esc([L.fmtDayLong(o.date), s.offer].filter(Boolean).join(' · ')) + '</p>' +
      (s.where ? '<p class="ns-where">' + icon('pin') + '<span>' + esc(s.where) + '</span></p>' : '') +
      '<div class="ns-act">' + (S.readOnly ? '' : '<button class="keen-btn" data-act="salekeen" data-arg="' + esc(s.id + '|' + o.date) + '" aria-pressed="' + o.keen + '" aria-label="Keen on ' + esc(s.store) + ', ' + esc(L.fmtDayLong(o.date)) + '">' +
        (o.keen ? icon('check') + 'We\'re keen' : 'Keen?') + '</button>') + '<button class="link" data-act="salecal" data-arg="' + o.date + '">See it in the calendar</button></div></section>';
  }
  /* Home: how many things on the watch list are on special. */
  function onSpecialCard() {
    if (!S.feed || notices().some((n) => n.kind === 'sp')) return '';
    const on = watchByWord().filter((x) => x.hits.length);
    if (!on.length) return '';
    return '<button class="card row-card hot" data-act="godeals"><span class="row-lead"><span class="news-ic" aria-hidden="true">' + icon('tag') + '</span><span><span class="k">On special this week</span>' +
      '<span class="row-t">' + esc(thingsLine(on)) + '</span></span></span>' + icon('arrow') + '</button>';
  }
  /* ---------- in-app notices ---------- */
  /* A heads-up at the top of Home when something's new: specials on your watch list when a new week's specials land,
     and a sale day you're keen on that's today or tomorrow. Each stays until it's closed or opened. What you've seen
     is kept on this phone only. */
  function seenList() { try { const v = JSON.parse(lsGet('hh.seen') || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch (e) { return []; } }
  function markSeen(k) { const v = seenList().filter((x) => x !== k); v.push(String(k).slice(0, 80)); lsSet('hh.seen', JSON.stringify(v.slice(-40))); }
  function specialsKey() {
    const F = S.feed, t = today();
    if (!F) return '';
    const r = F.sources.report, h = F.sources.harris, from = (r.to >= t && r.from) || (h.to >= t && h.from) || '';
    return from ? 'sp:' + from : '';
  }
  /* Specials and OzBargain deals this week that match the watch list. A deal matches on its shop too, so "Tokyo Mart"
     catches Tokyo Mart's sale when someone posts it. */
  function watchHitsNow() {
    const D = dealsCfg(), F = S.feed, t = today();
    if (!D.watch.length || !F) return [];
    const sp = L.sortSpecials(specialsNow().filter((x) => L.watchHits(x.n, D.watch).length), D.watch);
    const deals = F.deals.filter((d) => !d.hp && (!d.to || d.to >= t) && L.watchHits(d.t + ' ' + d.s, D.watch).length).map((d) => ({ n: d.t, s: L.storeName(d.s) }));
    return sp.concat(deals);
  }
  function notices() {
    if (!S.settings || !S.me || S.readOnly) return [];
    const t = today(), seen = seenList(), out = [], wk = specialsKey(), hits = wk && seen.indexOf(wk) < 0 ? watchHitsNow() : [];
    if (hits.length) out.push({ key: wk, kind: 'sp', hits });
    saleDays(t, L.addDays(t, 1)).forEach((o) => { const k = 'sale:' + o.sale.id + '|' + o.date; if (o.keen && seen.indexOf(k) < 0) out.push({ key: k, kind: 'sale', o }); });
    return out;
  }
  const noticeAt = {};
  function noticeHtml(n) {
    const t = today(), now = performance.now(), at = noticeAt[n.key] || (noticeAt[n.key] = now), since = now - at;
    /* A notice that turns up after Home has opened (the specials arrive a moment later) pops in on its own. */
    const pop = since < 600 && at - S.enterAt > 300 && !reduceMotion();
    let eyebrow, title, sub, go = '';
    if (n.kind === 'sp') {
      const on = watchByWord().filter((x) => x.hits.length), tops = on.map((x) => x.hits[0]);
      eyebrow = 'New this week';
      title = on.length ? thingsLine(on) : 'Something on our list is on special';
      sub = tops.slice(0, 2).map((x) => x.n.split(' ').slice(0, 4).join(' ') + ' at ' + shopLabel(x.s)).join(', ') + (tops.length > 2 ? ' and ' + (tops.length - 2) + ' more' : '');
      go = '<button class="btn btn-secondary btn-small" data-act="noticego" data-arg="' + esc(n.key) + '">See them</button>';
    } else {
      const s = n.o.sale;
      eyebrow = 'Sale day';
      title = s.store + ' sale ' + (n.o.date === t ? 'is on today' : 'is tomorrow');
      sub = [s.offer, s.where.split(', ').pop()].filter(Boolean).join(' · ');
    }
    return '<section class="card notice' + (pop ? ' pop' : '') + '"' + (pop ? ' style="--nd:-' + Math.round(since) + 'ms"' : '') + ' role="status">' +
      '<span class="news-ic" aria-hidden="true">' + icon(n.kind === 'sp' ? 'tag' : 'cal') + '</span>' +
      '<div class="notice-b"><p class="k">' + esc(eyebrow) + '</p><p class="notice-t">' + esc(title) + '</p>' + (sub ? '<p class="muted notice-s">' + esc(sub) + '</p>' : '') +
      (go ? '<div class="notice-go">' + go + '</div>' : '') + '</div>' +
      '<button class="icon-btn notice-x" data-act="noticex" data-arg="' + esc(n.key) + '" aria-label="Close this notice">' + icon('close') + '</button></section>';
  }
  function saleForm(s, date) {
    if (s) return { store: s.store, offer: s.offer, where: s.where, k: s.rule.k, n: String(s.rule.n || 2), dow: String(s.rule.dow != null ? s.rule.dow : 6), day: String(s.rule.day || 1), date: s.rule.date || '', keen: s.keen };
    const d = date || today(), dd = L.parseYmd(d);
    return { store: '', offer: '', where: '', k: date ? 'once' : 'nth', n: String(Math.min(5, Math.ceil(dd.getDate() / 7))), dow: String(dd.getDay()), day: String(dd.getDate()), date: d, keen: true };
  }
  function formRule(F) {
    if (F.k === 'once') return ISO_DAY.test(F.date || '') ? { k: 'once', date: F.date } : null;
    if (F.k === 'weekly') return { k: 'weekly', dow: L.clamp(parseInt(F.dow, 10), 0, 6) };
    if (F.k === 'monthly') return { k: 'monthly', day: L.clamp(parseInt(F.day, 10) || 1, 1, 31) };
    return { k: 'nth', n: L.clamp(parseInt(F.n, 10) || 1, 1, 5), dow: L.clamp(parseInt(F.dow, 10), 0, 6) };
  }
  function saleDialog(d) {
    const F = d.form, t = today(), rule = formRule(F);
    const opt = (v, l, cur) => '<option value="' + esc(v) + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>';
    const dowSel = '<select class="input" id="saleDow" data-bind="dialog.form.dow" data-change="salerefresh">' + [1, 2, 3, 4, 5, 6, 0].map((i) => opt(i, L.DAYS_FULL[i], F.dow)).join('') + '</select>';
    let when = '';
    if (F.k === 'nth') when = '<div class="row2"><label class="field"><span>Which</span><select class="input" id="saleN" data-bind="dialog.form.n" data-change="salerefresh">' + [1, 2, 3, 4, 5].map((n) => opt(n, ['1st', '2nd', '3rd', '4th', 'Last'][n - 1], F.n)).join('') + '</select></label><label class="field"><span>Day</span>' + dowSel + '</label></div>';
    else if (F.k === 'monthly') when = '<label class="field"><span>Date each month</span><select class="input" id="saleDay" data-bind="dialog.form.day" data-change="salerefresh">' + Array.from({ length: 31 }, (_, i) => opt(i + 1, L.ordinalDay(i + 1), F.day)).join('') + '</select></label>';
    else if (F.k === 'weekly') when = '<label class="field"><span>Day</span>' + dowSel + '</label>';
    else when = '<label class="field"><span>Date</span><input class="input" id="saleDate" type="date" data-bind="dialog.form.date" data-change="salerefresh" value="' + esc(F.date) + '"></label>';
    const next = rule ? L.saleDates(rule, t, L.addDays(t, 400)).slice(0, 3) : [];
    return '<h2 id="dlgT">' + (d.id ? 'Edit sale day' : 'Add a sale day') + '</h2>' +
      '<label class="field"><span>Shop</span><input class="input" id="saleStore" maxlength="40" placeholder="Lucky Mart" autocomplete="off" data-bind="dialog.form.store" value="' + esc(F.store) + '"></label>' +
      '<label class="field"><span>The deal</span><input class="input" id="saleOffer" maxlength="60" placeholder="20% off storewide" autocomplete="off" data-bind="dialog.form.offer" value="' + esc(F.offer) + '"></label>' +
      '<label class="field"><span>When</span><select class="input" id="saleKind" data-bind="dialog.form.k" data-change="salerefresh">' +
        [['nth', 'Same weekday each month'], ['monthly', 'Same date each month'], ['weekly', 'Every week'], ['once', 'Just once']].map((x) => opt(x[0], x[1], F.k)).join('') + '</select></label>' + when +
      '<p class="hint" aria-live="polite">' + esc(next.length ? 'Next: ' + next.map(L.fmtDay).join(', ') : rule && F.k === 'once' ? 'That date has passed.' : 'Pick a date.') + '</p>' +
      '<label class="field"><span>Where (optional)</span><input class="input" id="saleWhere" maxlength="80" autocomplete="off" data-bind="dialog.form.where" value="' + esc(F.where) + '"></label>' +
      '<label class="switch-row"><span>We\'re keen every time</span><input type="checkbox" class="switch" role="switch" data-bind="dialog.form.keen"' + (F.keen ? ' checked' : '') + '></label>' +
      (d.error ? '<p class="err-text" role="alert">' + esc(d.error) + '</p>' : '') +
      '<div class="dialog-actions"><button class="btn btn-secondary" data-act="dlgclose">Cancel</button><button class="btn btn-primary" data-act="salesave">' + (d.id ? 'Save' : 'Add sale day') + '</button></div>' +
      (d.id ? '<p class="dlg-extra"><button class="link sm danger" data-act="saledel">Remove this sale day</button></p>' : '');
  }

  /* ---------- phone notifications ---------- */
  /* Pop-ups on your phones, even with the app closed: when the other of you adds a spend, the evening before and the
     morning of a sale day you're keen on, and when something on the watch list is on special. Each phone subscribes here with Web Push. A free
     GitHub job sends them; it signs in as its own bot user, whose login is kept in GitHub's encrypted secrets and which the
     Firestore rules limit to sale days, the watch list and phones. Each pop-up is encrypted for the phone it goes to. The first phone to turn them on makes the Web Push key pair and
     keeps it in hh/push, which only your two logins and that job can read. */
  const PUSH_BASE = { vapid: null, subs: {}, prefs: {}, sent: {}, last: null };
  const b64u = (bytes) => btoa(String.fromCharCode.apply(null, Array.from(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = (t) => { t = String(t || ''); return Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)), (c) => c.charCodeAt(0)); };
  const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => { try { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; } };
  function pushSupport() {
    if (isIOS() && !standalone()) return 'install';
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
    return Notification.permission === 'denied' ? 'denied' : 'ok';
  }
  function pushCfg() {
    const d = S.pushDoc && typeof S.pushDoc === 'object' ? S.pushDoc : {}, subs = d.subs && typeof d.subs === 'object' ? d.subs : {};
    const pref = (p) => { const x = d.prefs && d.prefs[p] && typeof d.prefs[p] === 'object' ? d.prefs[p] : {}; return { sale: x.sale !== false, specials: x.specials !== false, spends: x.spends !== false }; };
    return {
      pub: d.vapid && typeof d.vapid.pub === 'string' ? d.vapid.pub : '',
      subs: Object.keys(subs).filter((k) => subs[k] && typeof subs[k] === 'object' && typeof subs[k].endpoint === 'string').map((k) => Object.assign({ id: k }, subs[k])),
      prefs: { a: pref('a'), b: pref('b') },
      last: d.last && typeof d.last === 'object' && typeof d.last.at === 'string' ? d.last : null
    };
  }
  const myPushId = () => lsGet('hh.pushId') || '';
  const swReady = () => Promise.race([navigator.serviceWorker.ready, delay(6000).then(() => { throw { code: 'sw' }; })]);
  /* The Web Push key pair, made on the first phone that turns notifications on. */
  function pushKey() {
    const have = pushCfg().pub;
    if (have) return Promise.resolve(have);
    return crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
      .then((kp) => Promise.all([crypto.subtle.exportKey('raw', kp.publicKey), crypto.subtle.exportKey('jwk', kp.privateKey)]))
      .then((r) => {
        const pub = b64u(new Uint8Array(r[0]));
        S.pushDoc = Object.assign({}, S.pushDoc || PUSH_BASE, { vapid: { pub, d: r[1].d } });
        return upsert('hh/push', { vapid: { pub, d: r[1].d } }, PUSH_BASE).then((ok) => { if (!ok) throw { code: 'save' }; return pub; });
      });
  }
  const deviceName = () => (isIOS() ? 'iPhone' : /Android/i.test(navigator.userAgent) ? 'Android phone' : 'Computer');
  /* Subscribes this phone with the household's key, swapping out a subscription made with an older one. */
  function subscribeWith(reg, pub) {
    return reg.pushManager.getSubscription().then((old) => {
      const k = old && old.options && old.options.applicationServerKey;
      return old && (!k || b64u(new Uint8Array(k)) !== pub) ? old.unsubscribe().then(() => null, () => null) : old;
    }).then((old) => old || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(pub) })).then((sub) => {
      const j = sub.toJSON(), id = 'p' + L.hash(j.endpoint).slice(0, 12), prev = myPushId(), subs = {};
      subs[id] = { who: S.me, endpoint: j.endpoint, keys: j.keys, vapid: pub, at: Date.now(), welcomed: false, stale: false, device: deviceName() };
      if (prev && prev !== id) subs[prev] = null;
      lsSet('hh.pushId', id);
      return upsert('hh/push', { subs }, PUSH_BASE);
    });
  }
  function pushOn() {
    const sup = pushSupport();
    if (sup !== 'ok') { S.pushNote = sup; render(); return; }
    /* Asked first, inside the tap: iPhones only show the question for a tap. */
    const ask = Notification.requestPermission();
    S.pushBusy = true; S.pushNote = null; render();
    Promise.resolve(ask).then((perm) => {
      if (perm !== 'granted') throw { code: perm === 'denied' ? 'denied' : 'dismissed' };
      return Promise.all([swReady(), pushKey()]);
    }).then((r) => subscribeWith(r[0], r[1])).then((ok) => {
      S.pushBusy = false; S.pushNote = ok ? null : 'error'; render();
      if (ok) { toast('Notifications are on for this phone'); kick(); }
    }, (e) => { S.pushBusy = false; S.pushNote = e && (e.code === 'denied' || e.code === 'dismissed') ? e.code : 'error'; render(); });
  }
  function pushOff() {
    const id = myPushId();
    S.pushBusy = true; render();
    const done = () => { lsSet('hh.pushId', ''); S.pushBusy = false; S.pushNote = null; render(); toast('Notifications are off for this phone'); };
    swReady().then((reg) => reg.pushManager.getSubscription()).then((s) => s && s.unsubscribe()).catch(noop)
      .then(() => (id ? upsert('hh/push', { subs: { [id]: null } }, PUSH_BASE) : true)).then(done, done);
  }
  /* Each time the app opens: a phone whose subscription went stale (or was made with an older key) quietly signs up again. */
  let pushChecked = false;
  function pushCheck() {
    if (pushChecked || !S.me || S.readOnly || !S.live.hh || !myPushId() || pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
    pushChecked = true;
    const P = pushCfg(), mine = P.subs.filter((x) => x.id === myPushId())[0];
    if (!P.pub || (mine && mine.vapid === P.pub && !mine.stale && mine.who === S.me)) return;
    swReady().then((reg) => subscribeWith(reg, P.pub)).catch(noop);
  }
  /* ---------- pop-ups for new spends ---------- */
  /* When one of us adds a spend, the other's phone gets a pop-up. The phone notes it in hh/push (a short list for each
     person, events.a and events.b), which the GitHub job can read, then starts the job straight away with a GitHub
     token kept in hh/ai, which only our two logins can read. Without the token, the morning and evening runs send it. */
  const GH_TOKEN = /^(github_pat_[A-Za-z0-9_]{40,}|ghp_[A-Za-z0-9]{30,})$/;
  const ghToken = () => (S.aiDoc && typeof S.aiDoc.ghToken === 'string' ? S.aiDoc.ghToken : '');
  /* The repo the app is served from: owner.github.io/repo. */
  function ghRepo() {
    if (window.HH_REPO) return String(window.HH_REPO);
    const m = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname || ''), repo = (location.pathname || '').split('/').filter(Boolean)[0];
    return m && repo ? m[1] + '/' + repo : '';
  }
  /* GitHub's new token page, filled in: the name, 364 days (GitHub won't take a year or more), and Actions read and write.
     The repo is picked by hand. */
  const TOKEN_LINK = 'https://github.com/settings/personal-access-tokens/new?name=Household+pop-ups&description=' +
    encodeURIComponent('Lets the household app start its Phone notifications job when a spend is added') + '&expires_in=364&actions=write';
  /* Starts the job for new spends, or the deals refresh. Resolves with GitHub's answer: 204 means it's on its way, -1
     that GitHub couldn't be reached. */
  function startJob(token, file) {
    const repo = ghRepo(), deals = file === 'deals.yml';
    if (!repo || !token) return Promise.resolve(0);
    return fetch('https://api.github.com/repos/' + repo + '/actions/workflows/' + (deals ? 'deals.yml' : 'notify.yml') + '/dispatches', {
      method: 'POST', cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(deals ? { ref: 'main' } : { ref: 'main', inputs: { mode: 'spends' } })
    }).then((r) => r.status, () => -1);
  }
  const jobOk = (st) => st === 204 || st === 200;
  function ghWhy(st) {
    if (st === 401) return 'GitHub didn\'t accept the token. It may have expired or been deleted, so make a new one.';
    if (st === 403) return 'The token isn\'t allowed to start the job. Make a new one from the link, which sets Actions to Read and write.';
    if (st === 404) return 'The token can\'t see the household repo. Make a new one, and under Repository access pick Only select repositories, then household.';
    if (st === 422) return 'GitHub has an older copy of the job. Close the app fully, reopen it and try again.';
    if (st === -1) return 'Couldn\'t reach GitHub. Check your connection and try again.';
    if (st === 0) return 'Instant pop-ups only work in the app on your Home Screen.';
    return 'GitHub said no (' + st + '). Try again in a minute.';
  }
  /* Starts the job if there's a token, and remembers if GitHub said no, so Settings can say why. */
  function kick() {
    const tok = ghToken();
    if (!tok) return;
    startJob(tok).then((st) => {
      if (st === -1 || st === 0) return;
      const was = lsGet('hh.ghFail') || '';
      lsSet('hh.ghFail', jobOk(st) ? '' : String(st));
      if (!jobOk(st) && lsGet('hh.ghFailDay') !== today()) { lsSet('hh.ghFailDay', today()); setTimeout(() => toast('Instant pop-ups need a look in Settings'), 2600); }
      if (was !== (lsGet('hh.ghFail') || '') && S.view === 'settings') safeRender();
    });
  }
  const myEvents = () => { const d = S.pushDoc || {}; return d.events && Array.isArray(d.events[S.me]) ? d.events[S.me].filter((x) => x && typeof x === 'object') : []; };
  /* Adds a note to this person's list, keeping the last 20 from the past three days. Worked out when the write runs,
     so two quick saves both make it. */
  function noteEvent(ev) {
    return enqueue('hh/push', (ref) => {
      const cut = Date.now() - 3 * 864e5;
      return ref.update({ events: { [S.me]: myEvents().filter((x) => x.at > cut && x.id !== ev.id).slice(-19).concat([ev]) } });
    });
  }
  function dropEvent(id) {
    return enqueue('hh/push', (ref) => ref.update({ events: { [S.me]: myEvents().filter((x) => x.id !== id) } }));
  }
  /* A pop-up on the other person's phones for the spends one save just added: the total, what it was, who paid and
     their share. Only if one of their phones is on and they haven't turned spends off. */
  function spendPop(list, what) {
    const me = S.me, to = other(me), P = pushCfg();
    if (!me || S.readOnly || S.mode !== 'firebase' || !list.length || !P.pub || !P.prefs[to].spends || !P.subs.some((x) => x.who === to && x.vapid === P.pub && !x.stale)) return;
    const amt = list.reduce((a, e) => a + (e.amount || 0), 0), share = list.reduce((a, e) => a + ((e.owed && e.owed[to]) || 0), 0);
    const payers = list.map((e) => e.payer).filter((x, i, a) => a.indexOf(x) === i);
    const paid = payers.length === 1 && (payers[0] === 'a' || payers[0] === 'b') ? (payers[0] === to ? 'You paid' : nm(payers[0]) + ' paid') : 'You both paid';
    const e0 = list[0], name = String(what || e0.title || 'A spend').trim().slice(0, 40);
    const cat = e0.category && e0.category !== 'Other' && e0.category.toLowerCase() !== name.toLowerCase() ? e0.category : '';
    const ev = {
      id: uid('e'), at: Date.now(), n: nm(me), c: amt, sh: share,
      t: '💸 ' + nm(me) + ' added ' + L.fmt(amt),
      b: [name, cat, e0.date !== today() ? L.fmtDay(e0.date) : ''].filter(Boolean).join(' · ') + '\n' + paid + ' · ' + (share > 0 ? 'your share ' + L.fmt(share) : 'it\'s all ' + poss(nm(me))),
      l: L.fmt(amt) + ' ' + name
    };
    noteEvent(ev).then((ok) => { if (ok) kick(); });
  }
  /* Settings: whether new spends pop up straight away, and the setup for it (for whoever set the app up). */
  function instantRow() {
    const tok = ghToken(), fail = Number(lsGet('hh.ghFail') || 0), ed = isEditor();
    if (tok && !fail) return '<p class="push-on">' + icon('check') + 'New spends pop up within a minute</p>' + (ed ? '<button class="link sm" data-act="ghtoken">Instant pop-ups setup</button>' : '');
    if (tok) return '<p class="err-text">' + esc(ghWhy(fail)) + ' Until it\'s fixed, new spends wait for the morning or evening check.</p>' +
      (ed ? '<button class="btn btn-secondary btn-block" data-act="ghtoken">Fix instant pop-ups</button>' : '<p class="hint">' + esc(nm(editorOf())) + ' can fix it in Settings.</p>');
    return '<p class="hint">New spends pop up at the next morning or evening check.' + (ed ? ' A GitHub token makes it within a minute. It takes two minutes, once, for both phones.' : '') + '</p>' +
      (ed ? '<button class="btn btn-secondary btn-block" data-act="ghtoken">Set up instant pop-ups</button>' : '');
  }
  function ghTokenDialog(d) {
    const has = !!ghToken(), P = pushCfg(), mine = P.subs.some((x) => x.id === myPushId() && x.who === S.me && x.vapid === P.pub && !x.stale);
    return '<div class="dlg-head"><h2 id="dlgT">Instant pop-ups</h2><button class="icon-btn" data-act="dlgclose" aria-label="Close">' + icon('close') + '</button></div>' +
      '<p class="muted">A GitHub token lets either phone start the pop-up job the moment a spend is added, so it lands on the other phone within a minute. Make it once and it works on both phones.</p>' +
      '<ol class="setup-steps"><li><a href="' + esc(TOKEN_LINK) + '" target="_blank" rel="noopener">Open GitHub\'s new token page</a>. It fills in the name, an expiry 364 days away and Actions: Read and write.</li>' +
      '<li>Under <strong>Repository access</strong>, pick <strong>Only select repositories</strong>, then <strong>household</strong>.</li>' +
      '<li>Tap <strong>Generate token</strong> and copy it.</li><li>Paste it here and tap Save.' + (mine ? ' This phone gets a test pop-up within a minute.' : '') + '</li></ol>' +
      (has ? '<p class="hint">A token is saved. Paste a new one to replace it.</p>' : '') +
      '<label class="sr" for="ghTokIn">GitHub token</label><input class="input" id="ghTokIn" placeholder="Paste the token" autocomplete="off" autocapitalize="off" spellcheck="false" data-bind="ghTokNew" data-enter="ghtoksave" value="' + esc(S.ghTokNew) + '">' +
      (d.err ? '<p class="err-text" role="alert">' + esc(d.err) + '</p>' : '') +
      '<p class="hint">It\'s saved privately for the two of you, never in the app\'s public code, and it can only start or stop this repo\'s GitHub jobs. If it ever gets out, delete it on GitHub under Settings, Developer settings.</p>' +
      '<div class="dialog-actions">' + (has ? '<button class="btn btn-secondary" data-act="ghtokdel">Remove it</button>' : '<button class="btn btn-secondary" data-act="dlgclose">Not now</button>') +
      '<button class="btn btn-primary" data-act="ghtoksave"' + (d.busy ? ' disabled' : '') + '>' + (d.busy ? 'Checking' : 'Save') + '</button></div>';
  }
  function pushCard() {
    const P = pushCfg(), sup = pushSupport(), me = S.me, mine = P.subs.filter((x) => x.id === myPushId() && x.who === me)[0], pref = P.prefs[me];
    const who = ['a', 'b'].map((p) => nm(p) + ': ' + (P.subs.some((x) => x.who === p) ? 'on' : 'not yet')).join(' · ');
    const notes = {
      install: 'Open the app from its icon on your Home Screen to turn these on. iPhones need iOS 16.4 or later.',
      unsupported: 'This browser can\'t show notifications. Open the app on your phone instead.',
      denied: 'Notifications are blocked for this app. Allow them in your phone\'s Settings under Notifications, then come back here.',
      dismissed: 'No worries. Tap the button again when you\'re ready.',
      error: 'That didn\'t work. Check your connection and try again.'
    };
    let out = '<section class="card" id="pushCard"><div class="set-push-head"><span class="row-lead"><span class="set-ic" aria-hidden="true">' + icon('bell') + '</span><span><span class="row-t">Pop-ups</span>' +
      '<span class="k">' + (mine ? 'On for this phone' : 'Off for this phone') + '</span></span></span><span class="set-pill' + (mine ? ' on' : '') + '">' + (mine ? 'On' : 'Off') + '</span></div>' +
      '<p class="muted">A pop-up when ' + esc(nm(other(me))) + ' adds a spend, the evening before a sale day you\'re keen on, with the top specials each Wednesday, and when something on the watch list is on special.</p>' +
      '<p class="hint">' + esc(who) + '</p>';
    if (!S.readOnly) {
      if (mine) {
        out += '<p class="push-on">' + icon('check') + 'On for this phone</p>' +
          '<label class="switch-row"><span>Spends ' + esc(nm(other(me))) + ' adds</span><input type="checkbox" class="switch" role="switch" data-change="pushpref" data-arg="spends"' + (pref.spends ? ' checked' : '') + '></label>' +
          '<label class="switch-row"><span>Sale days we\'re keen on</span><input type="checkbox" class="switch" role="switch" data-change="pushpref" data-arg="sale"' + (pref.sale ? ' checked' : '') + '></label>' +
          '<label class="switch-row"><span>Top specials and our watch list</span><input type="checkbox" class="switch" role="switch" data-change="pushpref" data-arg="specials"' + (pref.specials ? ' checked' : '') + '></label>' +
          '<button class="link sm" data-act="pushoff"' + (S.pushBusy ? ' disabled' : '') + '>Turn off for this phone</button>';
      } else {
        const blocked = sup === 'install' || sup === 'unsupported', n = S.pushNote || (sup !== 'ok' ? sup : null);
        out += '<button class="btn btn-primary btn-block" data-act="pushon"' + (S.pushBusy || blocked ? ' disabled' : '') + '>' + (S.pushBusy ? 'Turning on' : 'Turn on for this phone') + '</button>' +
          (n && notes[n] ? '<p class="hint" role="status">' + esc(notes[n]) + '</p>' : '');
      }
    }
    if (P.last) out += '<p class="hint">Last checked ' + esc(agoLabel(P.last.at)) + '.</p>' + (S.readOnly ? '' : '<div class="push-instant">' + instantRow() + '</div>');
    else if (isEditor()) {
      out += '<div class="push-setup"><p class="k">One-time setup</p><p>A free job in your GitHub repo sends the pop-ups. It signs in as its own bot user, which can only see your sale days, watch list and phones:</p><ol>' +
        '<li>In the Firebase console, open Authentication, then Users, and tap Add user. Use the bot email from your latest firestore.rules (your email with +bot before the @) and a long password from your password manager.</li>' +
        '<li>Open Firestore Database, then Rules. Paste in that firestore.rules, which lets the bot in, and tap Publish.</li>' +
        '<li>On GitHub, open your household repo, then Settings, Secrets and variables, Actions. Add two repository secrets, BOT_EMAIL and BOT_PASSWORD, with that email and password.</li></ol>' +
        '<p class="hint">To test it, open Actions on GitHub, then Phone notifications, then Run workflow.</p></div>';
    } else if (!inHouse() || (S.house && S.house.legacy)) out += '<p class="hint">' + esc(nm(editorOf())) + ' is finishing the setup for these.</p>';
    return out + '</section>';
  }

  /* ---------- notes for the other person ---------- */
  function editorOf() {
    const C = cfg(), m = C.members || {};
    if (C.editor) return C.editor;
    if (C.welcome.to) return other(C.welcome.to);
    if (m.a && !m.b) return 'a';
    if (m.b && !m.a) return 'b';
    return 'a';
  }
  /* Update notes are written for the original household, where one of you edits them for the other. Every other
     household gets them as written, from Two of Us. */
  const ownNotes = () => !S.hid || !!(S.house && S.house.legacy);
  const isEditor = () => ownNotes() && !!S.me && S.me === editorOf();
  /* Records who set the app up while that's still certain: the only one signed in so far. */
  function ensureEditor() {
    const C = cfg(), m = C.members || {};
    if (!S.settings || C.editor || S.readOnly || !S.me || !S.live.hh) return;
    const only = m.a && !m.b ? 'a' : m.b && !m.a ? 'b' : null;
    if (only && only === S.me) upsert('hh/settings', { editor: only }, defaults());
  }
  const noteEdits = (id) => { const n = S.newsDoc && S.newsDoc.notes; return n && typeof n === 'object' && n[id] && typeof n[id] === 'object' ? n[id] : {}; };
  function noteFor(id) {
    const R = rel().filter((r) => r.id === id)[0];
    if (!R) return null;
    const E = noteEdits(id), items = Array.isArray(E.items) ? E.items : [];
    return {
      id, date: R.date,
      title: typeof E.title === 'string' && E.title.trim() ? E.title.slice(0, 80) : R.title,
      intro: typeof E.intro === 'string' ? E.intro.slice(0, 300) : 'Some new bits in our app.',
      items: R.items.map((x, i) => {
        const e = items[i] && typeof items[i] === 'object' ? items[i] : {};
        return { icon: x[0], head: typeof e.head === 'string' ? e.head.slice(0, 40) : x[1], text: typeof e.text === 'string' ? e.text.slice(0, 240) : x[2], on: e.on !== false };
      }),
      status: E.status === 'published' || E.status === 'skipped' ? E.status : ownNotes() ? 'draft' : 'published',
      publishedAt: typeof E.publishedAt === 'number' ? E.publishedAt : 0,
      edited: !!E.editedAt
    };
  }
  /* The newest note that was shown to the other person. */
  function publishedNote() {
    for (let i = 0; i < rel().length; i++) { const n = noteFor(rel()[i].id); if (n && n.status === 'published') return n; }
    return null;
  }
  function newsDue() {
    if (!S.me || isEditor()) return null;
    const n = publishedNote();
    return n && cfg().news[S.me] !== n.id ? n : null;
  }
  function saveNote(patch) {
    const n = Object.assign(S.newsEdit, patch || {});
    const notes = Object.assign({}, (S.newsDoc && S.newsDoc.notes) || {});
    notes[n.id] = { title: String(n.title || '').slice(0, 80), intro: String(n.intro || '').slice(0, 300), items: n.items.map((x) => ({ head: String(x.head || '').slice(0, 40), text: String(x.text || '').slice(0, 240), on: x.on !== false })),
      status: n.status, publishedAt: n.publishedAt || 0, editedAt: Date.now() };
    S.newsDoc = Object.assign({}, S.newsDoc || {}, { notes });
    return upsert('hh/news', { notes }, { notes: {} });
  }
  function resetNote() {
    const n = S.newsEdit;
    if (!n) return;
    const notes = Object.assign({}, (S.newsDoc && S.newsDoc.notes) || {});
    notes[n.id] = { status: n.status, publishedAt: n.publishedAt || 0 };
    S.newsDoc = Object.assign({}, S.newsDoc || {}, { notes });
    S.newsEdit = null;
    upsert('hh/news', { notes }, { notes: {} });
  }
  function viewNewsEdit() {
    if (!isEditor()) { S.view = 'settings'; return viewSettings(); }
    const them = nm(other(S.me));
    if (!S.newsId || !rel().some((r) => r.id === S.newsId)) S.newsId = rel().length ? rel()[0].id : null;
    if (!S.newsEdit || S.newsEdit.id !== S.newsId) S.newsEdit = S.newsId ? clone(noteFor(S.newsId)) : null;
    const n = S.newsEdit;
    let out = '<header class="top"><div><button class="back-link" data-act="go" data-arg="settings">' + icon('left') + 'Settings</button><h1 class="title">Notes for ' + esc(them) + '</h1></div></header>';
    if (!n) return out + '<section class="card empty"><h2>No notes yet</h2><p>When there\'s an update, Claude\'s draft shows up here.</p></section>';
    out += '<p class="muted" style="margin:0 4px 14px">Claude drafts a note for each update. Change anything you like, then show it to ' + esc(them) + ', who sees it once, the next time the app opens.</p>';
    const seen = cfg().news[other(S.me)] === n.id;
    const status = n.status === 'published' ? (seen ? esc(them) + ' has read it' : 'Shown to ' + esc(them)) : n.status === 'skipped' ? 'Not showing this one' : n.edited ? 'Your draft' : 'Claude\'s draft';
    out += '<section class="card note-edit"><div class="card-head"><h2>' + esc(dateY(n.date)) + '</h2><span class="tag' + (n.status === 'published' ? ' ok' : '') + '">' + status + '</span></div>' +
      '<label class="field"><span>Title</span><input class="input" id="nwTitle" maxlength="80" data-bind="newsEdit.title" data-change="newssave" value="' + esc(n.title) + '"></label>' +
      '<label class="field"><span>A line to start</span><textarea class="input" id="nwIntro" rows="2" maxlength="300" data-bind="newsEdit.intro" data-change="newssave">' + esc(n.intro) + '</textarea></label>' +
      n.items.map((x, i) => '<div class="nw-item' + (x.on ? '' : ' off') + '"><div class="nw-top"><span class="news-ic" aria-hidden="true">' + icon(x.icon) + '</span>' +
        '<label class="switch-row nw-sw"><span>' + (x.on ? 'Showing' : 'Hidden') + '</span><input type="checkbox" class="switch" role="switch" data-act="newsitem" data-arg="' + i + '"' + (x.on ? ' checked' : '') + ' aria-label="Show this part to ' + esc(them) + '"></label></div>' +
        '<label class="field"><span class="sr">Heading</span><input class="input" id="nwHead' + i + '" maxlength="40" data-bind="newsEdit.items.' + i + '.head" data-change="newssave" value="' + esc(x.head) + '"></label>' +
        '<label class="field" style="margin:0"><span class="sr">What to say</span><textarea class="input" id="nwText' + i + '" rows="3" maxlength="240" data-bind="newsEdit.items.' + i + '.text" data-change="newssave">' + esc(x.text) + '</textarea></label></div>').join('') +
      '<div class="nw-actions"><button class="btn btn-secondary" data-act="newspreview">Preview</button>' +
      (n.status === 'published' ? (seen ? '' : '<button class="btn btn-secondary" data-act="newsdraft">Take it back</button>') : '<button class="btn btn-primary" data-act="newspublish">Show it to ' + esc(them) + '</button>') + '</div>' +
      '<p class="nw-more">' + (n.status !== 'skipped' && n.status !== 'published' ? '<button class="link sm" data-act="newsskip">Don\'t show this one</button>' : '') +
      (n.edited ? '<button class="link sm" data-act="newsreset">Go back to Claude\'s draft</button>' : '') + '</p></section>';
    const earlier = rel().filter((r) => r.id !== n.id);
    if (earlier.length) {
      out += '<section class="card"><div class="card-head"><h2>Other notes</h2></div>' + earlier.map((r) => { const m = noteFor(r.id); return '<button class="row-btn" data-act="newspick" data-arg="' + esc(r.id) + '"><span>' + esc(m.title) + '</span><span class="k">' + esc(dateY(r.date)) + '</span></button>'; }).join('') + '</section>';
    }
    return out;
  }

  /* ---------- profiles ---------- */
  function viewProfile() {
    if (!S.draft) S.draft = makeDraft();
    const D = S.draft, ro = S.readOnly ? ' disabled' : '';
    let out = '<header class="top"><div><button class="back-link" data-act="go" data-arg="settings">' + icon('left') + 'Settings</button><h1 class="title">Profiles</h1></div></header>';
    out += ['a', 'b'].map((p) => {
      const has = hasPhoto(p), busy = S.photoBusy === p, soft = !ro && !busy && p === S.me && photoSmall(p);
      return '<section class="card profile"><div class="profile-top">' + av(p, 'xl') + '<div class="profile-act">' +
        (ro ? '' : '<label class="btn btn-secondary file-btn">' + (busy ? 'Saving photo' : soft ? 'Add it again, sharper' : has ? 'Change photo' : 'Add a photo') +
          '<input type="file" accept="image/*" data-change="photo" data-arg="' + p + '" aria-label="Choose a photo for ' + esc(nm(p)) + '"' + (busy ? ' disabled' : '') + '></label>' +
          (has ? '<button class="link sm danger" data-act="photodel" data-arg="' + p + '">Remove photo</button>' : '')) + '</div></div>' +
        (soft ? '<p class="hint photo-soft">Your photo was saved small, so it looks blocky on ' + esc(poss(nm(other(p)))) + ' phone while the app opens. Pick it again from Photos and it\'ll be sharp.</p>' : '') +
        (S.photoErr && S.photoErr.p === p ? '<p class="err-text" role="alert" style="margin-top:10px">' + esc(S.photoErr.msg) + '</p>' : '') +
        '<label class="field" style="margin-top:14px"><span>Name</span><input class="input" id="dn' + p + '" maxlength="24" data-bind="draft.names.' + p + '" data-change="dirty" value="' + esc(D.names[p]) + '"' + ro + '></label>' +
        '<fieldset style="margin:0"><legend>Colour</legend>' + colourPicker('ccolour', p, D.colours[p]) + '</fieldset></section>';
    }).join('');
    out += '<section class="card"><fieldset style="margin:0"><legend>This phone is</legend><div class="seg">' + segBtn('claim', 'a', S.me === 'a', poss(nm('a')), 'a') + segBtn('claim', 'b', S.me === 'b', poss(nm('b')), 'b') + '</div>' +
      '<p class="hint">So the app says "you owe" to the right person.</p></fieldset></section>';
    if (!S.readOnly) {
      out += '<div class="savebar above-nav">' + (D.error ? '<p class="err-text" role="alert">' + esc(D.error) + '</p>' : '') +
        '<button class="btn btn-primary btn-block" data-act="savecustom">Save changes</button></div>';
    }
    return out;
  }
  function savePhoto(p, url) {
    S.photos = Object.assign({ a: null, b: null }, S.photos || {}, { [p]: url });
    applyPhotos();
    return upsert('hh/photos', { [p]: url }, { a: null, b: null });
  }

  /* ---------- settings ---------- */
  /* A Settings row: an icon tile, a title and a line under it, and an arrow. */
  function setRow(act, arg, ic, title, sub, extra, cls) {
    return '<button class="card row-card set-row' + (cls ? ' ' + cls : '') + '" data-act="' + act + '"' + (arg != null ? ' data-arg="' + esc(arg) + '"' : '') + '>' +
      '<span class="row-lead"><span class="set-ic" aria-hidden="true">' + icon(ic) + '</span><span><span class="row-t">' + title + '</span><span class="k">' + sub + '</span></span></span>' +
      (extra || '') + icon('arrow') + '</button>';
  }
  /* Who's in the household, at the top. Until you're both in, it's where you invite the other one. */
  function householdCard() {
    if (inHouse() && !houseFull()) return partnerCard();
    const label = houseLabel() || 'The two of you';
    return '<section class="card set-house" id="partnerCard"><p class="k">Your household</p><p class="set-house-n">' + esc(label) + '</p>' +
      (inHouse() ? '<p class="set-house-s">You\'re both in</p><p class="hint">You see the same spends on both phones.</p>' : '') + '</section>';
  }
  function viewSettings() {
    const fb = S.mode === 'firebase', them = esc(nm(other(S.me || 'a')));
    let out = '<header class="top"><div><h1 class="title">Settings</h1></div><div class="duo" aria-hidden="true">' + av('a') + av('b') + '</div></header>';
    out += householdCard();
    const waiting = pendingAll().length;
    out += setRow('go', 'upload', 'up', 'Upload', (hasCard() ? esc(poss(nm(holder()))) + ' ' + esc(cardBank() || 'card') + ' statement' : 'Card statements') + (pilot('splitwise') ? ' and Splitwise files' : ''),
      waiting ? '<span class="count">' + waiting + '<span class="sr"> to check</span></span>' : '', waiting ? 'attn' : '');
    if (pilot('insights')) out += setRow('go', 'insights', 'chart', 'Insights', 'How the month is going, and where it goes', '', 'hl');
    out += '<section class="card set-group">' + setRow('go', 'custom', 'sliders', 'Customise', pilot('insights') ? 'Look, budget, rent, card and categories' : 'Look, rent, card and categories') +
      '<label class="set-toggle"><span>' + icon('tree') + '<span>Christmas look in December</span></span><input type="checkbox" id="setFestive" data-change="festiveset"' + (cfg().festive ? ' checked' : '') + (S.readOnly ? ' disabled' : '') + '></label>' +
      '<label class="set-toggle"><span>' + icon('case') + '<span>Dress the app for trips<span class="set-sub">On a trip\'s days, in the look you picked for it</span></span></span><input type="checkbox" id="setTripLooks" data-change="triplooksset"' + (cfg().tripLooks ? ' checked' : '') + (S.readOnly ? ' disabled' : '') + '></label></section>';
    out += setRow('go', 'profile', 'duo', 'Profiles', 'Your photos, names and colours');
    if (isEditor() && rel().length) {
      out += setRow('go', 'newsedit', 'pencil', 'Notes for ' + esc(nm(other(S.me))), 'Just for you: what ' + esc(nm(other(S.me))) + ' sees after an update');
    } else if (publishedNote() && (ownNotes() || !S.house || publishedNote().date > isoOf(S.house.createdAt))) {
      out += setRow('newsopen', null, 'star', 'What\'s new', esc(publishedNote().title));
    }
    if (fb) out += pushCard();
    out += '<p class="set-links"><button class="link" data-act="gohelp">How it works</button>' + (inHouse() ? '<button class="link" data-act="go" data-arg="feedback">Send feedback</button>' : '') + '</p>';
    if (S.isAdmin) {
      const nNew = (S.fbNotes || []).filter((x) => !x.read).length;
      out += setRow('go', 'admin', 'home', 'Households', 'Just for you: everyone using Two of Us, their feedback and pilot features',
        nNew ? '<span class="count">' + nNew + '<span class="sr"> new notes</span></span>' : '', nNew ? 'attn' : '');
    }
    if (fb) {
      out += '<section class="card"><div class="card-head"><h2>Account</h2></div><p class="muted">Signed in as <strong>' + esc((S.authUser && S.authUser.email) || '') + '</strong></p>' +
        '<button class="btn btn-secondary btn-block" style="margin-top:12px" data-act="auout">Sign out</button></section>';
    }
    if (!inHouse()) out += '<section class="card"><div class="card-head"><h2>Sharing</h2></div>' + (fb
      ? '<p>To use this together, send ' + them + ' the link to this app. ' + them + ' makes a login with the email you put in your Firebase rules.</p>'
      : '<p>To use this together, share the app with ' + them + ' by email as an <strong>Editor</strong>. Don\'t turn on a public link: anyone with it could read your spends, and it stops outside editors from saving.</p>') + '</section>';
    out += '<section class="card"><div class="card-head"><h2>Your data</h2></div><button class="btn btn-secondary btn-block" data-act="copycsv">Copy all spends as CSV</button><p class="hint">' +
      S.entries.length + (S.entries.length === 1 ? ' spend' : ' spends') + ' saved. Paste into a spreadsheet for your own records.</p>' +
      (inHouse() && S.house && !S.house.legacy && !S.readOnly ? '<button class="btn btn-danger btn-block" style="margin-top:14px" data-act="hhdelete">Delete our household</button><p class="hint">Every spend, photo and setting, for both of you.</p>' : '') + '</section>';
    if (fb) {
      out += '<section class="card"><div class="card-head"><h2>App</h2></div><p class="muted" style="margin-bottom:12px">Updates go live without reinstalling. This loads the newest version now.</p>' +
        '<button class="btn btn-secondary btn-block" data-act="reload">Get the latest version</button></section>';
    }
    return out;
  }

  /* ---------- your partner, the guide, help and the owner's list ---------- */
  const inHouse = () => S.mode === 'firebase' && !!S.hid;
  const houseFull = () => !!(S.house && Array.isArray(S.house.members) && S.house.members.length >= 2);
  const pushHere = () => pushCfg().subs.some((x) => x.id === myPushId() && x.who === S.me);
  const inviteLink = (code) => location.origin + location.pathname + '?join=' + code;
  const isoOf = (ms) => { const d = new Date(Number(ms) || 0); return L.ymd(d); };
  function makeInvite() {
    if (!inHouse() || S.readOnly || houseFull()) return;
    const I = S.invite = { code: '', busy: true, error: null };
    render();
    const code = newCode(12);
    S.db.doc('/invites/' + code).set({ hid: S.hid, by: S.myId, at: Date.now(), label: houseLabel() }).then(() => {
      I.code = code; I.busy = false; render();
    }, () => { I.busy = false; I.error = 'The invite couldn\'t be made. Check you\'re online and try again.'; render(); });
  }
  function copyText(text, done) {
    const fallback = () => openDialog({ type: 'csv', text, title: 'Copy the link' });
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast(done), fallback);
    else fallback();
  }
  function shareInvite() {
    const I = S.invite;
    if (!I || !I.code) return;
    const link = inviteLink(I.code);
    if (navigator.share) { navigator.share({ title: 'Two of Us', text: 'Join our household on Two of Us', url: link }).catch(noop); return; }
    copyText(link, 'Link copied. Send it to ' + nm(other(S.me || 'a')) + '.');
  }
  function partnerCard() {
    const them = esc(nm(other(S.me || 'a')));
    let out = '<section class="card" id="partnerCard"><div class="card-head"><h2>Your household</h2></div>';
    if (houseFull()) return out + '<p class="muted">You\'re both in, so you see the same spends on both phones.</p></section>';
    if (S.house && S.house.legacy) return out + '<p class="muted">' + them + ' joins by opening the app once. Everything you two had is already here.</p></section>';
    const I = S.invite;
    out += '<p class="muted" style="margin-bottom:12px">Invite ' + them + ' so you both see the same spends. The link works once, for ' + INVITE_DAYS + ' days.</p>';
    if (I && I.code) {
      out += '<p class="inv-link" id="invLink">' + esc(inviteLink(I.code)) + '</p><p class="hint">Or type the code: <strong id="invCode">' + esc(I.code) + '</strong></p>' +
        '<div class="row2"><button class="btn btn-primary" data-act="invshare">Send the link</button><button class="btn btn-secondary" data-act="invcopy">Copy it</button></div>';
    } else if (!S.readOnly) {
      out += '<button class="btn btn-primary btn-block" id="invMake" data-act="invmake"' + (I && I.busy ? ' disabled' : '') + '>Invite ' + them + '</button>';
    }
    if (I && I.error) out += '<p class="err-text" role="alert">' + esc(I.error) + '</p>';
    return out + '</section>';
  }
  /* A short list on Home for a new household, ticked off as you go. Each phone can hide it. */
  function guideSteps() {
    const them = nm(other(S.me || 'a'));
    return [
      { k: 'invite', ic: 'duo', t: 'Invite ' + them, d: 'Send a link so you both see the same spends.', done: houseFull(), act: 'guideinvite' },
      { k: 'home', ic: 'home', t: 'Put it on your Home Screen', d: 'It opens like an app, and iPhones need this for pop-ups.', done: standalone(), act: 'a2hs' },
      { k: 'push', ic: 'bell', t: 'Turn on pop-ups', d: 'Hear when ' + them + ' adds a spend and when specials start.', done: pushHere(), act: 'guidepush' },
      { k: 'spend', ic: 'plus', t: 'Add your first spend', d: 'Tap + and type it in, or snap the receipt.', done: S.entries.some((e) => e.kind !== 'settlement' && e.kind !== 'rent'), act: 'add' },
      { k: 'help', ic: 'star', t: 'See how it all works', d: 'A quick guide to each part of the app.', done: lsGet('hh.helpSeen') === '1', act: 'gohelp' }
    ];
  }
  function guideCard() {
    if (!inHouse() || !S.me || S.readOnly || (S.house && S.house.legacy) || lsGet('hh.guide') === 'off') return '';
    const st = guideSteps(), left = st.filter((x) => !x.done).length;
    if (!left) return '';
    return '<section class="card guide" id="guideCard"><div class="card-head"><h2>Get set up</h2><span class="hint">' + (st.length - left) + ' of ' + st.length + ' done</span></div>' +
      '<ol class="guide-list">' + st.map((x) => '<li' + (x.done ? ' class="done"' : '') + '><button type="button" class="guide-row" data-act="' + x.act + '" data-guide="' + x.k + '"' + (x.done ? ' disabled' : '') + '>' +
        '<span class="guide-ic" aria-hidden="true">' + icon(x.done ? 'check' : x.ic) + '</span><span><span class="row-t">' + esc(x.t) + (x.done ? '<span class="sr">, done</span>' : '') + '</span><span class="k">' + esc(x.d) + '</span></span></button></li>').join('') + '</ol>' +
      '<button class="link sm" data-act="guideoff">Hide this</button></section>';
  }
  function a2hsDialog() {
    return '<h2 id="dlgT">Put Two of Us on your Home Screen</h2>' +
      '<ol class="a2hs"><li>Open this page in Safari on your iPhone.</li><li>Tap Share: the square with an arrow. In newer Safari it\'s under the ••• button.</li>' +
      '<li>Tap Add to Home Screen, then Add.</li><li>From now on, open Two of Us from its icon.</li></ol>' +
      '<p class="hint">On Android, open Chrome\'s menu and tap Add to Home screen or Install app.</p>' +
      '<div class="dialog-actions"><button class="btn btn-primary" data-act="dlgclose">Got it</button></div>';
  }
  function viewHelp() {
    lsSet('hh.helpSeen', '1');
    const them = nm(other(S.me || 'a'));
    const items = [
      ['plus', 'Add a spend', 'Tap + to type one in or snap a receipt. Pick who paid and how it splits, and untick anything that\'s just yours.'],
      ['duo', 'Stay square', 'Home shows who owes who. When money moves between you, record it with Settle up.'],
      ['gear', 'Bring in a statement', 'Settings, then Upload, takes your card statement and lists the spends to check, so you only keep the shared ones.'],
      ['tag', 'Deals', 'What\'s on special at Coles, Woolies, Harris Farm, Umall, Liquorland and Meat Emporium, plus gift card deals. Tap + on one to put it on your weekend list.'],
      ['cal', 'Calendar and sale days', 'Each day\'s spends, and the sale days you\'re keen on.'],
      ['bell', 'Pop-ups', 'Put the app on your Home Screen, then turn on pop-ups in Settings. Each of you turns them on for your own phone, so you hear when ' + them + ' adds a spend.'],
      ['star', 'Make it yours', 'Profiles has your photos, names and colours. Customise has the look, rent, card and categories.'],
      ['pencil', 'Tell us what you think', 'Settings has Send feedback. It goes to the person who runs Two of Us.']
    ];
    if (pilot('insights')) items.splice(5, 0, ['chart', 'Insights and budgets', 'Set a monthly budget in Customise. Insights then shows how each month is tracking and where the money goes.']);
    if (pilot('out')) items.splice(5, 0, ['tree', 'Out and about', 'Things to do around Sydney each month, with times, prices and how long it takes to get there. Tap Let\'s go on one and it shows on both phones and in the Calendar.']);
    const off = Object.keys(PILOTS).filter((k) => !pilot(k));
    let out = '<header class="top"><div><button class="back-link" data-act="go" data-arg="settings">' + icon('left') + 'Settings</button><h1 class="title">Using Two of Us</h1></div></header>';
    out += '<section class="card"><ol class="wl-tour help-list">' + items.map((it) => '<li><span class="wl-ic">' + icon(it[0]) + '</span><span><strong>' + esc(it[1]) + '</strong><span class="wl-t">' + esc(it[2]) + '</span></span></li>').join('') + '</ol></section>';
    if (!standalone()) out += '<button class="card row-card" data-act="a2hs"><span><span class="row-t">Put it on your Home Screen</span><span class="k">How to add Two of Us like an app</span></span>' + icon('arrow') + '</button>';
    if (off.length) out += '<section class="card"><div class="card-head"><h2>Pilot features</h2></div><p class="muted">A few features are being tried with some households first: ' + esc(listNames(off.map((k) => PILOTS[k]).map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)))) + '. They\'ll appear once they\'re switched on for you.</p></section>';
    if (inHouse()) out += '<section class="card" id="privacy"><div class="card-head"><h2>Your data</h2></div><p class="muted">' + esc(PRIVACY) + '</p></section>';
    return out;
  }
  /* Feedback: a note from either of you, saved where only the person who runs Two of Us can read it, with your
     household's name so they know who it's from. */
  function viewFeedback() {
    const F = S.fb || (S.fb = { text: '', busy: false, error: null });
    return '<header class="top"><div><button class="back-link" data-act="go" data-arg="settings">' + icon('left') + 'Settings</button><h1 class="title">Send feedback</h1></div></header>' +
      '<section class="card"><label class="field"><span>What\'s on your mind?</span><textarea class="input wl-text" id="fbText" rows="6" maxlength="1000" placeholder="An idea, something that didn\'t work, or something you\'d change" data-bind="fb.text">' + esc(F.text) + '</textarea></label>' +
      '<p class="hint" style="margin:-6px 0 14px">It goes to the person who runs Two of Us, with your household\'s name and your email, so they can get back to you.</p>' +
      (F.error ? '<p class="err-text" role="alert">' + esc(F.error) + '</p>' : '') +
      '<button class="btn btn-primary btn-block" id="fbSend" data-act="fbsend"' + (F.busy ? ' disabled' : '') + '>' + (F.busy ? 'Sending' : 'Send') + '</button></section>';
  }
  function sendFeedback() {
    const F = S.fb;
    if (!F || F.busy || !inHouse()) return;
    const text = String(F.text || '').trim().slice(0, 1000);
    if (!text) { F.error = 'Write a few words first.'; render(); return; }
    F.busy = true; F.error = null; render();
    S.db.doc('/feedback/' + newCode(16)).set({ hid: S.hid, by: S.myId, label: houseLabel(), email: myEmail(), text, at: Date.now() }).then(() => {
      S.fb = null; go('settings'); toast('Thanks! Your note is on its way.');
    }, () => { F.busy = false; F.error = 'That didn\'t send. Check you\'re online and try again.'; render(); });
  }
  function loadNotes() {
    if (!S.isAdmin || !S.root) return Promise.resolve();
    return S.root.collection('/feedback').get().then((q) => {
      S.fbNotes = q.docs.filter((d) => d.exists).map((d) => Object.assign({ id: d.id }, d.data())).sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
      safeRender();
    }, noop);
  }
  function notesHtml() {
    const N = S.fbNotes || [];
    if (!N.length) return '<section class="card"><div class="card-head"><h2>Feedback</h2></div><p class="muted">No notes yet. Couples send them from Settings.</p></section>';
    const nNew = N.filter((x) => !x.read).length;
    return '<section class="card" id="fbNotes"><div class="card-head"><h2>Feedback</h2>' + (nNew ? '<span class="k">' + nNew + ' new</span>' : '') + '</div>' +
      '<ul class="fb-list">' + N.slice(0, 30).map((x) => '<li class="' + (x.read ? '' : 'new') + '"><p class="k">' + esc(String(x.label || 'A household')) + ' · ' + esc(L.fmtDay(isoOf(x.at))) +
        (x.email ? ' · ' + esc(String(x.email)) : '') + '</p><p class="fb-text">' + esc(String(x.text || '')) + '</p></li>').join('') + '</ul>' +
      (nNew ? '<button class="btn btn-secondary btn-block" data-act="fbread">Mark all as read</button>' : '') + '</section>';
  }
  function markNotesRead() {
    const N = (S.fbNotes || []).filter((x) => !x.read);
    N.forEach((x) => { x.read = true; });
    render();
    Promise.all(N.map((x) => S.root.doc('/feedback/' + x.id).update({ read: true }))).catch(() => toast('Not all of them were marked. Check you\'re online.'));
  }
  function adminLoad() {
    const A = S.admin = S.admin || {};
    A.busy = true; A.error = null; render();
    S.root.collection('/households').get().then((q) => {
      A.list = q.docs.filter((d) => d.exists).map((d) => Object.assign({ hid: d.id }, d.data())).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
      A.busy = false; render();
    }, () => { A.busy = false; A.error = 'The list couldn\'t be loaded. Check you\'re online and try again.'; render(); });
  }
  function viewAdmin() {
    const A = S.admin || {};
    if (!A.list && !A.busy && !A.error) { setTimeout(adminLoad, 0); loadNotes(); }
    let out = '<header class="top"><div><button class="back-link" data-act="go" data-arg="settings">' + icon('left') + 'Settings</button><h1 class="title">Households</h1></div></header>';
    if (A.error) out += '<p class="err-text" role="alert">' + esc(A.error) + '</p>';
    if (!A.list) return out + '<p class="hint" role="status">Loading the list…</p>';
    const wk = L.addDays(today(), -6), used = A.list.filter((h) => typeof h.active === 'string' && h.active >= wk).length;
    out += '<section class="card"><p id="admCount"><strong>' + A.list.length + '</strong> ' + (A.list.length === 1 ? 'household' : 'households') + ' · <strong>' + used + '</strong> used this week</p>' +
      '<button class="link sm" data-act="adminload"' + (A.busy ? ' disabled' : '') + '>Refresh</button></section>';
    out += notesHtml();
    out += '<section class="card"><div class="card-head"><h2>Locks</h2></div><p class="muted" style="margin-bottom:12px">Checks that a login can\'t open another household\'s spends. It tries with yours, which can see this list but nothing inside the others.</p>' +
      '<button class="btn btn-secondary btn-block" data-act="lockcheck">Check the locks</button>' +
      (A.lock ? '<p class="' + (A.lock.ok ? 'push-on' : 'err-text') + '" role="status" id="lockResult" data-ok="' + (A.lock.ok ? 1 : 0) + '">' + (A.lock.ok ? icon('check') : '') + esc(A.lock.text) + '</p>' : '') + '</section>';
    A.list.forEach((h) => {
      const mine = h.hid === S.hid, n = Array.isArray(h.members) ? h.members.length : 0, em = Array.isArray(h.emails) ? h.emails.filter((x) => typeof x === 'string') : [];
      const name = String(h.label || '') || em.join(' & ') || 'New household';
      out += '<section class="card adm-h" data-hid="' + esc(h.hid) + '"><div class="card-head"><h2>' + esc(name) + (mine ? ' <span class="tag">Yours</span>' : '') + '</h2></div>' +
        '<p class="k">Started ' + esc(L.fmtDay(isoOf(h.createdAt))) + ' · ' + (typeof h.active === 'string' && h.active ? 'last used ' + esc(L.fmtDay(h.active)) : 'not used yet') + ' · ' + (n >= 2 ? 'both in' : 'waiting for their partner') + '</p>' +
        (em.length ? '<p class="hint">' + esc(em.join(', ')) + '</p>' : '') +
        '<p class="lbl" style="margin-top:10px">Pilot features</p><div class="chips">' + Object.keys(PILOTS).map((k) => {
          const on = pilotOn(h.pilot || {}, h.legacy === true, k);
          return '<button type="button" class="chip" data-act="adminpilot" data-arg="' + esc(h.hid + '|' + k) + '" aria-pressed="' + on + '">' + (on ? icon('check') : '') + esc(PILOTS[k]) + '</button>';
        }).join('') + '</div></section>';
    });
    return out;
  }
  function adminPilot(arg) {
    const A = S.admin, i = String(arg).lastIndexOf('|'), hid = String(arg).slice(0, i), k = String(arg).slice(i + 1);
    const h = A && A.list && A.list.filter((x) => x.hid === hid)[0];
    if (!h || !PILOTS[k]) return;
    const next = !pilotOn(h.pilot || {}, h.legacy === true, k);
    h.pilot = Object.assign({}, h.pilot || {}, { [k]: next });
    render();
    S.root.doc(HOUSE(hid)).update({ pilot: { [k]: next } }).then(() => toast(PILOTS[k] + (next ? ' is on for ' : ' is off for ') + (h.label || 'them') + '.'), () => {
      h.pilot[k] = !next; render(); toast('That didn\'t save. Check you\'re online and try again.');
    });
  }
  /* Tries to open another household's settings and months with your login. Both should be refused. */
  function lockCheck() {
    const A = S.admin;
    if (!A || !A.list) return;
    const them = A.list.filter((h) => h.hid !== S.hid)[0];
    if (!them) { A.lock = { ok: true, text: 'Only your household so far. Check again once another couple joins.' }; render(); return; }
    A.lock = { ok: false, text: 'Checking…' }; render();
    const tries = [S.root.doc(HOUSE(them.hid) + '/hh/settings').get(), S.root.collection(HOUSE(them.hid) + '/months').get()];
    Promise.all(tries.map((p) => p.then(() => 'open', (e) => (e && e.denied ? 'locked' : 'error')))).then((r) => {
      if (r.every((x) => x === 'locked')) A.lock = { ok: true, text: 'Locked. Your login can\'t open another household\'s spends or settings.' };
      else if (r.indexOf('open') >= 0) A.lock = { ok: false, text: 'Not locked: your login opened another household\'s data. Check the rules in the Firebase console before anyone else joins.' };
      else A.lock = { ok: false, text: 'Couldn\'t check. Make sure you\'re online, then try again.' };
      render();
    });
  }
  function deleteHousehold() {
    const d = S.dialog;
    if (!d || !inHouse()) return;
    d.busy = true; d.error = null; render();
    const base = HOUSE(S.hid);
    Promise.all([S.db.collection('hh').get(), S.db.collection('months').get()]).then((r) => {
      const ops = [];
      r[0].docs.forEach((x) => ops.push(['delete', base + '/hh/' + x.id]));
      r[1].docs.forEach((x) => ops.push(['delete', base + '/months/' + x.id]));
      return eachWrite(ops);
    }).then(() => S.root.batch([['delete', '/users/' + S.myId], ['delete', base]])).then(() => {
      lsSet('hh.hid', ''); lsSet('hh.pilot', ''); lsSet('hh.guide', ''); location.reload();
    }, () => { d.busy = false; d.error = 'Not everything was deleted. Check you\'re online and try again.'; render(); });
  }

  /* ---------- customise ---------- */
  function makeDraft() {
    const C = cfg();
    return {
      names: { a: C.names.a || '', b: C.names.b || '' }, colours: { a: C.colours.a, b: C.colours.b },
      budget: C.budget ? centsToStr(C.budget) : '', resetDay: String(C.resetDay), splitA: C.splitA,
      categories: C.categories.slice(), newCat: '',
      goal: { name: C.goal.name, target: C.goal.target ? centsToStr(C.goal.target) : '', saved: C.goal.saved ? centsToStr(C.goal.saved) : '' },
      card: {
        name: C.card.name, holder: C.card.none ? 'none' : C.card.holder, earns: C.card.earns, bank: C.card.bank,
        program: C.card.earns === 'other' ? C.card.program : '', rate: C.card.earns === 'other' && C.card.rate ? String(C.card.rate) : '',
        rates: L.CARD_PRESETS[C.card.earns] ? strRates(C.card.rates && C.card.rates.intl != null ? C.card.rates : L.CARD_PRESETS[C.card.earns].rates) : { intl: '', everyday: '', other: '', after: '' },
        ratio: String(C.card.ratio || 3),
        pointsBal: C.card.pointsBal != null ? C.card.pointsBal.toLocaleString('en-AU') : '', pointsAsOf: C.card.pointsAsOf || ''
      },
      home: { week: C.home.week !== false, goal: C.home.goal !== false, spot: C.home.spot !== false, recap: C.home.recap !== false, soon: C.home.soon !== false, fact: C.home.fact !== false, sale: C.home.sale !== false, deals: C.home.deals !== false },
      spot: { type: C.spot.type === 'countdown' ? 'countdown' : 'note', text: String(C.spot.text || ''), date: String(C.spot.date || '') },
      budgetSkip: C.budgetSkip.slice(), cardFrom: C.cardFrom, scheme: C.scheme, festive: C.festive,
      welcome: { note: C.welcome.note || '' },
      rent: { on: C.rent.on, amount: C.rent.amount ? centsToStr(C.rent.amount) : '', from: C.rent.from, day: String(C.rent.day), start: C.rent.start },
      error: null
    };
  }
  function comparable(D) { const x = clone(D); delete x.newCat; delete x.error; return JSON.stringify(x); }
  function draftDirty() { return !!S.draft && !S.draftSaved && comparable(S.draft) !== comparable(makeDraft()); }
  function draftToPatch(D) {
    const money = (v, label) => {
      const s = String(v || '').trim();
      if (!s) return { v: null };
      const c = L.parseMoneyInput(s);
      return c == null ? { err: label + ' needs to be a number, like 2000.' } : { v: c };
    };
    const na = String(D.names.a || '').trim().slice(0, 24), nb = String(D.names.b || '').trim().slice(0, 24);
    if (!na || !nb) return { error: 'Both of you need a name.' };
    const budget = money(D.budget, 'The budget'); if (budget.err) return { error: budget.err };
    const target = money(D.goal.target, 'The goal'); if (target.err) return { error: target.err };
    const saved = money(D.goal.saved, 'Saved so far'); if (saved.err) return { error: saved.err };
    let rates = null, ratio = 1, rate = null;
    const noCard = D.card.holder === 'none', pre = !noCard && D.card.bank === 'Westpac' && L.CARD_PRESETS[D.card.earns] ? D.card.earns : null;
    const otherPts = !noCard && D.card.bank !== 'Westpac' && D.card.earns === 'other';
    if (otherPts && String(D.card.rate || '').trim()) { rate = parseFloat(D.card.rate); if (!(rate > 0 && rate <= 20)) return { error: 'Points per $1 needs to be a number, like 1.' }; }
    if (pre) {
      rates = {};
      for (const k of ['intl', 'everyday', 'other', 'after']) {
        const v = parseFloat(D.card.rates[k]);
        if (!(v >= 0 && v <= 20)) return { error: 'Earn rates need to be numbers, like 0.8.' };
        rates[k] = v;
      }
      if (D.card.earns === 'altitude') { ratio = parseFloat(D.card.ratio); if (!(ratio > 0 && ratio <= 20)) return { error: 'Altitude per Velocity Point needs to be a number, like 3.' }; }
    }
    const balStr = String(D.card.pointsBal || '').replace(/[\s,]/g, ''), pointsBal = balStr ? Number(balStr) : null;
    if (balStr && !(Number.isInteger(pointsBal) && pointsBal >= 0)) return { error: 'The points balance needs to be a whole number, like 50000.' };
    const pointsAsOf = /^\d{4}-\d{2}-\d{2}$/.test(D.card.pointsAsOf || '') ? D.card.pointsAsOf : '';
    if (pointsBal != null && !pointsAsOf) return { error: 'Add the date the points balance is from.' };
    const rentAmt = money(D.rent.amount, 'Rent'); if (rentAmt.err) return { error: rentAmt.err };
    const rentStart = /^\d{4}-\d{2}-\d{2}$/.test(D.rent.start || '') ? D.rent.start : '';
    if (D.rent.on && !rentAmt.v) return { error: 'Add how much the rent is, like 300.' };
    if (D.rent.on && !rentStart) return { error: 'Pick the date rent starts from.' };
    const spotDate = D.spot.type === 'countdown' ? String(D.spot.date || '') : '';
    if (D.spot.type === 'countdown' && D.spot.text.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(spotDate)) return { error: 'Pick a date for the countdown.' };
    return {
      patch: {
        names: { a: na, b: nb }, colours: { a: D.colours.a, b: D.colours.b },
        budget: budget.v, resetDay: L.clamp(parseInt(D.resetDay, 10) || 1, 1, 28), splitA: L.clamp(D.splitA, 0, 100),
        categories: D.categories.slice(0, 30),
        goal: { name: String(D.goal.name || '').trim().slice(0, 40), target: target.v, saved: saved.v || 0 },
        card: { name: noCard ? '' : String(D.card.name || '').trim().slice(0, 40), holder: noCard ? cfg().card.holder : D.card.holder === 'a' ? 'a' : 'b', none: noCard, bank: noCard ? '' : BANKS.indexOf(D.card.bank) >= 0 ? D.card.bank : '',
          program: pre ? L.CARD_PRESETS[pre].program : otherPts ? String(D.card.program || '').trim().slice(0, 40) : '', earns: pre || (otherPts ? 'other' : null), rates, ratio, rate, pointsBal: noCard ? null : pointsBal, pointsAsOf: noCard ? '' : pointsAsOf },
        home: { week: !!D.home.week, goal: !!D.home.goal, spot: !!D.home.spot, recap: !!D.home.recap, soon: !!D.home.soon, fact: !!D.home.fact, sale: !!D.home.sale, deals: !!D.home.deals },
        spot: { type: D.spot.type, text: String(D.spot.text || '').trim().slice(0, 60), date: spotDate },
        budgetSkip: D.budgetSkip.filter((c) => typeof c === 'string').slice(0, 30),
        scheme: SCHEMES[D.scheme] && D.scheme !== 'xmas' && D.scheme.indexOf('trip-') !== 0 ? D.scheme : 'warm', festive: D.festive !== false,
        cardFrom: /^\d{4}-\d{2}-\d{2}$/.test(D.cardFrom || '') ? D.cardFrom : '',
        cardFromWhy: D.cardFrom === cfg().cardFrom ? cfg().cardFromWhy : '',
        welcome: { note: welcomeNoteToSave(D) },
        rent: { on: !!D.rent.on, amount: rentAmt.v, from: D.rent.from === 'a' ? 'a' : 'b', day: L.clamp(parseInt(D.rent.day, 10) || 0, 0, 6), start: rentStart }
      }
    };
  }
  const rentLine = (R, nA, nB) => (R.from === 'a' ? nA : nB) + ' pays ' + (R.from === 'a' ? nB : nA) + ' ' + L.fmtRound(R.amount) + ' rent every ' + L.DAYS_FULL[R.day] + ', from ' + dateY(R.start);
  function rentCard(D, ro) {
    const R = D.rent, from = R.from === 'a' ? 'a' : 'b';
    let h = '<section class="card" id="crent"><div class="card-head"><h2>Rent</h2></div>' +
      '<label class="switch-row"><span>Add rent every week</span><input type="checkbox" class="switch" role="switch" id="drenton" data-bind="draft.rent.on" data-change="rerender"' + (R.on ? ' checked' : '') + ro + '></label>';
    if (R.on) {
      h += '<fieldset style="margin-top:8px"><legend>Who pays it?</legend><div class="seg">' + segBtn('crentfrom', 'b', from === 'b', nm('b') + ' pays ' + nm('a'), 'b') + segBtn('crentfrom', 'a', from === 'a', nm('a') + ' pays ' + nm('b'), 'a') + '</div></fieldset>' +
        '<div class="row2"><label class="field"><span>Each week</span><div class="money"><input class="input" id="drentamt" inputmode="decimal" data-bind="draft.rent.amount" data-change="dirty" value="' + esc(R.amount) + '"' + ro + '></div></label>' +
        '<label class="field"><span>Added every</span><select class="input" id="drentday" data-bind="draft.rent.day" data-change="dirty"' + ro + '>' + L.DAYS_FULL.map((n, i) => '<option value="' + i + '"' + (String(i) === String(R.day) ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label></div>' +
        '<label class="field"><span>Starting from</span><input class="input" id="drentstart" type="date" data-bind="draft.rent.start" data-change="dirty" value="' + esc(R.start) + '"' + ro + '></label>';
    }
    return h + '<p class="hint">Rent goes on what ' + esc(nm(from)) + ' owes, not on shared spending or the budget. Each week shows in the calendar, where you can remove one.</p></section>';
  }
  function colourPicker(act, p, current) {
    const ppl = pal().people;
    return '<div class="swatches">' + COLOUR_KEYS.map((k) => '<button type="button" class="swatch" style="background:' + ppl[k].main + '" data-act="' + act + '" data-arg="' + p + '|' + k + '" aria-pressed="' + (current === k) + '" aria-label="' + esc(ppl[k].label) + '"></button>').join('') + '</div>';
  }
  function viewCustom() {
    if (!S.draft) S.draft = makeDraft();
    const D = S.draft, ro = S.readOnly ? ' disabled' : '';
    const sw = (key, label) => '<label class="switch-row"><span>' + label + '</span><input type="checkbox" class="switch" role="switch" data-bind="draft.home.' + key + '" data-change="dirty"' + (D.home[key] ? ' checked' : '') + ro + '></label>';
    const days = []; for (let i = 1; i <= 28; i++) days.push('<option value="' + i + '"' + (String(i) === String(D.resetDay) ? ' selected' : '') + '>' + ordinal(i) + ' of the month</option>');
    const unused = SUGGESTED.filter((c) => D.categories.indexOf(c) < 0);
    let out = '<header class="top"><div><button class="back-link" data-act="go" data-arg="settings">' + icon('left') + 'Settings</button><h1 class="title">Customise</h1></div></header>';
    out += '<section class="card"><div class="card-head"><h2>Colour scheme</h2></div>' + schemePicker('cscheme', D.scheme) +
      '<p class="hint">Tap one to preview the whole app, then save to keep it for both of you.' + (festive(today()) && D.festive !== false ? ' Christmas colours are on for December, so your pick shows from 1 January.' : '') + '</p>' +
      '<label class="check-row" style="margin-top:12px"><input type="checkbox" id="dfestive" data-bind="draft.festive" data-change="festivetoggle"' + (D.festive !== false ? ' checked' : '') + ro + '> Christmas look in December</label></section>';
    out += '<section class="card"><div class="card-head"><h2>Money</h2></div>' +
      (pilot('insights') ? '<label class="field"><span>Monthly budget for shared spends</span><div class="money"><input class="input" id="dbudget" inputmode="decimal" placeholder="0" data-bind="draft.budget" data-change="dirty" value="' + esc(D.budget) + '"' + ro + '></div><p class="hint">Leave empty to just track what you spend.</p></label>' : '') +
      '<label class="field"><span>' + (pilot('insights') ? 'Budget resets on the' : 'Each month starts on the') + '</span><select class="input" id="dreset" data-bind="draft.resetDay" data-change="dirty"' + ro + '>' + days.join('') + '</select></label>' +
      '<fieldset style="margin:0 0 18px"><legend>Usual split</legend>' + stepper('cstep', D.splitA) + '</fieldset>' +
      (pilot('insights') ? '<fieldset style="margin:0"><legend>Leave out of the budget</legend><div class="chips">' + D.categories.concat(D.categories.indexOf('Other') >= 0 ? [] : ['Other']).map((c) => '<button type="button" class="chip" data-act="cskip" data-arg="' + esc(c) + '" aria-pressed="' + (D.budgetSkip.indexOf(c) >= 0) + '"' + ro + '>' + esc(c) + '</button>').join('') + '</div>' +
      '<p class="hint">These still count in the balance and the recap, just not against the monthly budget. Handy for bills.</p></fieldset>' : '') + '</section>';
    out += rentCard(D, ro);
    out += '<section class="card"><div class="card-head"><h2>Categories</h2></div>' +
      (D.categories.length ? '<div class="chips" style="margin-bottom:12px">' + D.categories.map((c) => '<button type="button" class="chip" data-act="cdelcat" data-arg="' + esc(c) + '" aria-label="Remove ' + esc(c) + '"' + ro + '>' + esc(c) + icon('close') + '</button>').join('') + '</div>' : '<p class="muted" style="margin-bottom:12px">None yet. Spends go under Other until you add some.</p>') +
      '<div class="add-row" style="grid-template-columns:1fr auto"><label><span class="sr">New category</span><input class="input" id="dnewcat" maxlength="24" placeholder="Add your own" data-bind="draft.newCat" data-enter="caddcat" value="' + esc(D.newCat) + '"' + ro + '></label>' +
      '<button class="btn btn-secondary" data-act="caddcat"' + ro + '>Add</button></div>' +
      (unused.length ? '<p class="k" style="margin:4px 0 8px">Ideas</p><div class="chips">' + unused.map((c) => '<button type="button" class="chip add" data-act="caddsug" data-arg="' + esc(c) + '"' + ro + '>' + icon('plus') + esc(c) + '</button>').join('') + '</div>' : '') + '</section>';
    const dNone = D.card.holder === 'none', dPre = !dNone && D.card.bank === 'Westpac' && L.CARD_PRESETS[D.card.earns];
    out += '<section class="card"><div class="card-head"><h2>Card and points</h2></div>' +
      cardFields('c', { holder: D.card.holder, bank: D.card.bank, earns: D.card.earns, program: D.card.program, rate: D.card.rate, bind: 'draft.card' }) +
      (dNone ? '' : '<label class="field"><span>Card name (optional)</span><input class="input" id="dcname" maxlength="40" data-bind="draft.card.name" data-change="dirty" value="' + esc(D.card.name) + '"' + ro + '></label>') +
      (dPre
        ? '<div class="rate-grid">' + [['intl', 'Overseas'], ['everyday', 'Supermarkets, petrol, utilities'], ['other', 'Everything else'], ['after', 'After $10,000']].map((f) =>
            '<label class="field"><span>' + f[1] + '</span><input class="input" id="dr' + f[0] + '" inputmode="decimal" data-bind="draft.card.rates.' + f[0] + '" data-change="dirty" value="' + esc(D.card.rates[f[0]]) + '"' + ro + '></label>').join('') +
          (D.card.earns === 'altitude' ? '<label class="field"><span>Altitude per Velocity Point</span><input class="input" id="drratio" inputmode="decimal" data-bind="draft.card.ratio" data-change="dirty" value="' + esc(D.card.ratio) + '"' + ro + '></label>' : '') + '</div>' +
          '<p class="hint" style="margin:-6px 0 16px">' + L.CARD_PRESETS[D.card.earns].unit + ' per $1, filled in with Westpac\'s published rates. ' + (S.readOnly ? '' : '<button class="link sm" data-act="cpreset">Use Westpac\'s rates</button>') + '</p>'
        : !dNone && D.card.bank === 'Westpac' ? '<p class="hint" style="margin:-4px 0 16px">' + EARNS_HINT + ' Pick one to see a points estimate.</p>' : '') +
      (dNone ? '' : '<div class="row2"><label class="field"><span>Points balance</span><input class="input" id="dpbal" inputmode="numeric" placeholder="e.g. 50,000" data-bind="draft.card.pointsBal" data-change="dirty" value="' + esc(D.card.pointsBal) + '"' + ro + '></label>' +
      '<label class="field"><span>As of</span><input class="input" id="dpasof" type="date" data-bind="draft.card.pointsAsOf" data-change="dirty" value="' + esc(D.card.pointsAsOf) + '"' + ro + '></label></div>' +
      '<p class="hint" style="margin:-6px 0 16px">From a statement or the bank app. Insights adds an estimate for card spends after that date.</p>') +
      '<label class="field" style="margin:0"><span>Bring in card spends from</span><input class="input" id="dcfrom" type="date" data-bind="draft.cardFrom" data-change="dirty" value="' + esc(D.cardFrom) + '"' + ro + '><p class="hint">Statement imports leave out card spends before this date. Leave it empty to bring in everything.</p></label></section>';
    out += '<section class="card"><div class="card-head"><h2>Home screen</h2></div>' + sw('soon', 'Coming up') + sw('recap', 'Insights') + '</section>';
    out += welcomeCard(D, ro);
    if (!S.readOnly) {
      out += '<div class="savebar above-nav">' + (D.error ? '<p class="err-text" role="alert">' + esc(D.error) + '</p>' : '') +
        '<button class="btn btn-primary btn-block" data-act="savecustom">Save changes</button></div>';
    }
    return out;
  }
  function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function saveCustom(then) {
    const r = draftToPatch(S.draft);
    if (r.error) { S.draft.error = r.error; render(); return false; }
    S.draft.error = null; S.draftSaved = true;
    upsert('hh/settings', r.patch, defaults()).then((ok) => { if (ok) toast('Saved'); });
    if (then) then(); else render();
    return true;
  }

  /* ---------- setup ---------- */
  function newSetup() {
    return {
      step: 1, names: PRESET && PRESET.names ? clone(PRESET.names) : { a: '', b: '' }, colours: { a: 'cobalt', b: 'coral' }, me: null, scheme: SCHEMES[lsGet('hh.scheme')] ? lsGet('hh.scheme') : 'warm',
      budget: '', resetDay: '1', splitA: 50, categories: [], newCat: '',
      goalName: '', goalTarget: '', cardName: PRESET && PRESET.card ? PRESET.card.name : '',
      /* A new couple starts with no shared card; the original setup kept its card question as it was. */
      holder: PRESET && PRESET.card ? PRESET.card.holder : S.hid && !(S.house && S.house.legacy) ? 'none' : 'b',
      bank: PRESET && PRESET.card ? 'Westpac' : S.hid && !(S.house && S.house.legacy) ? '' : 'Westpac', program: '', rate: '',
      earns: PRESET && PRESET.card ? PRESET.card.earns : null, rentOn: !!(PRESET && PRESET.rent), error: null
    };
  }
  function viewSetup() {
    if (!S.setup) S.setup = newSetup();
    const U = S.setup;
    const steps = '<div class="steps" aria-hidden="true">' + [1, 2, 3].map((i) => '<span' + (i <= U.step ? ' class="on"' : '') + '></span>').join('') + '</div><p class="eyebrow">Step ' + U.step + ' of 3</p>';
    const err = U.error ? '<p class="err-text" role="alert" style="margin-bottom:10px">' + esc(U.error) + '</p>' : '';
    const nA = U.names.a.trim() || 'Person one', nB = U.names.b.trim() || 'Person two';
    let body;
    if (U.step === 1) {
      body = '<h1>Hello, you two</h1><p class="lead">Set this up once. When ' + esc(U.names.b.trim() || 'your partner') + ' joins, you\'ll both see the same spends.</p>' +
        ['a', 'b'].map((p) => '<div class="person"><label class="field"><span>' + (p === 'a' ? 'One of you' : 'The other one') + '</span><input class="input" id="sn' + p + '" maxlength="24" autocomplete="off" data-bind="setup.names.' + p + '" data-input="snames" value="' + esc(U.names[p]) + '"></label>' +
          '<fieldset><legend>Colour</legend>' + colourPicker('scolour', p, U.colours[p]) + '</fieldset></div>').join('') +
        '<fieldset><legend>Which one are you?</legend><div class="seg">' + segBtnSetup('a', nA) + segBtnSetup('b', nB) + '</div><p class="hint">So this phone shows "you owe" the right way round.</p></fieldset>' +
        '<fieldset><legend>Pick a colour scheme</legend>' + schemePicker('sscheme', U.scheme) + '<p class="hint">You can change it any time in Customise.</p></fieldset>' +
        err + '<div class="setup-actions"><button class="btn btn-primary" data-act="snext">Next</button></div>';
    } else if (U.step === 2) {
      const days = []; for (let i = 1; i <= 28; i++) days.push('<option value="' + i + '"' + (String(i) === String(U.resetDay) ? ' selected' : '') + '>' + ordinal(i) + ' of the month</option>');
      body = (pilot('insights') ? '<h1>Your monthly money</h1><p class="lead">A budget for shared spends shows how much is left each day. You can skip it and add it later.</p>' : '<h1>How you share</h1><p class="lead">When each month starts and how you split shared spends. You can change these later.</p>') +
        (pilot('insights') ? '<label class="field"><span>Monthly budget for shared spends</span><div class="money"><input class="input" id="sbudget" inputmode="decimal" placeholder="0" autocomplete="off" data-bind="setup.budget" value="' + esc(U.budget) + '"></div><p class="hint">Leave empty to just track what you spend.</p></label>' : '') +
        '<label class="field"><span>Pick a reset day</span><select class="input" id="sreset" data-bind="setup.resetDay">' + days.join('') + '</select><p class="hint">Payday works well. The 1st keeps it to calendar months.</p></label>' +
        '<fieldset><legend>How do you split shared spends?</legend>' + stepperSetup(U.splitA, nA, nB) + '</fieldset>' +
        (PRESET && PRESET.rent ? '<fieldset><legend>Rent</legend><label class="switch-row"><span>' + esc(rentLine(defaults().rent, nA, nB)) + '</span><input type="checkbox" class="switch" role="switch" id="srent" data-bind="setup.rentOn"' + (U.rentOn ? ' checked' : '') + '></label>' +
          '<p class="hint">It goes on what ' + esc(defaults().rent.from === 'a' ? nA : nB) + ' owes, not on your shared spending. Change it any time in Customise.</p></fieldset>' : '') +
        err + '<div class="setup-actions"><button class="btn btn-secondary" data-act="sback">Back</button><button class="btn btn-primary" data-act="snext">Next</button></div>';
    } else {
      const swCats = S.impParsed ? swCategories(S.impParsed.groups) : [];
      const unused = swCats.concat(SUGGESTED.filter((c) => swCats.indexOf(c) < 0)).filter((c) => U.categories.indexOf(c) < 0);
      body = '<h1>Make it yours</h1><p class="lead">Pick categories that fit how you two spend.' + (swCats.length ? ' The ones you used in Splitwise come first.' : '') + ' All of this can change later in Customise.</p>' +
        '<fieldset><legend>Your categories</legend>' +
        (U.categories.length ? '<div class="chips" style="margin-bottom:10px">' + U.categories.map((c) => '<button type="button" class="chip" aria-pressed="true" data-act="scat" data-arg="' + esc(c) + '" aria-label="Remove ' + esc(c) + '">' + esc(c) + icon('close') + '</button>').join('') + '</div>' : '') +
        '<div class="chips" style="margin-bottom:10px">' + unused.map((c) => '<button type="button" class="chip add" data-act="scat" data-arg="' + esc(c) + '">' + icon('plus') + esc(c) + '</button>').join('') + '</div>' +
        '<div class="add-row" style="grid-template-columns:1fr auto"><label><span class="sr">Your own category</span><input class="input" id="snewcat" maxlength="24" placeholder="Add your own" data-bind="setup.newCat" data-enter="saddcat" value="' + esc(U.newCat) + '"></label><button class="btn btn-secondary" data-act="saddcat">Add</button></div></fieldset>' +
        cardFields('s', { holder: U.holder, bank: U.bank, earns: U.earns, program: U.program, rate: U.rate, bind: 'setup', nA, nB, name: U.cardName || '' }) +
        (U.holder !== 'none' && U.bank === 'Westpac' ? '<p class="hint" style="margin-bottom:18px">' + (U.earns ? esc(ratesLine(U.earns)) + ' Westpac\'s published rates.' : esc(EARNS_HINT)) + '</p>' : '') +
        err + '<div class="setup-actions"><button class="btn btn-secondary" data-act="sback">Back</button><button class="btn btn-primary" data-act="sfinish">Start using it</button></div>';
    }
    return '<div class="setup">' + steps + body + '</div>';
  }
  function segBtnSetup(p, label) {
    const U = S.setup, ppl = pal().people, c = ppl[U.colours[p]] || ppl.cobalt, on = U.me === p;
    return '<button type="button" data-act="sme" data-arg="' + p + '" aria-pressed="' + on + '"' + (on ? ' style="background:' + c.main + ';color:' + c.on + '"' : '') + '>' + esc(label) + '</button>';
  }
  function stepperSetup(a, nA, nB) {
    return '<div class="stepper"><button type="button" class="icon-btn" data-act="sstep" data-arg="-5" aria-label="Less for ' + esc(nA) + '"' + (a <= 0 ? ' disabled' : '') + '>' + icon('left') + '</button>' +
      '<output>' + esc(nA) + ' ' + a + '% · ' + esc(nB) + ' ' + (100 - a) + '%</output>' +
      '<button type="button" class="icon-btn" data-act="sstep" data-arg="5" aria-label="More for ' + esc(nA) + '"' + (a >= 100 ? ' disabled' : '') + '>' + icon('right') + '</button></div>';
  }
  function setupNext() {
    const U = S.setup;
    U.error = null;
    if (U.step === 1) {
      if (!U.names.a.trim() || !U.names.b.trim()) U.error = 'Add both names first.';
      else if (U.me !== 'a' && U.me !== 'b') U.error = 'Pick which one of you is using this phone.';
    } else if (U.step === 2) {
      if (String(U.budget).trim() && L.parseMoneyInput(U.budget) == null) U.error = 'The budget needs to be a number, like 2000.';
    }
    if (!U.error) U.step = Math.min(3, U.step + 1);
    render(); window.scrollTo(0, 0);
  }
  function setupFinish() {
    const U = S.setup;
    U.error = null;
    const target = String(U.goalTarget).trim() ? L.parseMoneyInput(U.goalTarget) : null;
    if (String(U.goalTarget).trim() && target == null) U.error = 'The goal target needs to be a number, like 5000.';
    if (U.error) { render(); return; }
    if (S.settings) { claim(U.me); return; }
    const s = defaults();
    s.names = { a: U.names.a.trim().slice(0, 24), b: U.names.b.trim().slice(0, 24) };
    s.colours = { a: U.colours.a, b: U.colours.b };
    s.scheme = SCHEMES[U.scheme] ? U.scheme : 'warm';
    s.budget = String(U.budget).trim() ? L.parseMoneyInput(U.budget) : null;
    s.resetDay = L.clamp(parseInt(U.resetDay, 10) || 1, 1, 28);
    s.splitA = U.splitA;
    s.categories = U.categories.slice();
    s.goal = { name: U.goalName.trim().slice(0, 40), target, saved: 0 };
    const pr = U.holder !== 'none' && U.bank === 'Westpac' ? L.CARD_PRESETS[U.earns] : null, other = U.holder !== 'none' && U.bank !== 'Westpac' && U.earns === 'other';
    const rate = other && String(U.rate).trim() ? parseFloat(U.rate) : null;
    if (other && rate != null && !(rate > 0 && rate <= 20)) { U.error = 'Points per $1 needs to be a number, like 1.'; render(); return; }
    s.card = U.holder === 'none' ? { name: '', holder: 'b', none: true, bank: '', program: '', earns: null, rates: null, ratio: 1, rate: null }
      : { name: U.cardName.trim(), holder: U.holder === 'a' ? 'a' : 'b', bank: BANKS.indexOf(U.bank) >= 0 ? U.bank : '', program: pr ? pr.program : other ? String(U.program || '').trim().slice(0, 40) : '',
        earns: pr ? U.earns : other ? 'other' : null, rates: pr ? Object.assign({}, pr.rates) : null, ratio: pr ? pr.ratio : 1, rate };
    s.rent.on = !!U.rentOn;
    if (U.me === 'a' || U.me === 'b') { s.editor = U.me; if (rel().length) s.news[U.me] = rel()[0].id; }
    if (S.myId) s.members[U.me] = S.myId;
    lsSet('hh.me', U.me);
    S.me = U.me; S.settings = s; S.view = 'home';
    ensureRent();
    enqueue('hh/settings', (ref) => doSet(ref, s)).then((ok) => { if (ok) { knownDocs['hh/settings'] = true; toast("You're set. Add your first spend with the plus."); } });
    S.setup = null; render(); window.scrollTo(0, 0);
  }

  function viewWho() {
    const C = cfg(), m = C.members;
    return '<div class="setup"><h1>Who\'s this?</h1><p class="lead">Pick your name so the app knows whose phone this is.</p>' +
      ['a', 'b'].map((p) => '<button class="who-btn" data-act="claim" data-arg="' + p + '">' + av(p) + '<span>' + esc(nm(p)) + (S.myId && m[p] && m[p] !== S.myId ? '<span class="hint" style="display:block;font:600 14px var(--body)">Already picked on another account</span>' : '') + '</span></button>').join('') + '</div>';
  }

  /* ---------- welcome ---------- */
  /* The first time the second person opens the app, they get a welcome instead of the plain "Who's this?": a quick
     tour of what they can do, with a note from whoever set the app up at the end, if they wrote one. */
  function welcomeFor() {
    if (!S.settings || S.me || !S.myId || S.whoPick) return null;
    const m = cfg().members, free = ['a', 'b'].filter((p) => !m[p]);
    return free.length === 1 ? free[0] : null;
  }
  /* Written in the voice of whoever set the app up; they can rewrite it in Customise. */
  function defaultNote(p) {
    const C = cfg(), pr = C.card.earns && C.card.holder === p ? L.CARD_PRESETS[C.card.earns] : null;
    return 'I made us our own little place for the shared stuff. No more Splitwise, no more chasing receipts. Add things whenever you like, I\'ll do the same, and it\'ll keep us square.' +
      (pr ? '\n\nThanks for putting so much of it on your card. Now we can watch the ' + pr.unit + ' add up too.' : '') +
      '\n\nHere\'s to more date nights and less admin.\n\nLove, ' + nm(other(p));
  }
  function welcomeNote(p, preview) {
    const raw = preview && S.draft && S.draft.welcome ? S.draft.welcome.note : cfg().welcome.note;
    return String(raw || '').trim();
  }
  /* What the second person can do straight away, in the order they'll want it. */
  function welcomeTour(p) {
    const from = nm(other(p));
    return [
      ['camera', 'Add a spend', 'Tap + to capture a receipt, or type one in. Mark anything that\'s just yours.'],
      ['duo', 'Stay square', pilot('insights') ? 'Home shows where you two stand, what\'s left of the month\'s budget and what\'s coming up.' : 'Home shows where you two stand and what\'s coming up.'],
      ['tag', 'Grab the specials', 'Deals has what\'s on special at Coles, Woolies, Harris Farm, Umall, Liquorland and Meat Emporium. Tap + to put one on our weekend list.'],
      ['cal', 'Every day, and sale days', 'The Calendar shows each day\'s spends, and the sale days we\'re keen on.'],
      ['bell', 'Pop-ups', 'Turn them on in Settings to hear when ' + from + ' adds a spend, and when something we buy is on special.']
    ];
  }
  /* An untouched default is stored empty, so it keeps up with name and card changes. */
  function welcomeNoteToSave(D) {
    const t = String((D.welcome && D.welcome.note) || '').trim().slice(0, 400);
    return S.me && t === defaultNote(other(S.me)).trim() ? '' : t;
  }
  function viewWelcome(p, preview) {
    const from = other(p), me = colOf(p), n = esc(nm(p));
    if (!S.welcomeT) S.welcomeT = Date.now();
    const anim = Date.now() - S.welcomeT < 1600 ? ' wl-anim' : '';
    const mark = markSvg();
    const note = welcomeNote(p, preview);
    return '<div class="welcome' + anim + '" style="--me:' + me.main + ';--me-soft:' + me.soft + '">' +
      (preview ? '<div class="wl-preview"><span>Preview of what ' + n + ' sees</span><button class="btn btn-secondary btn-small" data-act="wpclose">Close</button></div>' : '') +
      '<div class="wl-mark">' + mark + '</div><div class="wl-rest">' +
      '<h1>Welcome home, ' + n + '</h1><p class="lead wl-lead">' + av(from) + '<span>' + esc(nm(from)) + ' made Two of Us just for the two of you. Here\'s what you can do.</span></p>' +
      '<ol class="wl-tour">' + welcomeTour(p).map((it) => '<li><span class="wl-ic">' + icon(it[0]) + '</span><span><strong>' + esc(it[1]) + '</strong><span class="wl-t">' + esc(it[2]) + '</span></span></li>').join('') + '</ol>' +
      (note ? '<figure class="wl-note"><figcaption>' + av(from, true) + '<span>From ' + esc(nm(from)) + '</span></figcaption><blockquote>' + note.split(/\n\s*\n/).map((t) => '<p>' + esc(t.trim()) + '</p>').join('') + '</blockquote></figure>' : '') +
      '<button class="btn btn-primary btn-block" data-act="' + (preview ? 'wpclose' : 'welcomein') + '">Come on in</button>' +
      '<button class="link wl-not" data-act="' + (preview ? 'wpclose' : 'wnotme') + '">Not ' + n + '? Pick your name</button>' +
      '</div></div>';
  }
  function welcomeIn() {
    const p = welcomeFor();
    if (!p) { render(); return; }
    S.me = p; S.view = 'home'; lsSet('hh.me', p);
    if (!S.readOnly) {
      const patch = { members: {}, welcome: { to: p, seen: today() } };
      patch.members[p] = S.myId;
      upsert('hh/settings', patch, defaults());
    }
    ensureRent();
    /* The tour covered what's new, so the latest update note is marked as read rather than shown on top. */
    const shown = publishedNote();
    S.newsShown = true;
    if (shown && !S.readOnly) markNewsSeen(shown.id);
    render(); window.scrollTo(0, 0);
    toast("You're in. Add a spend any time with the plus.");
  }
  function welcomeCard(D, ro) {
    if (!S.me) return '';
    const C = cfg(), p = other(S.me), n = esc(nm(p));
    const head = '<section class="card" id="cwelcome"><div class="card-head"><h2>' + n + '\'s welcome</h2></div>';
    if (C.members[p]) {
      if (C.welcome.to !== p || !C.welcome.seen) return '';
      return head + '<p class="muted" style="margin-bottom:12px">' + n + ' came in on ' + esc(L.fmtDayLong(C.welcome.seen)) + '.</p>' +
        '<button class="btn btn-secondary btn-block" data-act="wpreview">See the welcome page</button></section>';
    }
    return head + '<p class="muted" style="margin-bottom:12px">The first time ' + n + ' opens the app, a quick tour shows what ' + n + ' can do. Add a note and it goes at the end.</p>' +
      '<label class="field"><span>Your note (optional)</span><textarea class="input wl-text" id="dwnote" rows="6" maxlength="400" placeholder="A few words from you, if you like" data-bind="draft.welcome.note" data-change="dirty"' + ro + '>' + esc(D.welcome.note) + '</textarea></label>' +
      '<button class="btn btn-secondary btn-block" data-act="wpreview">Preview what ' + n + ' sees</button></section>';
  }

  /* The app's mark: the two circles from the icon, in your two colours. */
  function markSvg() {
    const v = pal().vars;
    const ring = (cls, cx, fill) => '<circle class="' + cls + '" cx="' + cx + '" cy="486" r="236" style="fill:' + fill + ';stroke:' + v.ink + ';stroke-width:28"/>';
    return '<svg viewBox="130 210 764 600" aria-hidden="true" focusable="false">' +
      '<circle class="wl-l" cx="404" cy="516" r="250" style="fill:' + v.ink + '"/><circle class="wl-r" cx="620" cy="516" r="250" style="fill:' + v.ink + '"/>' +
      ring('wl-l', 404, colOf('a').main) + ring('wl-r', 620, colOf('b').main) +
      '<path class="wl-lens" d="M512 276.16A236 236 0 0 1 512 695.84A236 236 0 0 1 512 276.16Z" style="fill:' + v.hi + '"/>' +
      ring('wl-l', 404, 'none') + ring('wl-r', 620, 'none') + '</svg>';
  }

  /* ---------- sign-in (PWA only) ---------- */
  function authGate() {
    if (S.fbMissing) return viewNoConnection();
    if (!S.authReady) return viewLoading();
    if (!S.authUser || !S.authUser.emailVerified) return viewSignIn();
    if (S.gate) return viewGate();
    if (S.houseGone) return viewGone();
    if (S.denied) return viewDenied();
    return '';
  }
  /* Before you're in a household: start one, join your partner's with their code, or wait while the original two
     move across. */
  const PRIVACY = 'Your spends are saved in the app\'s Firebase database, and only the two of you can open your household in the app. ' +
    'The person who runs Two of Us sees a list of households (your emails, when you started and when you last used it) and can switch on pilot features. ' +
    'As the database owner they could technically see what\'s saved, but they don\'t look. Delete your household any time in Settings and it\'s gone.';
  function viewGate() {
    const G = S.gate, err = G.error ? '<p class="err-text" role="alert" style="margin-bottom:12px">' + esc(G.error) + '</p>' : '';
    const out = '<p class="si-links"><button class="link sm" data-act="auout">Sign out</button></p></div>';
    if (G.step === 'moving') {
      return signinHead(G.error ? 'Nearly there' : 'Moving your household across', G.error ? 'Your spends are safe. Moving them into the new version stopped part way.' : 'Your spends are moving into the new version. It takes a few seconds, so keep the app open.') +
        err + (G.error ? '<button class="btn btn-primary btn-block" data-act="gateretry">Try again</button>' : '<p class="hint" role="status" id="gateMoving">Moving…</p>') + out;
    }
    if (G.step === 'retry') {
      return signinHead('Can\'t reach your household', 'The app couldn\'t check which household is yours. Make sure you\'re online, then try again.') +
        '<button class="btn btn-primary btn-block" data-act="gateretry">Try again</button>' + out;
    }
    if (G.step === 'confirm') {
      return signinHead('Join ' + (G.label ? esc(G.label) + '\'s' : 'your partner\'s') + ' household?', 'You\'ll both see the same spends, deals and balance.' + (!G.from ? '' : ' You\'d started a household of your own, so this swaps you over to theirs.' +
        (G.spends ? ' The ' + (G.spends === 1 ? 'spend' : G.spends + ' spends') + ' you\'ve added won\'t come with you.' : ''))) + err +
        '<button class="btn btn-primary btn-block" data-act="gateconfirm"' + (G.busy ? ' disabled' : '') + '>Join</button>' +
        '<button class="btn btn-secondary btn-block" style="margin-top:10px" data-act="gateback">' + (G.from ? 'Stay in mine' : 'Not now') + '</button>' + out;
    }
    const codeField = '<label class="field"><span>Invite code</span><input class="input" id="gatecode" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="30" data-bind="gate.code" data-enter="gatejoin" value="' + esc(G.code) + '"></label>';
    if (G.step === 'join') {
      return signinHead('Join your partner', 'Type the code from the link your partner sent you.') + codeField + err +
        '<button class="btn btn-primary btn-block" data-act="gatejoin"' + (G.busy ? ' disabled' : '') + '>Join</button>' +
        '<p class="si-links"><button class="link sm" data-act="gateback">' + (G.from ? 'Stay in my household' : 'Start our own household instead') + '</button><button class="link sm" data-act="auout">Sign out</button></p></div>';
    }
    return signinHead('Welcome to Two of Us', 'Your own little place for shared spends, for the two of you.') + err +
      '<button class="btn btn-primary btn-block" id="gateStart" data-act="gatestart"' + (G.busy ? ' disabled' : '') + '>Start our household</button>' +
      '<p class="hint" style="margin:8px 0 18px">You\'ll set it up in a minute, then invite your partner.</p>' +
      '<button class="btn btn-secondary btn-block" data-act="gatehave">I have an invite code</button>' +
      '<details class="gate-privacy"><summary>How your data is kept</summary><p class="hint">' + esc(PRIVACY) + '</p></details>' + out;
  }
  function viewWaitSetup() {
    return signinHead('Nearly ready', 'Your partner is still setting up your household. This page carries on by itself as soon as they\'re done.') +
      '<p class="si-links"><button class="link sm" data-act="auout">Sign out</button></p></div>';
  }
  function viewGone() {
    return signinHead('This household has gone', 'It was deleted, or you\'re no longer in it. Your login still works, so you can start a new household.') +
      '<button class="btn btn-primary btn-block" data-act="gonestart">Start again</button>' +
      '<p class="si-links"><button class="link sm" data-act="auout">Sign out</button></p></div>';
  }
  const signinHead = (title, lead) => '<div class="setup signin"><div class="si-mark">' + markSvg() + '</div><h1>' + title + '</h1><p class="lead">' + lead + '</p>';
  function viewSignIn() {
    const A = S.signin || (S.signin = { mode: 'in', email: '', password: '', error: null, note: null, busy: false });
    const msg = (A.error ? '<p class="err-text" role="alert" style="margin-bottom:12px">' + esc(A.error) + '</p>' : '') + (A.note ? '<p class="hint" role="status" style="margin:0 0 12px">' + esc(A.note) + '</p>' : '');
    const u = S.authUser;
    if (u && !u.emailVerified) {
      return signinHead('Check your email', 'We sent a link to <strong>' + esc(u.email) + '</strong>. Tap it to confirm it\'s you, then come back here.') + msg +
        '<p class="hint si-junk">' + (/@(hotmail|outlook|live|msn)\./i.test(u.email || '') ? '<strong>Hotmail and Outlook often block this email.</strong> Check Junk for one from firebaseapp.com. If it\'s not there in a few minutes, use a different email, like a Gmail.'
          : 'Can\'t see it? Check your spam or junk folder for one from firebaseapp.com.') + '</p>' +
        '<button class="btn btn-primary btn-block" data-act="auverified"' + (A.busy ? ' disabled' : '') + '>I\'ve confirmed it</button>' +
        '<p class="si-links"><button class="link sm" data-act="auresend">Send the link again</button><button class="link sm" data-act="auother">Use a different email</button></p></div>';
    }
    const create = A.mode === 'create', act = create ? 'aucreate' : 'auin';
    const invited = !!lsGet('hh.join');
    return signinHead(create ? (invited ? 'You\'re invited' : 'Create your login') : 'Two of Us',
      create ? (invited ? 'Make a login to join your partner\'s household. You\'ll get a link to confirm your email.' : 'Use your own email. You\'ll get a link to confirm it.') : 'Sign in to see your shared spends.') +
      '<label class="field"><span>Email</span><input class="input" id="auemail" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" data-bind="signin.email" data-enter="' + act + '" value="' + esc(A.email) + '"></label>' +
      '<label class="field pw"><span>Password</span><input class="input" id="aupw" type="' + (A.show ? 'text' : 'password') + '" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="' + (create ? 'new-password' : 'current-password') + '" data-bind="signin.password" data-enter="' + act + '" value="' + esc(A.password) + '"><button type="button" class="pw-eye" data-act="aushow" aria-pressed="' + !!A.show + '">' + (A.show ? 'Hide' : 'Show') + '<span class="sr"> password</span></button></label>' +
      (create ? '<p class="hint" style="margin:-10px 0 16px">At least 8 characters.</p>' : '') + msg +
      '<button class="btn btn-primary btn-block" data-act="' + act + '"' + (A.busy ? ' disabled' : '') + '>' + (create ? 'Create login' : 'Sign in') + '</button>' +
      '<p class="si-links">' + (create ? '<button class="link sm" data-act="aumode" data-arg="in">I already have a login</button>'
        : '<button class="link sm" data-act="aumode" data-arg="create">First time here? Create your login</button><button class="link sm" data-act="aureset">Forgot your password?</button>') + '</p></div>';
  }
  function viewDenied() {
    return signinHead('This login can\'t open it', esc((S.authUser && S.authUser.email) || 'This email') + ' isn\'t one of the two emails this app allows. Sign out and use the other one.') +
      '<button class="btn btn-secondary btn-block" data-act="auout">Sign out</button></div>';
  }
  function viewNoConnection() {
    return signinHead('Can\'t connect', 'The app couldn\'t load its sign-in. Check you\'re online, then try again.') +
      '<button class="btn btn-primary btn-block" data-act="reload">Try again</button></div>';
  }
  function authMsg(e) {
    const c = String((e && e.code) || '');
    if (c === 'auth/invalid-email') return 'That email doesn\'t look right.';
    if (/^auth\/(wrong-password|user-not-found|invalid-credential|invalid-login-credentials)$/.test(c)) return 'That email and password don\'t match.';
    if (c === 'auth/email-already-in-use') return 'There\'s already a login for that email. Sign in instead.';
    if (c === 'auth/weak-password') return 'Use at least 8 characters for the password.';
    if (c === 'auth/too-many-requests') return 'Too many tries. Wait a few minutes, then try again.';
    if (c === 'auth/network-request-failed') return 'Can\'t reach the internet. Check your connection and try again.';
    return 'That didn\'t work. Try again.';
  }
  function authDo(kind) {
    const A = S.signin, em = String(A.email || '').trim(), pw = String(A.password || '');
    A.error = null; A.note = null;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) A.error = 'That email doesn\'t look right.';
    else if (!pw) A.error = 'Type your password.';
    else if (kind === 'create' && pw.length < 8) A.error = 'Use at least 8 characters for the password.';
    if (A.error) { render(); return; }
    A.busy = true; render();
    const p = kind === 'create'
      ? S.auth.createUserWithEmailAndPassword(em, pw).then((cred) => cred.user.sendEmailVerification())
      : S.auth.signInWithEmailAndPassword(em, pw);
    p.then(() => { A.busy = false; A.password = ''; render(); }, (e) => { A.busy = false; if (kind !== 'create') A.password = ''; A.error = authMsg(e); render(); });
  }
  /* While "Check your email" is up, the app looks for itself: when you come back to it, and every few seconds for a
     while, so nobody has to find the button. */
  let verifyBusy = false, verifyN = 0;
  function verifyLook() {
    const u = S.auth && S.auth.currentUser;
    if (!u || u.emailVerified || verifyBusy || document.visibilityState === 'hidden') return;
    verifyBusy = true;
    u.reload().then(() => {
      verifyBusy = false;
      const cur = S.auth.currentUser;
      if (cur && cur.emailVerified) return cur.getIdToken(true).then(() => location.reload());
    }).catch(() => { verifyBusy = false; });
  }
  document.addEventListener('visibilitychange', () => { verifyN = 0; verifyLook(); });
  setInterval(() => { if (S.auth && S.auth.currentUser && !S.auth.currentUser.emailVerified && verifyN < 60) { verifyN++; verifyLook(); } }, 5000);
  function authCheckVerified() {
    const A = S.signin || (S.signin = { mode: 'in', email: '', password: '', error: null, note: null, busy: false }), u = S.auth && S.auth.currentUser;
    if (!u) return;
    A.busy = true; A.error = null; render();
    u.reload().then(() => {
      const cur = S.auth.currentUser;
      if (cur && cur.emailVerified) return cur.getIdToken(true).then(() => location.reload());
      A.busy = false; A.error = 'Not confirmed yet. Tap the link in the email first.'; render();
    }, (e) => { A.busy = false; A.error = authMsg(e); render(); });
  }

  /* ---------- dialogs ---------- */
  function openDialog(d) { S.dialog = d; render(); }
  /* The tab a card came out of, to pull it from and tuck it back into. */
  const cardFrom = (id) => Array.from(root.querySelectorAll('.lc-tab, .pull')).filter((b) => b.getAttribute('data-arg') === id)[0];
  function slideCard(way) {
    const p = root.querySelector('.lc-paper'), on = root.querySelector('.lc-ix.on');
    if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (p && p.animate && !reduceMotion()) p.animate([{ transform: 'translateX(' + (way * 26) + 'px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: EASE });
  }
  function closeDialog() {
    /* Scan mode closes back to the card it came from. */
    if (S.dialog && S.dialog.type === 'walletscan') { S.dialog = { type: 'wallet', id: S.dialog.id }; render(); return; }
    if (S.dialog && S.dialog.type === 'wallet' && !S.dialog.away) { const id = S.dialog.id; S.dialog.away = true; morph('cardback', () => { S.dialog = null; render(); const b = cardFrom(id); if (b) b.classList.add('vt-card'); }); return; }
    if (S.dialog && S.dialog.type === 'news' && !S.dialog.preview) markNewsSeen(S.dialog.id);
    const story = S.dialog && S.dialog.type === 'yearstory' ? S.dialog.year : null;
    S.dialog = S.dialog && S.dialog.back ? (typeof S.dialog.back === 'object' ? { type: S.dialog.back.type, key: S.dialog.back.key } : { type: S.dialog.back }) : null;
    render();
    /* Back to the card the story was opened from. */
    if (story != null) { const b = root.querySelector('[data-act="yearstory"][data-arg="' + story + '"]'); if (b) b.focus({ preventScroll: true }); }
  }
  /* What a deleted entry was, for the note that offers to put it back. */
  function entryWhat(e) {
    if (e.kind === 'settlement') return 'the payment of ' + L.fmt(e.amount);
    if (e.kind === 'rent') return 'rent for ' + L.fmtDay(e.date);
    const t = String(e.title || 'Spend');
    return (t.length > 28 ? t.slice(0, 27).trim() + '…' : t) + ', ' + L.fmt(e.amount);
  }
  /* A card or bill as it is stored, and put back where it was in its list, unless it's already back. */
  function rawItem(k, id) {
    const list = S.settings && Array.isArray(S.settings[k]) ? S.settings[k] : [], x = list.filter((y) => y && y.id === id)[0];
    return x ? clone(x) : null;
  }
  function putBack(list, item, i) {
    if (list.some((x) => x.id === item.id)) return list;
    const out = list.slice();
    out.splice(Math.min(i, out.length), 0, item);
    return out;
  }
  function markNewsSeen(id) {
    if (!S.me || S.readOnly || !id || isEditor()) return;
    const C = cfg();
    if (C.news[S.me] === id) return;
    upsert('hh/settings', { news: Object.assign({}, C.news, { [S.me]: id }) }, defaults());
  }
  function dialogHtml() {
    const d = S.dialog;
    if (!d) return '';
    if (d.type === 'yearstory') { const h = storyHtml(d); if (!h) S.dialog = null; return h; }
    let body = '';
    const actions = (cancel, okAct, okLabel, danger) => '<div class="dialog-actions"><button class="btn btn-secondary" data-act="dlgclose">' + cancel + '</button><button class="btn ' + (danger ? 'btn-danger' : 'btn-primary') + '" data-act="' + okAct + '">' + okLabel + '</button></div>';
    if (d.type === 'settle') {
      body = '<h2 id="dlgT">Settle up</h2><p>' + (d.from === S.me ? 'You pay ' + esc(nm(d.to)) : esc(nm(d.from)) + ' pays you') + '. Record it here once the money has moved.</p>' +
        '<label class="field"><span>Amount</span><div class="money"><input class="input" id="dlgAmt" inputmode="decimal" data-bind="dialog.amount" data-enter="dlgsettle" value="' + esc(d.amount) + '"></div></label>' +
        (d.error ? '<p class="err-text" role="alert">' + esc(d.error) + '</p>' : '') + actions('Not now', 'dlgsettle', 'Record payment');
    } else if (d.type === 'delete') {
      const r = S.byId[d.id], e = r && r.e;
      if (!e) { S.dialog = null; return ''; }
      const what = e.kind === 'settlement' ? 'payment' : e.kind === 'rent' ? 'rent' : 'spend';
      const desc = e.kind === 'settlement' ? nm(payerOf(e)) + ' paid ' + nm(other(payerOf(e))) : e.kind === 'rent' ? 'Rent from ' + nm(payerOf(e)) + ' to ' + nm(other(payerOf(e))) : e.title || 'Spend';
      body = '<h2 id="dlgT">' + (e.kind === 'rent' ? 'Remove this rent?' : 'Delete this ' + what + '?') + '</h2><p>' + esc(desc) + ', ' + L.fmt(e.amount) + ' on ' + esc(L.fmtDay(e.date)) + '. ' +
        (e.source === 'rent' ? 'It won\'t be added again for that week.' : e.source === 'import' ? 'It won\'t come back if the statement is uploaded again. You\'ll have a few seconds to undo it.' : 'You\'ll have a few seconds to undo it.') + '</p>' + actions('Keep it', 'dlgdelete', e.kind === 'rent' ? 'Remove rent' : 'Delete ' + what, true);
    } else if (d.type === 'tripdel') {
      const x = tripById(d.id);
      if (!x) { S.dialog = null; return ''; }
      const n = S.entries.filter((e) => e.trip === x.id).length;
      body = '<h2 id="dlgT">Delete the ' + esc(x.name) + ' trip?</h2><p>' + (n ? (n === 1 ? 'Its one spend goes back to day to day, so it counts in the budget and Insights again. ' : 'Its ' + n + ' spends go back to day to day, so they count in the budget and Insights again. ') : '') +
        'You\'ll have a few seconds to undo it.</p>' + actions('Keep it', 'dlgtripdel', 'Delete trip', true);
    } else if (d.type === 'outpick') {
      body = outPickDialog(d);
      if (!body) { S.dialog = null; return ''; }
    } else if (d.type === 'outcal') {
      body = outCalDialog(d);
      if (!body) { S.dialog = null; return ''; }
    } else if (d.type === 'tabclose') {
      const items = tabItems(), C = cfg(), cats = C.categories.concat(C.categories.indexOf('Other') >= 0 ? [] : ['Other']);
      body = '<h2 id="dlgT">Close the tab</h2><p>' + items.length + (items.length === 1 ? ' spend' : ' spends') + ', ' + L.fmt(sumAmt(items)) + '. It saves as one spend on ' + esc(L.fmtDay((S.tab && S.tab.date) || today())) + '.</p>' +
        '<label class="field"><span>Call it</span><input class="input" id="dlgTitle" maxlength="60" data-bind="dialog.title" value="' + esc(d.title) + '"></label>' +
        '<fieldset><legend>Category</legend><div class="chips">' + cats.map((c) => '<button type="button" class="chip" data-act="dlgcat" data-arg="' + esc(c) + '" aria-pressed="' + (d.category === c) + '">' + esc(c) + '</button>').join('') + '</div></fieldset>' +
        tripPick({ date: (S.tab && S.tab.date) || today(), trip: d.trip, auto: d.tripAuto, act: 'dlgtabtrip' }) + (tripById(d.trip) ? tripNote() : '') +
        (C.budget && !tripById(d.trip) ? '<label class="check-row"><input type="checkbox" id="dlgBudget" data-bind="dialog.budget"' + (d.budget !== false ? ' checked' : '') + '> Counts towards our monthly budget</label>' : '') +
        actions('Not yet', 'dlgtabclose', 'Save as one spend');
    } else if (d.type === 'tabdiscard') {
      body = '<h2 id="dlgT">Discard this tab?</h2><p>The ' + tabItems().length + ' spends on it won\'t be saved.</p>' + actions('Keep the tab', 'dlgtabdiscard', 'Discard tab', true);
    } else if (d.type === 'leave') {
      body = '<h2 id="dlgT">Save your changes?</h2><p>You changed some things in ' + (S.view === 'profile' ? 'Profiles' : 'Customise') + '.</p><div class="dialog-actions"><button class="btn btn-secondary" data-act="dlgdiscard">Discard</button><button class="btn btn-primary" data-act="dlgsaveleave">Save changes</button></div>';
    } else if (d.type === 'splitwise') {
      body = splitwiseDialog(d);
    } else if (d.type === 'swtrim') {
      body = swTrimDialog(d);
    } else if (d.type === 'bills') {
      body = billsDialog(d);
    } else if (d.type === 'wallet') {
      body = walletDialog(d);
    } else if (d.type === 'walletscan') {
      return '<div class="dialog scan" role="dialog" aria-modal="true" aria-labelledby="dlgT">' + walletScan(d) + '</div>';
    } else if (d.type === 'walletedit') {
      body = walletEditDialog(d);
    } else if (d.type === 'sale') {
      body = saleDialog(d);
    } else if (d.type === 'watch') {
      body = watchDialog();
    } else if (d.type === 'spitem') {
      body = spItemDialog(d);
    } else if (d.type === 'shoplist') {
      body = shopListDialog();
    } else if (d.type === 'receipt') {
      body = receiptDialog(d);
    } else if (d.type === 'snaps') {
      body = snapsDialog(d);
    } else if (d.type === 'webdone') {
      body = webDoneDialog(d);
    } else if (d.type === 'a2hs') {
      body = a2hsDialog();
    } else if (d.type === 'hhdelete') {
      body = '<h2 id="dlgT">Delete your household?</h2><p>Every spend, photo and setting for the two of you goes, on both phones. This can\'t be undone.</p>' +
        '<p class="hint">Copy your spends as a CSV first if you\'d like a record.</p>' + (d.error ? '<p class="err-text" role="alert">' + esc(d.error) + '</p>' : '') +
        '<div class="dialog-actions"><button class="btn btn-secondary" data-act="dlgclose">Keep it</button><button class="btn btn-danger" data-act="dlghhdelete"' + (d.busy ? ' disabled' : '') + '>' + (d.busy ? 'Deleting' : 'Delete everything') + '</button></div>';
    } else if (d.type === 'aitoken') {
      body = aiTokenDialog(d);
    } else if (d.type === 'ghtoken') {
      body = ghTokenDialog(d);
    } else if (d.type === 'inscat') {
      body = insCatDialog(d);
    } else if (d.type === 'news') {
      const n = d.preview ? S.newsEdit : noteFor(d.id), ed = editorOf();
      if (!n) { S.dialog = null; return ''; }
      body = '<p class="eyebrow">' + (d.fresh ? 'A few things to try' : 'What\'s new · ' + esc(dateY(n.date))) + '</p><h2 id="dlgT">' + esc(n.title) + '</h2>' +
        (n.intro ? '<p class="muted" style="margin-top:6px">' + esc(n.intro) + '</p>' : '') +
        '<ul class="news">' + n.items.filter((x) => x.on && (x.head || x.text)).map((x) => '<li><span class="news-ic" aria-hidden="true">' + icon(x.icon) + '</span><span>' + (x.head ? '<strong>' + esc(x.head) + '</strong> ' : '') + esc(x.text) + '</span></li>').join('') + '</ul>' +
        (ownNotes() ? '<p class="news-from">' + av(ed, true) + '<span>From ' + esc(nm(ed)) + '</span></p>' : '<p class="news-from"><span>From Two of Us</span></p>') +
        '<div class="dialog-actions"><button class="btn btn-primary" data-act="newsok">' + (d.preview ? 'Close the preview' : d.again ? 'Done' : 'Lovely, thanks') + '</button></div>';
    } else if (d.type === 'csv') {
      body = '<h2 id="dlgT">' + esc(d.title || 'Copy your spends') + '</h2><p>Copying isn\'t allowed here, so select all of this and copy it yourself.</p><textarea class="input" id="dlgCsv" readonly>' + esc(d.text) + '</textarea><div class="dialog-actions"><button class="btn btn-primary" data-act="dlgclose">Done</button></div>';
    }
    return '<div class="scrim" data-act="dlgclose"></div><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlgT">' + sheetTop(body) + '</div>';
  }
  /* Every sheet has a grabber to drag it down by, and a close X at the top right. A sheet with its own X in its heading
     keeps it; otherwise the X joins the heading, or sits in the corner of a sheet that opens on something else. */
  const SHEET_X = '<button type="button" class="icon-btn dlg-x" data-act="dlgx" aria-label="Close">' + icon('close') + '</button>';
  function sheetTop(body) {
    const grab = '<div class="dlg-grab" aria-hidden="true"></div>';
    if (body.indexOf('data-act="dlgclose" aria-label="Close"') >= 0) return grab + body;
    const m = /^((?:<p class="eyebrow">[^<]*<\/p>)?)<h2 id="dlgT"([^>]*)>([\s\S]*?)<\/h2>/.exec(body);
    if (m && m[2].indexOf('class="sr"') < 0) return grab + m[1] + '<div class="dlg-head"><h2 id="dlgT"' + m[2] + '>' + m[3] + '</h2>' + SHEET_X + '</div>' + body.slice(m[0].length);
    return grab + SHEET_X.replace('dlg-x"', 'dlg-x corner"') + body;
  }
  /* Drag a sheet down by its top to close it. Only from the top, and only while the sheet is scrolled to its top, so it
     never fights scrolling a long sheet. It follows the finger, and goes when pulled far enough or flicked. The
     listeners sit on the sheet itself, so scrolling the pages never waits on them. */
  let sheetDrag = null;
  function sheetHooks() {
    const sh = root.querySelector('.dialog:not(.scan)');
    if (!sh) return;
    sh.addEventListener('touchstart', sheetStart, { passive: true });
    sh.addEventListener('touchmove', sheetMove, { passive: false });
    sh.addEventListener('touchend', sheetDrop);
    sh.addEventListener('touchcancel', sheetDrop);
  }
  function sheetStart(ev) {
    sheetDrag = null;
    const sh = ev.currentTarget, t = ev.touches[0];
    if (ev.touches.length !== 1 || sh.scrollTop > 0 || ev.target.closest('input, textarea, select, [contenteditable]')) return;
    const top = sh.getBoundingClientRect().top, head = sh.querySelector('.dlg-head, .dlg-x');
    const band = Math.max(56, head ? head.getBoundingClientRect().bottom - top + 6 : 0);
    if (t.clientY - top > band) return;
    sheetDrag = { sh, y: t.clientY, x: t.clientX, dy: 0, vy: 0, at: Date.now(), on: false };
  }
  function sheetMove(ev) {
    const d = sheetDrag;
    if (!d) return;
    const t = ev.touches[0], dy = t.clientY - d.y, dx = t.clientX - d.x;
    if (!d.on) {
      if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
      /* Up, or sideways, is left to the sheet: scrolling it, or a swipe between cards. */
      if (dy <= 0 || Math.abs(dx) > dy || d.sh.scrollTop > 0) { sheetDrag = null; return; }
      d.on = true; d.sh.classList.add('dragging');
    }
    ev.preventDefault();
    const now = Date.now(), y = Math.max(0, dy);
    d.vy = (y - d.dy) / Math.max(1, now - d.at); d.dy = y; d.at = now;
    d.sh.style.setProperty('--drag', y + 'px');
    const scrim = root.querySelector('.scrim'); if (scrim) scrim.style.opacity = String(Math.max(0.2, 1 - y / 400));
  }
  function sheetDrop() {
    const d = sheetDrag;
    sheetDrag = null;
    if (!d || !d.on) return;
    const h = d.sh.getBoundingClientRect().height, go = d.dy > Math.min(120, h * 0.3) || (d.dy > 30 && d.vy > 0.6);
    d.sh.classList.remove('dragging');
    if (!go) {
      d.sh.style.setProperty('--drag', '0px');
      const scrim = root.querySelector('.scrim'); if (scrim) scrim.style.opacity = '';
    } else if (reduceMotion()) closeDialog();
    else {
      d.sh.classList.add('leaving'); d.sh.style.setProperty('--drag', (h + 40) + 'px');
      setTimeout(() => { if (d.sh.isConnected) closeDialog(); }, 180);
    }
  }

  /* ---------- toast ---------- */
  /* A note at the top of the screen. One that can be undone keeps an Undo button for 8 seconds, and waits while a
     finger or the keyboard is on it. */
  let toastTimer = null, toastUndo = null;
  function toast(msg, undo) {
    clearTimeout(toastTimer);
    toastUndo = typeof undo === 'function' ? undo : null;
    toastEl.classList.toggle('undo', !!toastUndo);
    if (toastUndo) {
      toastEl.innerHTML = '<span class="toast-msg">' + esc(msg) + '</span><button type="button" class="toast-undo" aria-label="' + esc('Undo ' + msg.replace(/^Deleted /, 'deleting ')) + '">Undo</button>';
    } else toastEl.textContent = msg;
    toastEl.classList.add('show');
    toastLater(toastUndo ? 8000 : 3200);
  }
  function toastLater(ms) { clearTimeout(toastTimer); toastTimer = setTimeout(toastHide, ms); }
  function toastHide() {
    clearTimeout(toastTimer);
    toastEl.classList.remove('show');
    toastUndo = null;
    const b = toastEl.querySelector('.toast-undo');
    if (b) { b.disabled = true; b.tabIndex = -1; }
  }
  toastEl.addEventListener('click', (ev) => {
    const b = ev.target.closest && ev.target.closest('.toast-undo');
    if (!b || b.disabled || !toastUndo) return;
    const fn = toastUndo;
    toastHide();
    fn();
  });
  toastEl.addEventListener('pointerenter', () => { if (toastUndo) clearTimeout(toastTimer); });
  toastEl.addEventListener('pointerleave', () => { if (toastUndo) toastLater(4000); });
  toastEl.addEventListener('focusin', () => { if (toastUndo) clearTimeout(toastTimer); });
  toastEl.addEventListener('focusout', () => { if (toastUndo) toastLater(4000); });

  /* ---------- navigation ---------- */
  function go(v) {
    if ((S.view === 'custom' || S.view === 'profile') && v !== S.view && draftDirty()) { openDialog({ type: 'leave', to: v }); return; }
    if (v === 'custom' || v === 'profile') { S.draft = makeDraft(); S.draftSaved = false; S.photoErr = null; }
    if (v === 'newsedit') { S.newsEdit = null; S.newsId = null; }
    if (v === 'cal' || v === 'deals') { if (!S.cal) initCal(); else if (v !== S.view) S.cal.picked = false; }
    if (v === 'deals' || v === 'tcn') loadFeed();
    if (v === 'out') { S.outF = 'all'; S.outDay = 'all'; S.outDaysX = 0; loadOut(); }
    if (v === 'recap') { S.recapOffset = S.view === 'home' ? -1 : 0; S.insMode = 'month'; v = 'insights'; }
    else if (v === 'insights' && S.view !== 'insights') { S.recapOffset = 0; S.insYearOff = 0; S.insSel = null; S.insDay = null; }
    if (v !== 'add') S.add = null;
    S.view = v; render(); window.scrollTo(0, 0);
  }

  /* ---------- actions ---------- */
  const ACT = {
    go: (v) => go(v),
    outgo: (k) => outGo(k),
    outf: (f) => { if (OUT_FILTERS.some((o) => o[0] === f)) { S.outF = f; render(); } },
    outmonth: (m) => { if (/^\d{4}-\d{2}$/.test(m || '')) { S.outM = m; S.outDay = 'all'; S.outDaysX = 0; render(); } },
    outday: (d) => { if (d === 'all' || ISO_DAY.test(d || '')) { S.outDay = d; render(); } },
    outpick: (k) => { if (OUT_KEY.test(k || '')) openDialog({ type: 'outpick', key: k }); },
    outstep: (n) => {
      const d = S.dialog, o = outScope().order, i = d && d.type === 'outpick' ? o.indexOf(d.key) : -1, j = i + (Number(n) > 0 ? 1 : -1);
      if (i >= 0 && j >= 0 && j < o.length) { d.key = o[j]; render(); }
    },
    outmore: (id) => { if (['plans', 'notes', 'finds'].indexOf(id) >= 0) { S.outOpen = Object.assign({}, S.outOpen, { [id]: !(S.outOpen && S.outOpen[id]) }); render(); } },
    outcal: (k) => openDialog({ type: 'outcal', key: k, back: S.dialog && S.dialog.type === 'outpick' ? { type: 'outpick', key: S.dialog.key } : null }),
    outics: (k) => outIcsSave(k),
    outgcal: (k) => { const x = outItems().filter((i) => i.key === k)[0]; if (x) window.open(gcalUrl(x), '_blank', 'noopener'); outBack(); render(); },
    outreload: () => { loadOut(true); render(); },
    outfinds: () => { S.outFindsAll = !S.outFindsAll; render(); },
    add: () => morph('open', () => openAdd({})),
    addon: (d) => openAdd({ date: d }),
    edit: (id) => openEdit(id),
    closeadd: () => morph('close', () => { const back = (S.add && S.add.from) || 'home'; S.add = null; S.view = back; render(); window.scrollTo(0, 0); }),
    key: (k) => pressKey(k),
    addcat: (c) => { S.add.category = S.add.category === c ? null : c; render(); },
    /* A recent spend, again: fills in its amount, category and note to check, and leaves who paid, the day and the split. */
    addagain: (k) => {
      const A = S.add, x = recentSpends().filter((r) => r.key === k)[0];
      if (!A || A.id || A.locked || !x) return;
      const C = cfg(), cats = C.categories.concat(C.categories.indexOf('Other') >= 0 ? [] : ['Other']);
      A.expr = centsToStr(x.amount); A.notes = []; A.title = x.title;
      if (cats.indexOf(x.category) >= 0) A.category = x.category;
      render();
    },
    addpayer: (p) => { S.add.payer = p; S.add.onCard = hasCard() && p === holder(); render(); },
    impwho: (p) => { if (p === 'a' || p === 'b') { S.impWho = p; render(); } },
    addpay: (m) => { if (['card', 'gift', 'both'].indexOf(m) >= 0) { S.add.pay = m; render(); } },
    addsplit: (m) => { S.add.splitMode = m; render(); },
    addstep: (d) => { S.add.splitA = L.clamp(S.add.splitA + Number(d), 0, 100); render(); },
    saveadd: () => saveAdd(),
    deladd: () => openDialog({ type: 'delete', id: S.add.id, fromAdd: true }),
    markadd: () => { const id = S.add.id; ACT.closeadd(); markEntries([id], 'personal', true); },
    delentry: (id) => openDialog({ type: 'delete', id }),
    mark: (arg) => { const i = arg.lastIndexOf('|'); markEntries([arg.slice(0, i)], arg.slice(i + 1), true); },
    shareday: (d) => markEntries(pendingAll().filter((e) => e.date === d).map((e) => e.id), 'shared', false),
    dismissimport: () => { S.importResult = null; render(); },
    selday: (d) => { S.cal.sel = d; S.cal.picked = true; render(); const c = document.getElementById('dayCard'); if (c && c.getBoundingClientRect().top > window.innerHeight - 120) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
    pickday: (d) => { initCal(d); go('cal'); },
    searchchip: (a) => { const Q = sq(), i = String(a).indexOf(':'), k = a.slice(0, i), v = a.slice(i + 1); if (k in Q) { Q[k] = Q[k] === v ? '' : v; Q.more = 0; render(); } },
    searchclear: () => { const Q = sq(); Q.q = ''; Q.more = 0; const el = document.getElementById('searchQ'); if (el) { el.value = ''; el.focus(); } searchPatch(); },
    searchreset: () => { const Q = sq(); Q.who = Q.when = Q.cat = ''; Q.more = 0; render(); },
    dealtab: (v) => { S.dealTab = v; render(); },
    searchmore: () => { sq().more += SEARCH_PAGE; searchPatch(); },
    addtrip: (v) => { if (!S.add) return; S.add.trip = v !== 'none' && tripById(v) ? v : null; S.add.tripAuto = false; render(); },
    tripnew: () => { S.tripForm = { id: null, name: '', start: '', end: '', budget: '', look: '', error: '' }; render(); const n = document.getElementById('tripName'); if (n) n.focus(); },
    tripgoal: () => { S.tripForm = goalTripForm(); render(); const n = document.getElementById('tripStart'); if (n) n.focus(); },
    tripgoalno: () => { if (S.readOnly) return; S.settings = Object.assign({}, S.settings, { goalTripSkip: true }); upsert('hh/settings', { goalTripSkip: true }, defaults()); render(); },
    triplook: (v) => { if (!S.tripForm) return; S.tripForm.look = v === 'none' ? '' : v; render(); },
    tripsave: () => saveTrip(),
    tripcancel: () => { S.tripForm = null; render(); },
    tripopen: (id) => { if (!tripById(id)) return; S.tripId = id; S.tripForm = null; S.tripReview = null; S.view = 'trip'; render(); window.scrollTo(0, 0); },
    tripedit: () => { const x = tripById(S.tripId); if (!x) return; S.tripForm = { id: x.id, name: x.name, start: x.start, end: x.end, budget: x.budget ? centsToStr(x.budget) : '', look: x.look || '', error: '' }; render(); window.scrollTo(0, 0); },
    tripadd: () => { const x = tripById(S.tripId); if (!x) return; const t = today(); openAdd({ trip: x.id, date: t > x.end ? x.end : t }); },
    tripdelask: () => { if (tripById(S.tripId)) openDialog({ type: 'tripdel', id: S.tripId }); },
    dlgtripdel: () => { const d = S.dialog, x = d && tripById(d.id); closeDialog(); if (!x) return; deleteTrip(x); S.tripForm = null; S.view = 'trips'; render(); window.scrollTo(0, 0); },
    tripday: (d) => { const el = document.getElementById('tday-' + d); if (el) { el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); const h = el.querySelector('h2'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } } },
    tripreview: (id) => { S.tripReview = S.tripReview === id ? null : id; render(); },
    tripmoveall: (id) => { const x = tripById(id); if (!x || S.readOnly) return; moveToTrip(tripLines(x).map((e) => e.id), x); S.tripReview = null; },
    tripline: (arg) => { const [id, tid] = String(arg || '').split('|'), x = tripById(tid); if (!x || S.readOnly) return; moveToTrip([id], x); },
    tripnot: (id) => {
      const r = S.byId[id]; if (!r || !r.e || S.readOnly) return;
      putEntries(r.ym, { [id]: Object.assign(clone(r.e), { tripNo: true, updatedAt: Date.now() }) }).then((ok) => { if (ok) toast('Kept ' + (r.e.title || 'it') + ' in day to day'); });
    },
    rcptrip: (v) => { const d = S.dialog; if (!d || !d.form) return; d.form.trip = v !== 'none' && tripById(v) ? v : null; d.form.tripAuto = false; render(); },
    dlgtabtrip: (v) => { const d = S.dialog; if (!d || d.type !== 'tabclose') return; d.trip = v !== 'none' && tripById(v) ? v : null; d.tripAuto = false; render(); },
    calmove: (n) => { S.enterDir = Number(n) > 0 ? 1 : -1; const t = L.addMonths(S.cal.y, S.cal.m, Number(n)); S.cal.y = t[0]; S.cal.m = t[1]; const first = ymKey(t[0], t[1]) + '-01'; S.cal.sel = today().slice(0, 7) === ymKey(t[0], t[1]) ? today() : first; S.cal.picked = false; render(); },
    caltoday: () => { initCal(); render(); },
    settle: () => { const b = balance(); if (b.state === 'square') return; openDialog({ type: 'settle', from: b.from, to: b.to, amount: centsToStr(b.amount) }); },
    tabstart: () => {
      const s = { open: true, date: today(), startedAt: Date.now(), items: {} };
      S.tab = s;
      enqueue('hh/tab', (ref) => doSet(ref, s)).then((ok) => { if (ok) knownDocs['hh/tab'] = true; });
      S.tabForm = { amount: '', label: '', payer: null }; render();
      setTimeout(() => { const el = document.getElementById('tabAmt'); if (el) el.focus(); }, 30);
    },
    tabpayer: (p) => { S.tabForm.payer = p; render(); },
    tabadd: () => {
      const F = S.tabForm, amt = L.parseMoneyInput(F.amount);
      if (!amt) { toast('Enter an amount first.'); const el = document.getElementById('tabAmt'); if (el) el.focus(); return; }
      const id = uid('i'), item = { amount: amt, label: String(F.label || '').trim().slice(0, 40), payer: F.payer || holder(), at: Date.now() };
      upsert('hh/tab', { items: { [id]: item } }, { open: true, date: today(), startedAt: Date.now(), items: {} });
      localTabItem(id, item);
      S.tabForm = { amount: '', label: '', payer: F.payer }; render();
      const el = document.getElementById('tabAmt'); if (el) el.focus();
    },
    tabdel: (id) => {
      const it = S.tab && S.tab.items && S.tab.items[id], kept = it && typeof it === 'object' ? clone(it) : null;
      upsert('hh/tab', { items: { [id]: null } }, { open: true, date: today(), startedAt: Date.now(), items: {} }).then((ok) => {
        if (!ok || !kept) return;
        const what = (kept.label || 'Spend') + ', ' + L.fmt(kept.amount);
        /* Put back only while the tab is still open, so it can't start a closed tab again. */
        toast('Deleted ' + what, () => {
          if (!(S.tab && S.tab.open)) { toast('The tab has been closed since'); return; }
          upsert('hh/tab', { items: { [id]: kept } }, { open: true, date: today(), startedAt: Date.now(), items: {} }); localTabItem(id, kept); render(); toast('Put back ' + what);
        });
      });
      localTabItem(id, null); render();
    },
    tabclose: () => openDialog({ type: 'tabclose', title: 'Day out', category: null, budget: true, trip: autoTrip((S.tab && S.tab.date) || today()), tripAuto: true }),
    tabdiscard: () => openDialog({ type: 'tabdiscard' }),
    recapmove: (n) => { S.enterDir = Number(n) > 0 ? 1 : -1; S.recapOffset = Math.min(0, S.recapOffset + Number(n)); render(); },
    insmode: (m) => { S.insMode = m === 'year' ? 'year' : 'month'; render(); },
    yearstory: (y) => { const n = Number(y); if (n >= 2000 && n <= 2100) openDialog({ type: 'yearstory', year: n, i: 0, at: performance.now(), dir: 1 }); },
    storystep: (n) => { if (performance.now() - storySwiped > 300) storyGo(Number(n), true); },
    storyswipe: (n) => { storySwiped = performance.now(); storyGo(Number(n), false); },
    storyclose: () => { if (S.dialog && S.dialog.type === 'yearstory') closeDialog(); },
    insyear: (n) => { S.enterDir = Number(n) > 0 ? 1 : -1; S.insYearOff = Math.min(0, S.insYearOff + Number(n)); S.insSel = null; S.insDay = null; render(); },
    insbar: (i) => insPick('m', Number(i)),
    insday: (i) => insPick('d', Number(i)),
    insopen: (i) => {
      const p = insYearData().ps[Number(i)];
      if (!p) return;
      S.recapOffset = Math.min(0, pIndex(p) - pIndex(curPeriod())); S.insMode = 'month'; render(); window.scrollTo(0, 0);
    },
    move: () => {
      const C = cfg(), p = L.shiftPeriod(curPeriod(), S.recapOffset), left = C.budget - sumAmt(counted(spendsIn(p)));
      if (!(left > 0) || typeof C.moves[p.start] === 'number') return;
      upsert('hh/settings', { goal: { saved: (C.goal.saved || 0) + left }, moves: { [p.start]: left } }, defaults())
        .then((ok) => { if (ok) toast('Moved ' + L.fmtRound(left) + ' to ' + C.goal.name); });
    },
    claim: (slot) => claim(slot),
    crentfrom: (p) => { S.draft.rent.from = p === 'a' ? 'a' : 'b'; S.draftSaved = false; render(); },
    aushow: () => { S.signin.show = !S.signin.show; render(); const el = document.getElementById('aupw'); if (el) el.focus(); },
    aumode: (m) => { S.signin.mode = m === 'create' ? 'create' : 'in'; S.signin.error = null; S.signin.note = null; render(); },
    auin: () => authDo('in'),
    aucreate: () => authDo('create'),
    aureset: () => {
      const A = S.signin, em = String(A.email || '').trim();
      if (!em) { A.error = 'Type your email first, then tap that again.'; A.note = null; render(); return; }
      S.auth.sendPasswordResetEmail(em).then(() => { A.error = null; A.note = 'Check your email for a link to set a new password.'; render(); }, (e) => { A.error = authMsg(e); render(); });
    },
    auverified: () => authCheckVerified(),
    auresend: () => {
      const u = S.auth && S.auth.currentUser, A = S.signin || (S.signin = { mode: 'in', email: '', password: '', error: null, note: null, busy: false });
      if (u) u.sendEmailVerification().then(() => { A.error = null; A.note = 'Sent. Check your inbox.'; render(); }, (e) => { A.error = authMsg(e); render(); });
    },
    gatestart: () => startHousehold(),
    gatehave: () => { S.gate.step = 'join'; S.gate.error = null; render(); },
    gatejoin: () => lookInvite(),
    gateconfirm: () => joinHousehold(),
    gateback: () => { lsSet('hh.join', ''); if (S.gate.from) { openHousehold(S.gate.from); render(); return; } S.gate.step = 'start'; S.gate.error = null; S.gate.code = ''; render(); },
    gateretry: () => { S.gate = null; render(); noHousehold(); },
    gonestart: () => { S.root.doc('/users/' + S.myId).delete().catch(noop).then(() => { lsSet('hh.hid', ''); lsSet('hh.pilot', ''); location.reload(); }); },
    invmake: () => makeInvite(),
    invshare: () => shareInvite(),
    invcopy: () => { if (S.invite && S.invite.code) copyText(inviteLink(S.invite.code), 'Link copied. Send it to ' + nm(other(S.me || 'a')) + '.'); },
    guideinvite: () => { go('settings'); if (!S.invite || !S.invite.code) makeInvite(); setTimeout(() => { const el = document.getElementById('partnerCard'); if (el) el.scrollIntoView({ block: 'center' }); }, 60); },
    guidepush: () => { go('settings'); setTimeout(() => { const el = document.getElementById('pushCard'); if (el) el.scrollIntoView({ block: 'center' }); }, 60); },
    a2hs: () => openDialog({ type: 'a2hs' }),
    gohelp: () => go('help'),
    guideoff: () => { lsSet('hh.guide', 'off'); render(); toast('Hidden. The guide is still in Settings, under How it works.'); },
    adminload: () => { adminLoad(); loadNotes(); },
    fbsend: () => sendFeedback(),
    fbread: () => markNotesRead(),
    adminpilot: (arg) => adminPilot(arg),
    lockcheck: () => lockCheck(),
    hhdelete: () => openDialog({ type: 'hhdelete' }),
    dlghhdelete: () => deleteHousehold(),
    auother: () => { lsSet('hh.create', '1'); ACT.auout(); },
    auout: () => { splashSet(null); lsSet(FACES, ''); if (S.auth) S.auth.signOut().then(() => location.reload(), () => location.reload()); },
    reload: () => location.reload(),
    welcomein: () => welcomeIn(),
    wnotme: () => { S.whoPick = true; render(); window.scrollTo(0, 0); },
    wpreview: () => { S.welcomePreview = true; S.welcomeT = 0; render(); window.scrollTo(0, 0); },
    wpclose: () => { S.welcomePreview = false; render(); const el = document.getElementById('cwelcome'); if (el) el.scrollIntoView({ block: 'center' }); },
    ccolour: (arg) => { const [p, k] = arg.split('|'); if (COLOUR_KEYS.indexOf(k) >= 0) { S.draft.colours[p] = k; S.draftSaved = false; render(); } },
    cscheme: (k) => { if (SCHEMES[k]) { S.draft.scheme = k; S.draftSaved = false; render(); } },
    cstep: (d) => { S.draft.splitA = L.clamp(S.draft.splitA + Number(d), 0, 100); S.draftSaved = false; render(); },
    cdelcat: (c) => { S.draft.categories = S.draft.categories.filter((x) => x !== c); S.draftSaved = false; render(); },
    caddcat: () => { addCat(S.draft); S.draftSaved = false; render(); const el = document.getElementById('dnewcat'); if (el) el.focus(); },
    caddsug: (c) => { if (S.draft.categories.indexOf(c) < 0) S.draft.categories.push(c); S.draftSaved = false; render(); },
    cholder: (p) => { S.draft.card.holder = p; S.draftSaved = false; render(); },
    cearns: (v) => {
      const c = S.draft.card;
      c.earns = v === 'none' ? null : v === 'other' ? 'other' : c.earns === v ? null : v;
      if (L.CARD_PRESETS[c.earns]) { const pr = L.CARD_PRESETS[c.earns]; c.rates = strRates(pr.rates); c.ratio = String(pr.ratio); }
      S.draftSaved = false; render();
    },
    cpreset: () => { const c = S.draft.card, pr = L.CARD_PRESETS[c.earns]; if (pr) { c.rates = strRates(pr.rates); c.ratio = String(pr.ratio); S.draftSaved = false; render(); } },
    cspot: (t) => { S.draft.spot.type = t; S.draftSaved = false; render(); },
    cskip: (c) => { const k = S.draft.budgetSkip, i = k.indexOf(c); if (i >= 0) k.splice(i, 1); else k.push(c); S.draftSaved = false; render(); },
    swstaged: () => { const P = S.impParsed; if (P) openSplitwise(P.groups, { rates: P.rates, rateNote: P.rateNote, staged: true }); },
    swswap: (gi) => { const m = S.dialog.maps[Number(gi)]; Object.keys(m).forEach((k) => { m[k] = other(m[k]); }); render(); },
    swimport: () => doSplitwise(),
    swtrim: () => openDialog({ type: 'swtrim', cut: today().slice(0, 4) + '-01-01', dropCats: true, busy: false, error: null }),
    swtrimgo: () => doSwTrim(),
    newsok: () => closeDialog(),
    factnext: () => { S.factN++; lsSet('hh.factN', String(S.factN)); const c = document.getElementById('factCard'); if (c) c.outerHTML = factCard(null, true); },
    pushon: () => pushOn(),
    pushoff: () => pushOff(),
    noticex: (k) => { markSeen(k); render(); },
    noticego: (k) => { markSeen(k); ACT.godeals(); },
    godeals: () => go('deals'),
    feedretry: () => { loadFeed(true); render(); },
    spstore: (v) => { S.spStore = v || 'all'; S.spAll = false; render(); },
    spaisle: (v) => { S.spAisle = S.spAisle === v ? 'all' : (v || 'all'); S.spAll = false; render(); },
    spwatch: () => {
      S.spWatch = !S.spWatch; S.spAll = false; S.spAisle = 'all'; render();
      if (S.spWatch) { const c = document.getElementById('spCard'); if (c) c.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }); }
    },
    watchopen: () => openDialog({ type: 'watch' }),
    spitem: (k) => openDialog({ type: 'spitem', key: k }),
    aitoken: () => { S.aiTokNew = ''; openDialog({ type: 'aitoken' }); },
    aitoksave: () => {
      const t = String(S.aiTokNew || '').trim(), el = document.getElementById('aiTokIn');
      if (!UUID.test(t)) { S.dialog.err = 'That doesn\'t look like an App Check token. It\'s 36 characters, like 1a2b3c4d-1a2b-1a2b-1a2b-1a2b3c4d5e6f.'; render(); return; }
      if (el) el.value = '';
      S.aiTokNew = ''; S.aiDoc = Object.assign({}, S.aiDoc || {}, { appCheckDebug: t });
      upsert('hh/ai', { appCheckDebug: t }, {});
      S.dialog = null;
      if (aiLoad) { toast('Saved. The app reopens to use it'); setTimeout(() => location.reload(), 1200); render(); return; }
      render(); toast('Saved. Capture a receipt to try it');
    },
    aitokdel: () => {
      S.aiDoc = Object.assign({}, S.aiDoc || {}, { appCheckDebug: '' });
      upsert('hh/ai', { appCheckDebug: '' }, {});
      S.dialog = null; render(); toast('Token removed');
      if (aiLoad) setTimeout(() => location.reload(), 1200);
    },
    ghtoken: () => { S.ghTokNew = ''; openDialog({ type: 'ghtoken' }); },
    /* Checks the token by starting the job for real (with a test pop-up for this phone, if it's on), and saves it only if GitHub says yes. */
    ghtoksave: () => {
      const d = S.dialog, t = String(S.ghTokNew || '').replace(/\s+/g, '');
      if (!d || d.type !== 'ghtoken' || d.busy) return;
      if (!GH_TOKEN.test(t)) { d.err = 'That doesn\'t look like a GitHub token. It starts with github_pat_ and runs to about 90 letters and numbers.'; render(); return; }
      if (!ghRepo()) { d.err = ghWhy(0); render(); return; }
      const P = pushCfg(), mine = P.subs.some((x) => x.id === myPushId() && x.who === S.me && x.vapid === P.pub && !x.stale);
      const test = mine ? { id: uid('t'), at: Date.now(), self: true, n: nm(S.me), t: '🔔 Instant pop-ups are on', b: 'When ' + nm(other(S.me)) + ' adds a spend, it pops up here within a minute.' } : null;
      d.busy = true; d.err = ''; render();
      (test ? noteEvent(test) : Promise.resolve(true)).then(() => startJob(t)).then((st) => {
        const open = S.dialog === d;
        d.busy = false;
        if (jobOk(st)) {
          const el = document.getElementById('ghTokIn');
          if (el) el.value = '';
          S.ghTokNew = ''; S.aiDoc = Object.assign({}, S.aiDoc || {}, { ghToken: t }); lsSet('hh.ghFail', '');
          upsert('hh/ai', { ghToken: t }, {});
          if (open) S.dialog = null;
          render(); toast(test ? 'Saved. A test pop-up is on its way' : 'Saved. New spends now pop up within a minute');
          return;
        }
        if (test) dropEvent(test.id);
        if (open) { d.err = ghWhy(st); render(); }
      });
    },
    ghtokdel: () => {
      S.aiDoc = Object.assign({}, S.aiDoc || {}, { ghToken: '' }); lsSet('hh.ghFail', '');
      upsert('hh/ai', { ghToken: '' }, {});
      S.dialog = null; render(); toast('Token removed. New spends wait for the morning or evening check');
    },
    spsortbest: () => { S.spSort = 'best'; S.spAll = false; render(); },
    shoplist: () => openDialog({ type: 'shoplist' }),
    listadd: (k) => {
      const x = findSpecial(k);
      if (!x || S.readOnly) return;
      addToList({ n: x.n, s: x.s, p: centsOk(x.now), w: centsOk(x.was), link: linkOk(x.link), to: specialEnd(x) });
      S.dialog = null; render(); toast('Added to the weekend list');
    },
    listoff: (k) => {
      const x = findSpecial(k);
      if (!x || S.readOnly) return;
      saveList(dealsCfg().list.filter((i) => listKey(i) !== listKey(x)));
      S.dialog = null; render(); toast('Taken off the weekend list');
    },
    watchfor: (k) => { const x = findSpecial(k); if (!x) return; S.watchNew = watchWord(x.n); openDialog({ type: 'watch' }); },
    listtick: (id) => { if (S.readOnly) return; saveList(dealsCfg().list.map((i) => (i.id === id ? Object.assign({}, i, { done: !i.done }) : i))); render(); },
    listdel: (id) => { if (S.readOnly) return; saveList(dealsCfg().list.filter((i) => i.id !== id)); render(); },
    listclear: () => { if (S.readOnly) return; saveList(dealsCfg().list.filter((i) => !i.done)); render(); },
    listnew: () => {
      const n = String(S.listNew || '').trim().replace(/\s+/g, ' ').slice(0, 60), el = () => document.getElementById('listIn');
      if (!n || S.readOnly) { if (el()) el().focus(); return; }
      S.listNew = '';
      if (el()) el().value = '';
      if (dealsCfg().list.length >= 80) { toast('That\'s the most the list keeps. Clear some ticked things first.'); render(); return; }
      addToList({ n });
      render();
      if (el()) el().focus();
    },
    /* The Calendar, on a sale day's month with that day picked. */
    salecal: (d) => { go('cal'); initCal(ISO_DAY.test(d || '') ? d : today()); render(); window.scrollTo(0, 0); },
    rcptype: () => { S.dialog = null; if (S.view === 'add') render(); else openAdd({ from: S.view === 'upload' ? 'upload' : 'home' }); },
    rcpitem: (i) => {
      const f = S.dialog && S.dialog.form, x = f && f.items[Number(i)];
      if (!x) return;
      const order = ['shared', f.payer, f.payer === 'a' ? 'b' : 'a'];
      x.who = order[(order.indexOf(x.who) + 1) % 3]; S.dialog.error = null; render();
    },
    rcppaid: (p) => { const f = S.dialog && S.dialog.form; if (!f) return; f.payer = p === 'b' ? 'b' : 'a'; S.dialog.error = null; render(); },
    rcpsave: () => saveReceipt(),
    rcpoff: () => { const f = S.dialog && S.dialog.form; if (f && f.offer) { f.disc = (f.offer / 100).toFixed(2); rcpOff(f); render(); } },
    snapsave: () => saveSnaps(),
    snapdel: (id) => {
      if (S.readOnly) return;
      saveDeals({ snaps: dealsCfg().snaps.filter((x) => x.id !== id) });
      S.dialog = null; toast('Taken off the specials'); render();
    },
    spmore: () => { S.spAll = !S.spAll; render(); if (!S.spAll) { const el = document.getElementById('spList'); if (el) el.scrollIntoView({ block: 'nearest' }); } },
    ozball: () => { S.ozbAll = !S.ozbAll; render(); },
    tcnopen: (arg) => { S.tcnOpen = S.tcnOpen === arg ? '' : String(arg || '').slice(0, 40); render(); },
    tcnall: () => { S.tcnAll = !S.tcnAll; render(); },
    tcnpay: (arg) => { S.tcnPay = arg === 'card' ? 'card' : 'amex'; render(); },
    watchadd: () => {
      const w = String(S.watchNew || '').trim().replace(/\s+/g, ' ').slice(0, 30), D = dealsCfg();
      const el = () => document.getElementById('watchIn');
      if (!w) { if (el()) el().focus(); return; }
      S.watchNew = '';
      if (el()) el().value = ''; // or Chrome's change event, as the old box is swapped out, would put the word back
      if (!D.watch.some((x) => x.toLowerCase() === w.toLowerCase())) {
        if (D.watch.length >= 30) { toast('That\'s the most words the watch list keeps.'); render(); return; }
        saveDeals({ watch: D.watch.concat([w]) });
      }
      render();
      if (el()) el().focus();
    },
    watchdel: (w) => { const D = dealsCfg(); saveDeals({ watch: D.watch.filter((x) => x !== w) }); render(); },
    saleidea: (key) => {
      const x = SALE_IDEAS.filter((i) => i.key === key)[0], D = dealsCfg(), t = today();
      if (!x || D.sales.some((s) => s.key === key)) return;
      const sale = { id: uid('sale'), key: x.key, store: x.store, offer: x.offer, where: x.where, note: x.note, link: x.link, rule: clone(x.rule), keen: true, skip: [], on: [] };
      saveDeals({ sales: D.sales.concat([sale]) }).then((ok) => { if (ok) toast('Added ' + x.store + '. Next one is ' + L.fmtDay(nextSale(sale, t))); });
      render();
    },
    saleadd: (d) => openDialog({ type: 'sale', id: null, form: saleForm(null, ISO_DAY.test(d || '') ? d : null), error: null }),
    saleopen: (id) => { const s = dealsCfg().sales.filter((x) => x.id === id)[0]; if (s) openDialog({ type: 'sale', id, form: saleForm(s), error: null }); },
    salesave: () => {
      const d = S.dialog, F = d && d.form;
      if (!F) return;
      const store = String(F.store || '').trim().replace(/\s+/g, ' ').slice(0, 40), rule = formRule(F), D = dealsCfg();
      if (!store) { d.error = 'Which shop is it at?'; d.focused = false; render(); return; }
      if (!rule) { d.error = 'Pick the date of the sale.'; render(); return; }
      const base = d.id ? D.sales.filter((x) => x.id === d.id)[0] : null;
      if (!base && D.sales.length >= 30) { d.error = 'That\'s the most sale days this can keep.'; render(); return; }
      const sale = Object.assign({}, base || { id: uid('sale'), key: '', note: '', link: '', skip: [], on: [] },
        { store, offer: String(F.offer || '').trim().slice(0, 60), where: String(F.where || '').trim().slice(0, 80), rule, keen: !!F.keen });
      if (base && JSON.stringify(base.rule) !== JSON.stringify(rule)) { sale.skip = []; sale.on = []; }
      if (base && base.keen !== sale.keen) { sale.skip = []; sale.on = []; }
      saveDeals({ sales: base ? D.sales.map((x) => (x.id === base.id ? sale : x)) : D.sales.concat([sale]) }).then((ok) => { if (ok) toast(base ? 'Saved ' + store : 'Added ' + store); });
      S.dialog = d.back ? { type: d.back } : null; render();
    },
    saledel: () => {
      const d = S.dialog, D = dealsCfg(), s = d && D.sales.filter((x) => x.id === d.id)[0];
      if (!s) return;
      saveDeals({ sales: D.sales.filter((x) => x.id !== s.id) }).then((ok) => { if (ok) toast('Removed ' + s.store); });
      S.dialog = d.back ? { type: d.back } : null; render();
    },
    salekeen: (arg) => {
      const i = arg.lastIndexOf('|'), id = arg.slice(0, i), date = arg.slice(i + 1), D = dealsCfg();
      saveDeals({ sales: D.sales.map((s) => {
        if (s.id !== id) return s;
        const x = Object.assign({}, s, { skip: s.skip.slice(), on: s.on.slice() }), list = s.keen ? x.skip : x.on, j = list.indexOf(date);
        if (j >= 0) list.splice(j, 1); else list.push(date);
        return x;
      }) });
      render();
    },
    walletadd: () => openDialog({ type: 'walletedit', form: { id: '', prog: 'everyday', name: '', num: '', who: S.me || 'both', fmt: 'auto', note: '' }, error: null }),
    walletshow: (id) => { lsSet('hh.lastCard', id); morph('card', () => openDialog({ type: 'wallet', id }), () => { const b = cardFrom(id); if (b) b.classList.add('vt-card'); }); },
    walletpick: (id) => { const d = S.dialog; if (!d || d.type !== 'wallet' || d.id === id) return; lsSet('hh.lastCard', id); const o = walletDeck(cfg()).map((c) => c.id); d.go = o.indexOf(id) > o.indexOf(d.id) ? 1 : -1; d.id = id; render(); slideCard(d.go); },
    walletedit: (id) => { const c = cfg().wallet.filter((x) => x.id === id)[0]; if (c) openDialog({ type: 'walletedit', form: Object.assign({}, c), error: null }); },
    walletsave: () => walletSave(),
    walletstep: (n) => {
      const d = S.dialog, o = walletDeck(cfg()).map((c) => c.id), i = d && d.type === 'wallet' ? o.indexOf(d.id) : -1, j = i + (Number(n) > 0 ? 1 : -1);
      if (i >= 0 && j >= 0 && j < o.length) ACT.walletpick(o[j]);
    },
    walletwho: (w) => { const d = S.dialog; if (d && d.type === 'walletedit' && ['a', 'b', 'both'].indexOf(w) >= 0) { d.form.who = w; render(); } },
    walletdel: (id) => {
      const C = cfg(), i = C.wallet.findIndex((x) => x.id === id), c = C.wallet[i], kept = rawItem('wallet', id) || clone(c);
      upsert('hh/settings', { wallet: C.wallet.filter((x) => x.id !== id) }, defaults()).then((ok) => {
        if (ok && c) toast('Deleted ' + walletName(c), () => upsert('hh/settings', { wallet: putBack(cfg().wallet, kept, i) }, defaults()).then((ok2) => { if (ok2) toast('Put back ' + walletName(c)); }));
      });
      closeDialog();
    },
    walletcol: (hex) => { const d = S.dialog; if (d && d.type === 'walletedit') { d.form.col = HEX_RE.test(hex || '') ? hex.toUpperCase() : ''; d.form.colFrom = d.form.col ? 'you' : ''; render(); } },
    walletscan: (id) => { if (cfg().wallet.some((x) => x.id === id)) { S.dialog = { type: 'walletscan', id }; render(); } },
    walletcopy: (id) => { const c = cfg().wallet.filter((x) => x.id === id)[0]; if (c) copyText(c.num, 'Copied the ' + walletName(c) + ' number'); },
    billsopen: () => openDialog({ type: 'bills', form: { name: '', amount: '', every: 'quarter', from: '' }, error: null }),
    billadd: () => {
      const d = S.dialog, F = d && d.form, C = cfg();
      if (!F) return;
      const name = String(F.name || '').trim().slice(0, 40), amount = L.parseMoneyInput(String(F.amount || ''));
      if (!name) { d.error = 'Give the bill a name, like Strata.'; render(); return; }
      if (!(amount > 0)) { d.error = 'Add about how much it is, like 1500.'; render(); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(F.from || '')) { d.error = 'Pick when it\'s next due.'; render(); return; }
      if (C.bills.length >= 30) { d.error = 'That\'s the most bills this can keep.'; render(); return; }
      upsert('hh/settings', { bills: C.bills.concat([{ id: uid('b'), name, amount, every: EVERY_DAYS[F.every] ? F.every : 'quarter', from: F.from }]) }, defaults()).then((ok) => { if (ok) toast('Added ' + name); });
      d.form = { name: '', amount: '', every: F.every, from: '' }; d.error = null; render();
    },
    billdel: (id) => {
      const C = cfg(), i = C.bills.findIndex((b) => b.id === id), b = C.bills[i], kept = rawItem('bills', id) || clone(b);
      upsert('hh/settings', { bills: C.bills.filter((x) => x.id !== id) }, defaults()).then((ok) => {
        if (ok && b) toast('Deleted ' + b.name, () => upsert('hh/settings', { bills: putBack(cfg().bills, kept, i) }, defaults()).then((ok2) => { if (ok2) toast('Put back ' + b.name); }));
      });
      render();
    },
    billhide: (k) => { const C = cfg(); if (C.billsHide.indexOf(k) < 0) upsert('hh/settings', { billsHide: C.billsHide.concat([k]) }, defaults()).then((ok) => { if (ok) toast("Got it, that one's not a bill"); }); },
    inscat: (c) => openDialog({ type: 'inscat', cat: c, open: null }),
    inscatopen: (id) => { const d = S.dialog; if (d && d.type === 'inscat') { d.open = d.open === id ? null : id; render(); } },
    inscatset: (arg) => {
      const i = arg.lastIndexOf('|'), id = arg.slice(0, i), cat = arg.slice(i + 1), r = S.byId[id], C = cfg();
      if (!r || !r.e) return;
      putEntries(r.ym, { [id]: Object.assign({}, r.e, { category: cat, updatedAt: Date.now() }) }).then((ok) => { if (ok) toast('Moved to ' + cat); });
      if (r.e.source === 'import' && r.e.key && C.remember && C.categories.indexOf(cat) >= 0) saveRule(r.e.key, null, cat);
      if (S.dialog && S.dialog.type === 'inscat') S.dialog.open = null;
      render();
    },
    newsopen: () => { const n = publishedNote(); if (n) openDialog({ type: 'news', id: n.id, again: true }); },
    newsitem: (i) => { const n = S.newsEdit, it = n && n.items[Number(i)]; if (!it) return; it.on = !it.on; saveNote(); render(); },
    newspreview: () => { if (S.newsEdit) openDialog({ type: 'news', preview: true, id: S.newsEdit.id }); },
    newspublish: () => {
      if (!S.newsEdit) return;
      const them = nm(other(S.me));
      saveNote({ status: 'published', publishedAt: Date.now() }).then((ok) => { if (ok) toast('Done. ' + them + ' sees it next time the app opens.'); });
      render();
    },
    newsdraft: () => { saveNote({ status: 'draft', publishedAt: 0 }); render(); },
    newsskip: () => { saveNote({ status: 'skipped', publishedAt: 0 }); render(); toast("This one won't be shown."); },
    newsreset: () => { resetNote(); render(); },
    newspick: (id) => { S.newsId = id; S.newsEdit = null; render(); window.scrollTo(0, 0); },
    photodel: (p) => { savePhoto(p === 'b' ? 'b' : 'a', null).then((ok) => { if (ok) toast('Photo removed'); }); render(); },
    savecustom: () => saveCustom(),
    copycsv: () => {
      const csv = L.entriesToCSV(S.entries, { a: nm('a'), b: nm('b') });
      const fallback = () => openDialog({ type: 'csv', text: csv });
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(csv).then(() => toast('Copied ' + S.entries.length + ' spends. Paste into a spreadsheet.'), fallback);
      else fallback();
    },
    sme: (p) => { S.setup.me = p; S.setup.error = null; render(); },
    scolour: (arg) => { const [p, k] = arg.split('|'); if (COLOUR_KEYS.indexOf(k) >= 0) { S.setup.colours[p] = k; render(); } },
    sscheme: (k) => { if (SCHEMES[k]) { S.setup.scheme = k; render(); } },
    sstep: (d) => { S.setup.splitA = L.clamp(S.setup.splitA + Number(d), 0, 100); render(); },
    scat: (c) => { const U = S.setup, i = U.categories.indexOf(c); if (i >= 0) U.categories.splice(i, 1); else U.categories.push(c); render(); },
    saddcat: () => { addCat(S.setup); render(); const el = document.getElementById('snewcat'); if (el) el.focus(); },
    sholder: (p) => { S.setup.holder = p; render(); },
    searns: (v) => { S.setup.earns = v === 'none' ? null : v === 'other' ? 'other' : S.setup.earns === v ? null : v; render(); },
    snext: () => setupNext(),
    sback: () => { S.setup.step = Math.max(1, S.setup.step - 1); S.setup.error = null; render(); window.scrollTo(0, 0); },
    sfinish: () => setupFinish(),
    dlgclose: () => closeDialog(),
    dlgx: () => closeDialog(),
    dlgcat: (c) => { S.dialog.category = S.dialog.category === c ? null : c; render(); },
    dlgsettle: () => {
      const d = S.dialog, amt = L.parseMoneyInput(d.amount);
      if (!amt) { d.error = 'Enter the amount that was paid.'; d.focused = false; render(); return; }
      const e = makeEntry({ id: uid('s'), kind: 'settlement', source: 'manual', status: 'shared', date: today(), title: 'Settling up', amount: amt, from: d.from, to: d.to });
      putEntries(e.date.slice(0, 7), { [e.id]: e }).then((ok) => { if (ok) toast('Recorded ' + L.fmt(amt) + ' from ' + nm(d.from) + ' to ' + nm(d.to)); });
      closeDialog();
    },
    dlgdelete: () => {
      const d = S.dialog, r = S.byId[d.id];
      if (r) {
        /* Kept exactly as it was stored, so Undo puts the same entry back in the same month. */
        const id = d.id, ym = r.ym, ents = S.months[ym] && S.months[ym].entries, kept = ents && ents[id] ? clone(ents[id]) : null;
        const what = r.e ? entryWhat(r.e) : 'it';
        putEntries(ym, { [id]: null }).then((ok) => {
          if (ok) toast('Deleted ' + what, kept ? () => putEntries(ym, { [id]: kept }).then((ok2) => { if (ok2) toast('Put back ' + what); }) : null);
        });
      }
      S.dialog = null;
      if (d.fromAdd) { const back = (S.add && S.add.from) || 'home'; S.add = null; S.view = back; }
      render();
    },
    dlgtabclose: () => closeTab(S.dialog.title, S.dialog.category, S.dialog.budget, S.dialog.trip),
    dlgtabdiscard: () => {
      enqueue('hh/tab', (ref) => doSet(ref, { open: false, date: null, startedAt: null, items: {} }));
      S.dialog = null; S.tabForm = { amount: '', label: '', payer: null }; render(); toast('Tab discarded');
    },
    dlgdiscard: () => { const to = S.dialog.to; S.dialog = null; S.draft = null; S.draftSaved = true; go(to); },
    dlgsaveleave: () => { const to = S.dialog.to; S.dialog = null; if (!saveCustom(() => go(to))) { /* stays on Customise with the error */ } }
  };
  function addCat(T) {
    const v = String(T.newCat || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!v) return;
    const exists = T.categories.some((c) => c.toLowerCase() === v.toLowerCase());
    if (!exists && T.categories.length < 30) T.categories.push(v.charAt(0).toUpperCase() + v.slice(1));
    T.newCat = '';
  }
  const CHANGE = {
    /* A new card type: airline and hotel numbers show as just the number, shop cards as a barcode. */
    walletfmt: () => walletPreview(),
    walletcolany: (el) => { const d = S.dialog; if (d && d.type === 'walletedit' && HEX_RE.test(el.value || '')) { d.form.col = el.value.toUpperCase(); d.form.colFrom = 'you'; render(); } },
    walletprog: () => { const d = S.dialog; if (d && d.type === 'walletedit' && !d.form.id) d.form.fmt = LOY_NUM_ONLY[d.form.prog] ? 'none' : 'auto'; render(); },
    adddate: (el) => {
      if (!S.add) return;
      if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) S.add.date = el.value; else el.value = S.add.date;
      const l = document.getElementById('dateLbl'); if (l) l.textContent = L.fmtDay(S.add.date);
      if (cfg().trips.length) { if (S.add.tripAuto) S.add.trip = (tripOn(S.add.date) || {}).id || null; render(); }
    },
    importfile: (el) => { const f = el.files && el.files[0]; importFile(f); el.value = ''; },
    spshopsel: (el) => { S.spStore = el.value || 'all'; S.spAll = false; render(); },
    spsortsel: (el) => { S.spSort = SP_SORTS.some((o) => o[0] === el.value) ? el.value : 'best'; S.spAll = false; render(); },
    spcatsel: (el) => { const v = el.value || 'all'; S.spWatch = v === 'watch'; S.spAisle = v === 'watch' ? 'all' : v; S.spAll = false; render(); },
    rcpdate: () => { if (cfg().trips.length) render(); },
    rcpfile: (el) => { const f = el.files && el.files[0]; el.value = ''; startReceipt(f); },
    snapfile: (el) => { const f = el.files ? Array.prototype.slice.call(el.files) : []; el.value = ''; startSnaps(f); },
    /* Ticking keeps the list where it is: only the button's count changes. */
    snapcount: () => { const d = S.dialog, b = document.getElementById('snapGo'); if (d && d.form && b) b.textContent = snapLabel(d.form.items.filter((x) => x.on).length); },
    remember: (el) => { upsert('hh/settings', { remember: !!el.checked }, defaults()); },
    dirty: () => { S.draftSaved = false; },
    festivetoggle: () => { S.draftSaved = false; render(); },
    triplooksset: (el) => { if (S.readOnly || !el) return; const on = !!el.checked; S.settings = Object.assign({}, S.settings, { tripLooks: on }); upsert('hh/settings', { tripLooks: on }, defaults()); render(); },
    festiveset: (el) => { if (S.readOnly || !el) return; const on = !!el.checked; S.settings = Object.assign({}, S.settings, { festive: on }); upsert('hh/settings', { festive: on }, defaults()); render(); },
    /* A different bank changes which points questions show. */
    cbank: () => { const c = S.draft.card; if (c.bank !== 'Westpac' && L.CARD_PRESETS[c.earns]) c.earns = null; if (c.bank === 'Westpac' && c.earns === 'other') c.earns = null; S.draftSaved = false; render(); },
    sbank: () => { const U = S.setup; if (U.bank !== 'Westpac' && L.CARD_PRESETS[U.earns]) U.earns = null; if (U.bank === 'Westpac' && U.earns === 'other') U.earns = null; render(); },
    swfiles: (el) => {
      const files = Array.from(el.files || []);
      el.value = '';
      if (!files.length) return;
      Promise.all(files.map(readFileText)).then((texts) => {
        const groups = [], errs = [];
        texts.forEach((t) => { const g = L.parseSplitwise(L.parseCSV(t)); if (g.error) errs.push(g.error); else groups.push(g); });
        if (!groups.length) { S.importResult = { error: errs[0] || "That doesn't look like a Splitwise export." }; render(); return; }
        openSplitwise(groups, {});
      }, () => { S.importResult = { error: "That file couldn't be opened. Export it again from Splitwise and try once more." }; render(); });
    },
    swtrimrefresh: () => swTrimRefresh(),
    pushpref: (el) => {
      const a = el.getAttribute('data-arg'), k = a === 'sale' || a === 'spends' ? a : 'specials', cur = pushCfg().prefs[S.me];
      upsert('hh/push', { prefs: { [S.me]: Object.assign({}, cur, { [k]: !!el.checked }) } }, PUSH_BASE);
    },
    salerefresh: () => { if (S.dialog && S.dialog.type === 'sale') S.dialog.error = null; render(); },
    newssave: () => { if (S.newsEdit) saveNote(); },
    photo: (el) => {
      const p = el.getAttribute('data-arg') === 'b' ? 'b' : 'a', f = el.files && el.files[0];
      el.value = '';
      if (!f) return;
      S.photoBusy = p; S.photoErr = null; render();
      readPhoto(f).then((url) => savePhoto(p, url).then((ok) => {
        S.photoBusy = null;
        if (ok) toast('Photo saved'); else S.photoErr = { p, msg: "The photo didn't save. Try again." };
        render();
      }), () => { S.photoBusy = null; S.photoErr = { p, msg: "That photo couldn't be opened. Try a JPEG or PNG." }; render(); });
    },
    /* Waits while someone is still typing or tapping, so a field isn't swapped out from under them. */
    rerender: () => safeRender()
  };

  const INPUT = {
    searchq: (el) => { const Q = sq(); Q.q = String(el.value || '').slice(0, 80); Q.more = 0; searchPatch(); },
    walletform: () => { walletColPatch(); brandLookup(); },
    addgift: () => { if (S.add) updateAmount(); },
    /* Typing a name updates the "Which one are you?" buttons in place, without redrawing the field being typed in. */
    snames: () => {
      const U = S.setup;
      if (!U) return;
      ['a', 'b'].forEach((p) => {
        const b = root.querySelector('[data-act="sme"][data-arg="' + p + '"]');
        if (b) b.textContent = String(U.names[p] || '').trim() || (p === 'a' ? 'Person one' : 'Person two');
      });
    },
    swrefresh: () => {
      const el = document.getElementById('swResult');
      if (el && S.dialog && S.dialog.type === 'splitwise') el.innerHTML = swResultHtml(swPreview(S.dialog));
    },
    swtrimrefresh: () => swTrimRefresh(),
    spsearch: () => { S.spAll = false; const el = document.getElementById('spList'); if (el) el.innerHTML = spListHtml(); },
    tcnsearch: () => { const el = document.getElementById('tcnList'); if (el) el.innerHTML = tcnListHtml(); },
    tcncalc: () => { const el = document.getElementById('tcnCalcOut'); if (el) el.innerHTML = tcnCalcHtml(); },
    /* Typing a discount takes it off the total. */
    rcpdisc: () => { const f = S.dialog && S.dialog.form; if (f) { rcpOff(f); const t = document.getElementById('rcpTotal'); if (t) t.value = f.total; INPUT.rcpsum(); } },
    rcpsum: () => { const el = document.getElementById('rcpSum'); if (el && S.dialog && S.dialog.form) el.innerHTML = receiptSumHtml(S.dialog.form); }
  };

  /* ---------- Splitwise ---------- */
  function swCategories(groups) {
    const n = {};
    groups.forEach((g) => g.rows.forEach((r) => { const c = r.category; if (c && !/^(general|payment|rent)$/i.test(c)) n[c] = (n[c] || 0) + 1; }));
    return Object.keys(n).sort((x, y) => n[y] - n[x]).map((c) => c.slice(0, 24));
  }
  function stagedCard() {
    const P = S.impParsed;
    if (S.impBad && !S.readOnly && S.view === 'home') return '<button class="card row-card attn" data-act="go" data-arg="upload"><span><span class="k">Splitwise history</span><span class="row-t">Choose your Splitwise files in Upload</span></span>' + icon('arrow') + '</button>';
    if (!P || S.readOnly) return '';
    const fresh = P.groups.reduce((n, g) => n + g.rows.filter((r) => !S.byId[r.id]).length, 0);
    if (!fresh) return '';
    const from = P.groups.map((g) => g.from).sort()[0], to = P.groups.map((g) => g.to).sort().slice(-1)[0];
    return '<section class="card note-card"><h2>Your Splitwise history is ready</h2><p style="margin-bottom:12px">' + fresh + ' expenses from ' + P.groups.length + (P.groups.length === 1 ? ' group' : ' groups') + ', ' + esc(dateY(from)) + ' to ' + esc(dateY(to)) + '. Bring them in and the app carries on where Splitwise left off.</p>' +
      '<button class="btn btn-primary" data-act="swstaged">Review and bring it in</button></section>';
  }
  function openSplitwise(groups, opts) {
    const names = { a: nm('a'), b: nm('b') }, foreign = [], rates = {};
    groups.forEach((g) => g.currencies.forEach((c) => { if (c !== 'AUD' && foreign.indexOf(c) < 0) foreign.push(c); }));
    foreign.forEach((c) => { const r = opts.rates && Number(opts.rates[c]); rates[c] = r > 0 ? r.toFixed(2) : ''; });
    openDialog({ type: 'splitwise', groups, maps: groups.map((g) => L.mapPeople(g.people, names).map), rates, rateNote: opts.rateNote || '', foreign, addCats: true, cutover: true, staged: !!opts.staged, busy: false, error: null });
  }
  function swPreview(d) {
    const rates = {};
    d.foreign.forEach((c) => { const v = parseFloat(d.rates[c]); if (v > 0) rates[c] = v; });
    const built = L.buildSplitwise(d.groups, d.maps, rates);
    const fresh = built.entries.filter((e) => !S.byId[e.id]);
    return { built, fresh, after: L.netBalances(S.entries.concat(fresh)) };
  }
  function viewerLine(netA) {
    const me = S.me || 'a', v = me === 'a' ? netA : -netA;
    if (Math.abs(v) < 1) return 'All square';
    return v < 0 ? 'You owe ' + nm(other(me)) + ' ' + L.fmt(-v) : nm(other(me)) + ' owes you ' + L.fmt(v);
  }
  function swResultHtml(pv) {
    return pv.built.missing.length ? 'Add the exchange rate above to see your balance.' : 'After this, Home will show: <strong>' + esc(viewerLine(pv.after.a)) + '</strong>';
  }
  function groupLines(g, map) {
    return Object.keys(g.totals).map((cur) => {
      const t = g.totals[cur], pos = Object.keys(t).filter((p) => t[p] > 0)[0];
      if (!pos) return (cur === 'AUD' ? '' : cur + ': ') + 'all square';
      const neg = Object.keys(t).filter((p) => p !== pos)[0], amt = t[pos];
      const money = cur === 'AUD' ? L.fmt(amt) : cur === 'JPY' ? '¥' + Math.round(amt / 100).toLocaleString('en-AU') : cur + ' ' + (amt / 100).toFixed(2);
      return nm(map[neg]) + ' owes ' + nm(map[pos]) + ' ' + money;
    });
  }
  function totalsMatch(g) {
    const p0 = g.people[0];
    return Object.keys(g.totals).length > 0 && Object.keys(g.totals).every((cur) => g.rows.filter((r) => r.currency === cur).reduce((s2, r) => s2 + r.nets[p0], 0) === g.totals[cur][p0]);
  }
  function splitwiseDialog(d) {
    const pv = swPreview(d), C = cfg();
    const total = d.groups.reduce((n, g) => n + g.rows.length, 0), already = total - pv.fresh.length;
    let h = '<h2 id="dlgT">Bring in your Splitwise history</h2><p>' + pv.fresh.length + ' expenses' + (already ? ' (' + already + ' already here)' : '') + '. Your Splitwise balance carries over, so you can stop adding to Splitwise from here.</p>';
    d.groups.forEach((g, gi) => {
      const map = d.maps[gi], p0 = g.people[0], p1 = g.people[1];
      h += '<div class="sw-group"><p class="sw-t">' + esc(dateY(g.from)) + ' to ' + esc(dateY(g.to)) + ' · ' + g.rows.length + ' expenses</p>' +
        groupLines(g, map).map((l) => '<p class="sw-s">' + esc(l) + '</p>').join('') +
        (totalsMatch(g) ? '<p class="sw-ok">' + icon('check') + 'Adds up to the Splitwise total</p>' : '') +
        '<p class="sw-map">' + esc(p0) + ' is <strong>' + esc(nm(map[p0])) + '</strong>, ' + esc(p1) + ' is <strong>' + esc(nm(map[p1])) + '</strong> <button class="link sm" data-act="swswap" data-arg="' + gi + '">Swap</button></p></div>';
    });
    d.foreign.forEach((c) => {
      const word = c === 'JPY' ? 'yen' : c;
      h += '<label class="field"><span>' + esc(c === 'JPY' ? 'Yen' : c) + ' per A$1</span><input class="input" id="swrate' + esc(c) + '" inputmode="decimal" autocomplete="off" data-bind="dialog.rates.' + esc(c) + '" data-input="swrefresh" value="' + esc(d.rates[c]) + '" placeholder="e.g. 111.30">' +
        '<p class="hint">' + (d.rateNote ? esc(d.rateNote) + '. ' : '') + 'Each ' + esc(word) + ' spend is converted to dollars at this rate.</p></label>';
    });
    const newCats = pv.built.cats.filter((c) => C.categories.indexOf(c) < 0);
    if (newCats.length) h += '<label class="check-row"><input type="checkbox" data-bind="dialog.addCats"' + (d.addCats ? ' checked' : '') + '><span>Add your Splitwise categories: ' + esc(listNames(newCats.slice(0, 3).concat(newCats.length > 3 ? [(newCats.length - 3) + ' more'] : []))) + '</span></label>';
    const last = d.groups.map((g) => g.to).sort().slice(-1)[0];
    h += '<label class="check-row"><input type="checkbox" data-bind="dialog.cutover"' + (d.cutover ? ' checked' : '') + '><span>Leave card spends up to ' + esc(L.fmtDay(last)) + ' out of future Westpac imports. This history already has them.</span></label>';
    h += '<div class="sw-result" id="swResult" aria-live="polite">' + swResultHtml(pv) + '</div>';
    if (d.error) h += '<p class="err-text" role="alert">' + esc(d.error) + '</p>';
    return h + '<div class="dialog-actions"><button class="btn btn-secondary" data-act="dlgclose">Not now</button><button class="btn btn-primary" data-act="swimport"' + (d.busy || !pv.fresh.length ? ' disabled' : '') + '>' + (d.busy ? 'Bringing it in' : 'Bring it in') + '</button></div>';
  }
  function doSplitwise() {
    const d = S.dialog;
    if (!d || d.busy) return;
    const pv = swPreview(d);
    if (pv.built.missing.length) { d.error = 'Add the exchange rate first.'; render(); return; }
    if (!pv.fresh.length) { closeDialog(); return; }
    d.busy = true; d.error = null; render();
    const now = Date.now(), byYm = {};
    pv.fresh.forEach((e, i) => { const ym = e.date.slice(0, 7); (byYm[ym] = byYm[ym] || {})[e.id] = Object.assign({}, e, { createdAt: now + i, updatedAt: now }); });
    const C = cfg(), patch = {};
    if (d.addCats) { const add = pv.built.cats.filter((c) => C.categories.indexOf(c) < 0); if (add.length) patch.categories = C.categories.concat(add).slice(0, 30); }
    if (d.cutover) { patch.cardFrom = L.addDays(d.groups.map((g) => g.to).sort().slice(-1)[0], 1); patch.cardFromWhy = 'splitwise'; }
    let chain = Promise.resolve(true);
    Object.keys(byYm).sort().forEach((ym) => { chain = chain.then((ok) => (ok ? putEntries(ym, byYm[ym]) : false)); });
    chain.then((ok) => {
      if (!ok) { if (S.dialog === d) { d.busy = false; d.error = "Some of it didn't save. Try again: anything already brought in is skipped."; render(); } return; }
      if (Object.keys(patch).length) upsert('hh/settings', patch, defaults());
      if (d.staged) enqueue('hh/import', (ref) => doSet(ref, { status: 'done', doneAt: Date.now(), count: pv.fresh.length }));
      if (S.dialog === d) S.dialog = null;
      S.view = 'home'; render(); window.scrollTo(0, 0);
      toast('Brought in ' + pv.fresh.length + ' Splitwise expenses');
    });
  }

  /* ---------- trimming Splitwise history ---------- */
  /* Once Splitwise history is in, Upload shows what came across and lets you drop anything older than a date.
     Only entries that came from Splitwise are touched. Removed ones are left as empty markers, so choosing
     the same file again doesn't bring them back. */
  function swHistoryCard() {
    const list = S.entries.filter((e) => e.source === 'splitwise');
    if (!list.length) return '';
    const dates = list.map((e) => e.date).sort();
    return '<section class="card"><h2 style="font-size:19px;margin-bottom:6px">Splitwise history</h2>' +
      '<p class="muted" style="margin-bottom:12px">' + list.length + ' brought in from Splitwise, ' + esc(dateY(dates[0])) + ' to ' + esc(dateY(dates[dates.length - 1])) + '.</p>' +
      '<button class="btn btn-secondary btn-block" data-act="swtrim">Remove older ones</button>' +
      '<label class="link sm file-btn" style="margin-top:8px">Bring in another Splitwise file<input type="file" multiple accept=".csv,text/csv,text/plain" data-change="swfiles" aria-label="Choose more Splitwise CSV files"></label></section>';
  }
  function swTrimPreview(d) {
    const cut = /^\d{4}-\d{2}-\d{2}$/.test(d.cut || '') ? d.cut : '';
    const gone = cut ? S.entries.filter((e) => e.source === 'splitwise' && e.date < cut) : [];
    const goneIds = {};
    gone.forEach((e) => { goneIds[e.id] = true; });
    const keep = S.entries.filter((e) => !goneIds[e.id]);
    const used = {}, C = cfg(), cats = [];
    keep.forEach((e) => { used[e.category || 'Other'] = true; });
    gone.forEach((e) => { const c = e.category; if (c && !used[c] && C.categories.indexOf(c) >= 0 && cats.indexOf(c) < 0) cats.push(c); });
    return { cut, gone, cats, after: L.netBalances(keep) };
  }
  function swTrimResultHtml(pv) {
    if (!pv.cut) return 'Pick a date.';
    const n = pv.gone.length;
    if (!n) return 'Nothing from Splitwise is older than ' + esc(dateY(pv.cut)) + '.';
    return n + (n === 1 ? ' expense' : ' expenses') + ' from before ' + esc(dateY(pv.cut)) + ' will go. After this, Home will show: <strong>' + esc(viewerLine(pv.after.a)) + '</strong>';
  }
  function swTrimCatsHtml(d, pv) {
    if (!pv.cats.length) return '';
    return '<label class="check-row"><input type="checkbox" data-bind="dialog.dropCats"' + (d.dropCats ? ' checked' : '') + '><span>Also remove ' + esc(listNames(pv.cats)) +
      ' from your categories. Nothing else uses ' + (pv.cats.length === 1 ? 'it' : 'them') + '.</span></label>';
  }
  const swTrimGoLabel = (d, pv) => (d.busy ? 'Removing' : pv.gone.length ? 'Remove ' + pv.gone.length : 'Remove');
  function swTrimDialog(d) {
    const pv = swTrimPreview(d);
    let h = '<h2 id="dlgT">Remove older Splitwise expenses</h2><p>Keep what came from Splitwise from this date on. Anything added in the app stays.</p>' +
      '<label class="field"><span>Keep from</span><input class="input" id="swcut" type="date" data-bind="dialog.cut" data-input="swtrimrefresh" data-change="swtrimrefresh" value="' + esc(d.cut) + '"></label>' +
      '<div class="sw-result" id="swTrimResult" aria-live="polite">' + swTrimResultHtml(pv) + '</div>' +
      '<div id="swTrimCats">' + swTrimCatsHtml(d, pv) + '</div>';
    if (d.error) h += '<p class="err-text" role="alert">' + esc(d.error) + '</p>';
    return h + '<div class="dialog-actions"><button class="btn btn-secondary" data-act="dlgclose">Keep them</button><button class="btn btn-danger" id="swTrimGo" data-act="swtrimgo"' +
      (pv.gone.length && !d.busy ? '' : ' disabled') + '>' + swTrimGoLabel(d, pv) + '</button></div>';
  }
  /* Updates the dialog in place while the date is being picked, so the picker isn't closed by a redraw. */
  function swTrimRefresh() {
    const d = S.dialog;
    if (!d || d.type !== 'swtrim') return;
    const pv = swTrimPreview(d);
    const r = document.getElementById('swTrimResult'); if (r) r.innerHTML = swTrimResultHtml(pv);
    const c = document.getElementById('swTrimCats'); if (c) c.innerHTML = swTrimCatsHtml(d, pv);
    const b = document.getElementById('swTrimGo'); if (b) { b.textContent = swTrimGoLabel(d, pv); b.disabled = !pv.gone.length || !!d.busy; }
  }
  function doSwTrim() {
    const d = S.dialog;
    if (!d || d.type !== 'swtrim' || d.busy) return;
    const pv = swTrimPreview(d), n = pv.gone.length;
    if (!n) { closeDialog(); return; }
    d.busy = true; d.error = null; render();
    const byYm = {};
    pv.gone.forEach((e) => { const r = S.byId[e.id], ym = (r && r.ym) || e.date.slice(0, 7); (byYm[ym] = byYm[ym] || {})[e.id] = null; });
    let chain = Promise.resolve(true);
    Object.keys(byYm).sort().forEach((ym) => { chain = chain.then((ok) => (ok ? putEntries(ym, byYm[ym]) : false)); });
    chain.then((ok) => {
      if (!ok) { if (S.dialog === d) { d.busy = false; d.error = "Some of it didn't save. Try again: anything already removed stays removed."; render(); } return; }
      if (d.dropCats && pv.cats.length) {
        const C = cfg(), keepCat = (c) => pv.cats.indexOf(c) < 0;
        upsert('hh/settings', { categories: C.categories.filter(keepCat), budgetSkip: C.budgetSkip.filter(keepCat) }, defaults());
      }
      if (S.dialog === d) S.dialog = null;
      render();
      toast('Removed ' + n + ' Splitwise ' + (n === 1 ? 'expense' : 'expenses'));
    });
  }

  /* ---------- events ---------- */
  /* A shop photo that won't load steps aside, leaving its space. */
  document.addEventListener('error', (ev) => { const el = ev.target; if (el && el.classList && el.classList.contains('sp-img')) el.classList.add('gone'); }, true);
  document.addEventListener('scroll', (ev) => { const el = ev.target; if (el && el.classList && el.classList.contains('out-days')) S.outDaysX = el.scrollLeft; }, true);
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el || !root.contains(el) || el.disabled) return;
    const fn = ACT[el.getAttribute('data-act')];
    if (!fn) return;
    ev.preventDefault();
    fn(el.getAttribute('data-arg'), el);
  });
  const bind = (el) => {
    const b = el.getAttribute && el.getAttribute('data-bind');
    if (b) setPath(S, b, el.type === 'checkbox' ? el.checked : el.value);
  };
  document.addEventListener('input', (ev) => {
    const el = ev.target;
    if (!root.contains(el)) return;
    bind(el);
    if (S.view === 'custom' && el.getAttribute('data-bind')) S.draftSaved = false;
    const fn = INPUT[el.getAttribute('data-input')];
    if (fn) fn(el);
  });
  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (!root.contains(el)) return;
    bind(el);
    const fn = CHANGE[el.getAttribute('data-change')];
    if (fn) fn(el);
  });
  const colPick = (ev) => {
    const b = ev.target && ev.target.closest ? ev.target.closest('.col[data-act]') : null;
    if (!b || !root.contains(b)) return;
    const fn = ACT[b.getAttribute('data-act')];
    if (fn) fn(b.getAttribute('data-arg'));
  };
  document.addEventListener('focusin', colPick);
  document.addEventListener('pointerover', (ev) => { if (ev.pointerType === 'mouse') colPick(ev); });
  const paceTrack = (ev) => { if (!S.pace) return; if (paceAt(ev)) S.paceOn = true; else if (S.paceOn) paceReset(); };
  document.addEventListener('pointermove', paceTrack);
  document.addEventListener('pointerdown', paceTrack);
  /* ---------- the phone's keyboard ----------
     On iPhone the keyboard is see-through and slides over the bottom of the app instead of making room, so the tab bar
     and save bar end up behind it, cut off. While it's up they're hidden, and an open sheet sits on top of it. */
  (function keyboardWatch() {
    const vv = window.visualViewport;
    if (!vv) return;
    const docEl = document.documentElement;
    const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !/^(checkbox|radio|file|button|submit|range|color)$/.test(a.type || ''); };
    let last = '';
    const update = () => {
      const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const open = typing() && kb > 120 && (vv.scale || 1) < 1.05;
      const key = open + '|' + kb + '|' + Math.round(vv.height);
      if (key === last) return;
      last = key;
      docEl.classList.toggle('kb-open', open);
      docEl.style.setProperty('--kb', (open ? kb : 0) + 'px');
      docEl.style.setProperty('--vvh', Math.round(vv.height) + 'px');
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    document.addEventListener('focusin', () => setTimeout(update, 60));
    document.addEventListener('focusout', () => setTimeout(update, 60));
    update();
  })();
  document.addEventListener('keydown', (ev) => {
    const t = ev.target, typing = t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
    if (ev.key === 'Escape' && S.dialog) { ev.preventDefault(); closeDialog(); return; }
    if (S.dialog && S.dialog.type === 'yearstory' && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      ev.preventDefault(); storyGo(ev.key === 'ArrowRight' ? 1 : -1, false); return;
    }
    if (ev.key === 'Enter' && typing && t.getAttribute('data-enter')) {
      ev.preventDefault(); bind(t);
      const fn = ACT[t.getAttribute('data-enter')]; if (fn) fn(null, t);
      return;
    }
    if (S.view === 'add' && S.add && !S.dialog && !typing && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      const k = ev.key;
      if (/^\d$/.test(k) || k === '.' || k === '+') { ev.preventDefault(); pressKey(k); }
      else if (k === 'Backspace') { ev.preventDefault(); pressKey('back'); }
      else if (k === 'Enter' && !(t && t.tagName === 'BUTTON')) { ev.preventDefault(); saveAdd(); }
    }
  });
  document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
  const pointerUp = () => setTimeout(() => { pointerDown = false; }, 0);
  document.addEventListener('pointerup', pointerUp, true);
  document.addEventListener('pointercancel', pointerUp, true);
  document.addEventListener('focusout', () => { setTimeout(flushPending, 0); });
  if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
    navigator.serviceWorker.addEventListener('message', (ev) => {
      const m = ev.data || {};
      if (m.hh !== 'open' || !S.settings || !S.me) return;
      const cal = /^#cal=(\d{4}-\d{2}-\d{2})$/.exec(m.hash || '');
      if (m.hash === '#deals') ACT.godeals(); else if (m.hash === '#tcn') go('tcn'); else if (cal) ACT.salecal(cal[1]); else go('home');
    });
  }

  boot();
})();
