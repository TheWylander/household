/* Two of Us: the clock. GitHub runs scheduled jobs late (5 to 9 hours this week), so this Cloudflare Worker starts them
   on time instead, by asking GitHub to run each one now. GitHub's own schedules stay on as a back-up: the jobs don't
   repeat themselves (phone pop-ups note what they've sent), so a late second run changes nothing.
   Needs one secret, GH_TOKEN: a fine-grained GitHub token for this repository only, with Actions: read and write.
   Cron Triggers (UTC, set in the Worker's Settings, Triggers): the five below. */
const REPO = 'TheWylander/household';
const JOBS = {
  '23 19 * * *': [['events.yml']],                    // about 6am in Sydney (5am in winter): what's on
  '7 20 * * *': [['deals.yml']],                      // about 7am: the week's specials (the pop-ups follow when it's done)
  '37 20 * * *': [['notify.yml', { mode: 'all' }]],   // about 7:40am: the morning pop-ups
  '7 8 * * *': [['notify.yml', { mode: 'all' }]],     // about 7pm: the evening pop-ups (and on Wednesday, specials posted late)
  '11 13 * * *': [['season.yml']]                     // just after midnight: Christmas icons on or off
};
function jobsFor(cron, when) {
  const list = (JOBS[cron] || []).slice();
  // Wednesday evening in Sydney is Wednesday 08:07 UTC: check for a late half-price list too.
  if (cron === '7 8 * * *' && when.getUTCDay() === 3) list.unshift(['deals.yml']);
  return list;
}
async function run(cron, when, token, fetcher) {
  const out = [];
  for (const [file, inputs] of jobsFor(cron, when)) {
    const r = await fetcher('https://api.github.com/repos/' + REPO + '/actions/workflows/' + file + '/dispatches', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'two-of-us-clock' },
      body: JSON.stringify(inputs ? { ref: 'main', inputs } : { ref: 'main' })
    });
    out.push(file + ' ' + r.status);
    if (r.status !== 204) console.log('GitHub said ' + r.status + ' for ' + file + ': ' + (await r.text()).slice(0, 200));
  }
  return out;
}
export default {
  async scheduled(event, env, ctx) {
    if (!env.GH_TOKEN) { console.log('Add the GH_TOKEN secret first.'); return; }
    ctx.waitUntil(run(event.cron, new Date(event.scheduledTime), env.GH_TOKEN, fetch).then((r) => console.log(r.join(', '))));
  },
  // Nothing to see on the web: this Worker only runs on its schedule.
  async fetch() { return new Response('Not found', { status: 404 }); },
  // For the tests.
  jobsFor, run
};
