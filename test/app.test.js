// The whole app against a real (in-memory) MongoDB: signing up, people, chores, checking off, points, rewards, the
// grown-up PIN, and keeping houses apart.
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, Browser } = require('./harness');

let ctx;
test.before(async () => { ctx = await start(); });
test.after(async () => { await ctx.stop(); });
// Every test starts from an empty database, so a name or a count in one cannot leak into the next.
test.beforeEach(async () => {
    for (const m of Object.values(ctx.mongoose.models)) await m.deleteMany({});
});

const models = () => ({
    Household: require('../models/household'), Person: require('../models/person'), Chore: require('../models/chore'),
    Completion: require('../models/completion'), Reward: require('../models/reward'), Claim: require('../models/claim')
});

async function newHouse(username, extra = {}) {
    const b = new Browser(ctx.base);
    const r = await b.post('/signup', { name: `House ${username}`, username, password: 'correct-horse-1', timezone: 'UTC', ...extra });
    assert.equal(r.status, 302, r.text.slice(0, 300));
    return b;
}

async function addPerson(b, name, color) {
    const r = await b.post('/people', { name, color });
    assert.equal(r.status, 302);
    const { Person } = models();
    return Person.findOne({ name }).sort({ _id: -1 }).lean();
}

// ---------- signing up and in ----------

test('signed-out visitors are sent to sign in', async () => {
    const b = new Browser(ctx.base);
    for (const p of ['/', '/chores', '/points', '/people', '/settings']) {
        const r = await b.get(p);
        assert.equal(r.status, 302, p);
        assert.equal(r.location, '/signin', p);
    }
    assert.equal((await b.get('/signin')).status, 200);
    assert.equal((await b.get('/healthz')).status, 200);
});

test('make a house, land on Today, sign out, sign back in', async () => {
    const b = await newHouse('garcias');
    const today = await b.get('/');
    assert.equal(today.status, 200);
    assert.match(today.text, /Add your people/);

    const out = await b.post('/signout');
    assert.equal(out.status, 302);
    assert.equal((await b.get('/')).status, 302);

    const bad = await b.post('/signin', { username: 'garcias', password: 'wrong-password' });
    assert.equal(bad.status, 401);
    assert.match(bad.text, /do not match/);
    const missing = await b.post('/signin', { username: 'nobody', password: 'wrong-password' });
    assert.equal(missing.status, 401);

    const ok = await b.post('/signin', { username: 'GARCIAS', password: 'correct-horse-1' });
    assert.equal(ok.status, 302);
    assert.equal((await b.get('/')).status, 200);
});

test('sign-up checks its fields', async () => {
    const b = new Browser(ctx.base);
    const base = { name: 'X', username: 'validname', password: 'long-enough-1' };
    assert.equal((await b.post('/signup', { ...base, name: '' })).status, 400);
    assert.equal((await b.post('/signup', { ...base, username: 'a b' })).status, 400);
    assert.equal((await b.post('/signup', { ...base, username: 'ab' })).status, 400);
    assert.equal((await b.post('/signup', { ...base, password: 'short' })).status, 400);
    assert.equal((await b.post('/signup', base)).status, 302);
    const again = await new Browser(ctx.base).post('/signup', base);
    assert.equal(again.status, 400);
    assert.match(again.text, /taken/);
});

test('forms without a CSRF token are refused', async () => {
    const b = await newHouse('csrfhouse');
    const r = await b.post('/people', { name: 'Mia' }, { csrf: false });
    assert.equal(r.status, 403);
    assert.equal(await models().Person.countDocuments({ name: 'Mia' }), 0);
});

test('the password is stored hashed', async () => {
    await newHouse('hashcheck');
    const h = await models().Household.findOne({ username: 'hashcheck' }).lean();
    assert.ok(h.passwordHash.startsWith('$2'));
    assert.ok(!h.passwordHash.includes('correct-horse'));
});

// ---------- people and chores ----------

test('add people, then chores, and Today shows them', async () => {
    const b = await newHouse('board');
    const mia = await addPerson(b, 'Mia', 'pink');
    await addPerson(b, 'Sam', 'blue');
    assert.equal(mia.color, 'pink');

    const added = await b.post('/chores', { name: 'Feed the cat', people: String(mia._id), repeat: 'days', days: ['0', '1', '2', '3', '4', '5', '6'], points: '2' });
    assert.equal(added.status, 302);
    assert.equal(added.location, '/chores');

    const today = (await b.get('/')).text;
    assert.match(today, /Feed the cat/);
    assert.match(today, /Mia/);
    assert.match(today, /Nothing today/, 'Sam has nothing');
    const list = (await b.get('/chores')).text;
    assert.match(list, /Every day/);
});

test('a chore needs a name, and a day or a date', async () => {
    const b = await newHouse('validate');
    const noName = await b.post('/chores', { name: '  ', repeat: 'days', days: ['1'] });
    assert.equal(noName.status, 400);
    assert.match(noName.text, /called/);
    const noDays = await b.post('/chores', { name: 'Dishes', repeat: 'days' });
    assert.equal(noDays.status, 400);
    assert.match(noDays.text, /at least one day/);
    const badDate = await b.post('/chores', { name: 'Dishes', repeat: 'once', date: '2026-02-30' });
    assert.equal(badDate.status, 400);
    assert.equal(await models().Chore.countDocuments({ name: 'Dishes' }), 0);
    // The values come back in the form so nothing is retyped.
    assert.match(noDays.text, /value="Dishes"/);
});

test('people picked from another house are ignored', async () => {
    const a = await newHouse('houseA');
    const other = await newHouse('houseB');
    const stranger = await addPerson(other, 'Stranger', 'teal');
    await a.post('/chores', { name: 'Sneaky', people: String(stranger._id), repeat: 'days', days: ['1', '2'] });
    const chore = await models().Chore.findOne({ name: 'Sneaky' }).lean();
    assert.deepEqual(chore.people, []);
});

test('edit and delete a chore', async () => {
    const b = await newHouse('editor');
    const mia = await addPerson(b, 'Mia', 'pink');
    await b.post('/chores', { name: 'Old name', people: String(mia._id), repeat: 'days', days: ['3'] });
    const chore = await models().Chore.findOne({ name: 'Old name' });
    assert.equal((await b.get(`/chores/${chore._id}`)).status, 200);

    const saved = await b.post(`/chores/${chore._id}`, { name: 'New name', people: String(mia._id), repeat: 'once', date: '2030-01-01', points: '4' });
    assert.equal(saved.status, 302);
    const after = await models().Chore.findById(chore._id).lean();
    assert.equal(after.name, 'New name');
    assert.equal(after.repeat, 'once');
    assert.equal(after.date, '2030-01-01');
    assert.deepEqual(after.days, []);
    assert.equal(after.points, 4);

    assert.equal((await b.post(`/chores/${chore._id}/delete`)).status, 302);
    assert.equal(await models().Chore.countDocuments({ _id: chore._id }), 0);
});

test('one house cannot see or change another house\'s things', async () => {
    const a = await newHouse('privateA');
    const b = await newHouse('privateB');
    const person = await addPerson(a, 'Alone', 'teal');
    await a.post('/chores', { name: 'Secret chore', people: String(person._id), repeat: 'days', days: ['0', '1', '2', '3', '4', '5', '6'] });
    const chore = await models().Chore.findOne({ name: 'Secret chore' }).lean();
    await a.post('/rewards', { name: 'Secret reward', cost: '3' });
    const reward = await models().Reward.findOne({ name: 'Secret reward' }).lean();

    assert.equal((await b.get(`/chores/${chore._id}`)).status, 404);
    assert.equal((await b.post(`/chores/${chore._id}`, { name: 'Hijack', repeat: 'days', days: ['1'] })).status, 404);
    assert.equal((await b.post(`/chores/${chore._id}/delete`)).status, 404);
    assert.equal((await b.post(`/people/${person._id}`, { name: 'Hijack' })).status, 404);
    assert.equal((await b.post(`/people/${person._id}/delete`)).status, 404);
    assert.equal((await b.post(`/rewards/${reward._id}/delete`)).status, 404);
    assert.equal((await b.post('/done', { chore: String(chore._id), person: String(person._id) })).status, 404);
    assert.equal((await b.post('/claim', { reward: String(reward._id), person: String(person._id) })).status, 404);
    assert.doesNotMatch((await b.get('/chores')).text, /Secret chore/);
    assert.doesNotMatch((await b.get('/points')).text, /Secret reward/);
    assert.equal((await models().Chore.findById(chore._id).lean()).name, 'Secret chore');
});

test('nonsense ids are a 404, not a crash', async () => {
    const b = await newHouse('badids');
    assert.equal((await b.get('/chores/not-an-id')).status, 404);
    assert.equal((await b.post('/people/xyz/delete')).status, 404);
    assert.equal((await b.post('/done', { chore: 'x', person: 'y' })).status, 404);
});

// ---------- checking chores off ----------

test('check a chore off, see points, undo it, and a double tap counts once', async () => {
    const b = await newHouse('ticker');
    const mia = await addPerson(b, 'Mia', 'pink');
    await b.post('/chores', { name: 'Bed', people: String(mia._id), repeat: 'days', days: ['0', '1', '2', '3', '4', '5', '6'], points: '3' });
    const chore = await models().Chore.findOne({ name: 'Bed' }).lean();
    const { Completion } = models();

    const fields = { chore: String(chore._id), person: String(mia._id) };
    assert.equal((await b.post('/done', fields)).status, 303);
    assert.equal((await b.post('/done', fields)).status, 303); // double tap
    assert.equal(await Completion.countDocuments({ chore: chore._id }), 1);
    const row = await Completion.findOne({ chore: chore._id }).lean();
    assert.equal(row.points, 3);
    assert.equal(row.choreName, 'Bed');

    const today = (await b.get('/')).text;
    assert.match(today, /All done!/);
    assert.match(today, /title="Points to spend"[^]*?3/);

    assert.equal((await b.post('/done', { ...fields, undo: '1' })).status, 303);
    assert.equal(await Completion.countDocuments({ chore: chore._id }), 0);
    assert.doesNotMatch((await b.get('/')).text, /All done!/);
});

test('weekly and monthly chores, and points beyond the standard ones', async () => {
    const b = await newHouse('weekly');
    const mia = await addPerson(b, 'Mia', 'pink');
    await b.post('/chores', { name: 'Mow', people: String(mia._id), freq: 'weekly', days: ['0', '1', '2', '3', '4', '5', '6'], points: '1', pointsOther: '25', scope: 'person' });
    const chore = await models().Chore.findOne({ name: 'Mow' }).lean();
    assert.equal(chore.limit, 'week');
    assert.equal(chore.points, 25);
    assert.match((await b.get('/chores')).text, /Once a week/);
    const { Completion } = models();
    const fields = { chore: String(chore._id), person: String(mia._id) };
    // It counts once even tapped again, earns the custom number, and undo takes it back.
    await b.post('/done', fields);
    await b.post('/done', fields);
    const rows = await Completion.find({ chore: chore._id }).lean();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].points, 25);
    await b.post('/done', { ...fields, undo: '1' });
    assert.equal(await Completion.countDocuments({ chore: chore._id }), 0);

    // Monthly on chosen days of the month (and the last day).
    await b.post('/chores', { name: 'Bills', freq: 'monthly', monthDays: ['1', '15', '-1'], points: '5', scope: 'house' });
    const bills = await models().Chore.findOne({ name: 'Bills' }).lean();
    assert.deepEqual(bills.monthDays, [-1, 1, 15]);
    assert.equal(bills.limit, 'month');
    assert.match((await b.get('/chores')).text, /Once a month \(1st, 15th, last day\), once for the house/);
    const edit = (await b.get(`/chores/${bills._id}`)).text;
    assert.match(edit, /name="monthDays" value="15" checked/);
});

test('a chore that is not on today\'s list cannot be checked off', async () => {
    const b = await newHouse('offlist');
    const mia = await addPerson(b, 'Mia', 'pink');
    const sam = await addPerson(b, 'Sam', 'blue');
    await b.post('/chores', { name: 'Mia only', people: String(mia._id), repeat: 'days', days: ['0', '1', '2', '3', '4', '5', '6'] });
    await b.post('/chores', { name: 'Future', people: String(mia._id), repeat: 'once', date: '2099-01-01' });
    const miaOnly = await models().Chore.findOne({ name: 'Mia only' }).lean();
    const future = await models().Chore.findOne({ name: 'Future' }).lean();
    assert.equal((await b.post('/done', { chore: String(miaOnly._id), person: String(sam._id) })).status, 404, 'wrong person');
    assert.equal((await b.post('/done', { chore: String(future._id), person: String(mia._id) })).status, 404, 'not due yet');
    assert.equal(await models().Completion.countDocuments({ chore: { $in: [miaOnly._id, future._id] } }), 0, 'nothing was recorded');
});

test('"anyone" chores go to whoever did them, once per day', async () => {
    const b = await newHouse('anyone');
    const mia = await addPerson(b, 'Mia', 'pink');
    const sam = await addPerson(b, 'Sam', 'blue');
    await b.post('/chores', { name: 'Tidy up', repeat: 'days', days: ['0', '1', '2', '3', '4', '5', '6'], points: '2' });
    const chore = await models().Chore.findOne({ name: 'Tidy up' }).lean();
    assert.match((await b.get('/')).text, /Who did it\?|aria-label="Who did it\?"/);

    assert.equal((await b.post('/done', { chore: String(chore._id), person: String(mia._id) })).status, 303);
    assert.equal((await b.post('/done', { chore: String(chore._id), person: String(sam._id) })).status, 303); // too late
    const rows = await models().Completion.find({ chore: chore._id }).lean();
    assert.equal(rows.length, 1);
    assert.equal(String(rows[0].person), String(mia._id));
    assert.equal(rows[0].slot, 'any');

    // Undo by whoever it is shown against.
    await b.post('/done', { chore: String(chore._id), person: String(mia._id), undo: '1' });
    assert.equal(await models().Completion.countDocuments({ chore: chore._id }), 0);
});

test('"each of them" gives both people the chore, and one tick does not tick the other', async () => {
    const b = await newHouse('each');
    const mia = await addPerson(b, 'Mia', 'pink');
    const sam = await addPerson(b, 'Sam', 'blue');
    await b.post('/chores', { name: 'Teeth', people: [String(mia._id), String(sam._id)], mode: 'each', repeat: 'days', days: ['0', '1', '2', '3', '4', '5', '6'] });
    const chore = await models().Chore.findOne({ name: 'Teeth' }).lean();
    await b.post('/done', { chore: String(chore._id), person: String(mia._id) });
    const rows = await models().Completion.find({ chore: chore._id }).lean();
    assert.equal(rows.length, 1);
    assert.equal(String(rows[0].person), String(mia._id));
});

test('a one-off chore disappears after it is done and is not counted twice', async () => {
    const b = await newHouse('oneoff');
    const mia = await addPerson(b, 'Mia', 'pink');
    await b.post('/chores', { name: 'Plants', people: String(mia._id), repeat: 'once', date: '2000-01-01' });
    const chore = await models().Chore.findOne({ name: 'Plants' }).lean();
    assert.match((await b.get('/')).text, /Plants/, 'overdue one-offs still show');
    await b.post('/done', { chore: String(chore._id), person: String(mia._id) });
    assert.match((await b.get('/')).text, /Plants/, 'and show as done on the day');
    // Pretend it was finished some earlier day: it must not come back.
    await models().Completion.updateOne({ chore: chore._id }, { date: '2020-01-01' });
    assert.doesNotMatch((await b.get('/')).text, /Plants/);
});

test('deleting a chore keeps the points it earned; deleting a person removes theirs', async () => {
    const b = await newHouse('deleter');
    const mia = await addPerson(b, 'Mia', 'pink');
    await b.post('/chores', { name: 'Bed', people: String(mia._id), repeat: 'days', days: ['0', '1', '2', '3', '4', '5', '6'], points: '2' });
    const chore = await models().Chore.findOne({ name: 'Bed' }).lean();
    await b.post('/done', { chore: String(chore._id), person: String(mia._id) });

    await b.post(`/chores/${chore._id}/delete`);
    assert.match((await b.get('/points')).text, /big-count[^]*?2/);
    assert.equal(await models().Completion.countDocuments({ person: mia._id }), 1);

    await b.post(`/people/${mia._id}/delete`);
    assert.equal(await models().Completion.countDocuments({ person: mia._id }), 0);
    assert.equal(await models().Person.countDocuments({ _id: mia._id }), 0);
});

test('removing a person takes them off shared chores', async () => {
    const b = await newHouse('unassign');
    const mia = await addPerson(b, 'Mia', 'pink');
    const sam = await addPerson(b, 'Sam', 'blue');
    await b.post('/chores', { name: 'Teeth', people: [String(mia._id), String(sam._id)], repeat: 'days', days: ['1'] });
    await b.post(`/people/${mia._id}/delete`);
    const chore = await models().Chore.findOne({ name: 'Teeth' }).lean();
    assert.deepEqual(chore.people.map(String), [String(sam._id)]);
});

// ---------- points and rewards ----------

test('earn points, spend them on a reward, and be told when there are not enough', async () => {
    const b = await newHouse('shop');
    const mia = await addPerson(b, 'Mia', 'pink');
    await b.post('/chores', { name: 'Big job', people: String(mia._id), repeat: 'days', days: ['0', '1', '2', '3', '4', '5', '6'], points: '5' });
    await b.post('/rewards', { name: 'Movie', cost: '5' });
    await b.post('/rewards', { name: 'Trip', cost: '50' });
    const [movie, trip] = [await models().Reward.findOne({ name: 'Movie' }).lean(), await models().Reward.findOne({ name: 'Trip' }).lean()];
    const chore = await models().Chore.findOne({ name: 'Big job' }).lean();

    const claims = () => models().Claim.countDocuments({ person: mia._id });

    const broke = await b.post('/claim', { reward: String(movie._id), person: String(mia._id) });
    assert.equal(broke.status, 302);
    assert.equal(await claims(), 0);
    assert.match((await b.get('/points')).text, /needs 5 more points/);

    await b.post('/done', { chore: String(chore._id), person: String(mia._id) });
    await b.post('/claim', { reward: String(movie._id), person: String(mia._id) });
    assert.equal(await claims(), 1);
    const claim = await models().Claim.findOne({ person: mia._id }).lean();
    assert.equal(claim.cost, 5);
    assert.equal(claim.rewardName, 'Movie');

    // Balance is now zero, so the 50-point reward is out of reach and nothing more is spent.
    await b.post('/claim', { reward: String(trip._id), person: String(mia._id) });
    assert.equal(await claims(), 1);

    // Give the points back.
    await b.post(`/claims/${claim._id}/undo`);
    assert.equal(await claims(), 0);
});

test('reward forms check their input', async () => {
    const b = await newHouse('rewards');
    await b.post('/rewards', { name: '', cost: '5' });
    await b.post('/rewards', { name: 'Free', cost: '0' });
    await b.post('/rewards', { name: 'Odd', cost: 'lots' });
    assert.equal(await models().Reward.countDocuments({}), 0);
});

test('this-week points start on Monday', async () => {
    const house = require('../services/house');
    const b = await newHouse('weekly');
    const mia = await addPerson(b, 'Mia', 'pink');
    const h = await models().Household.findOne({ username: 'weekly' }).lean();
    const dates = require('../services/dates');
    const key = house.today(h);
    const lastWeek = dates.addDays(dates.weekStart(key), -1);
    const { Completion } = models();
    const c = new (require('mongoose').Types.ObjectId)();
    await Completion.create({ household: h._id, chore: c, choreName: 'a', person: mia._id, slot: String(mia._id), date: key, points: 2 });
    await Completion.create({ household: h._id, chore: c, choreName: 'a', person: mia._id, slot: String(mia._id), date: lastWeek, points: 5 });
    const totals = await house.balances(h, key, [house.plainPerson(mia)]);
    assert.deepEqual(totals.get(String(mia._id)), { earned: 7, spent: 0, balance: 7, week: 2 });
});

// ---------- grown-up PIN ----------

test('without a PIN, anyone in the house can change things', async () => {
    const b = await newHouse('nopin');
    assert.equal((await b.get('/chores/new')).status, 200);
    assert.equal((await b.get('/settings')).status, 200);
});

test('with a PIN, changes need it; checking chores off and looking do not', async () => {
    const b = await newHouse('pinned');
    const mia = await addPerson(b, 'Mia', 'pink');
    await b.post('/chores', { name: 'Bed', people: String(mia._id), repeat: 'days', days: ['0', '1', '2', '3', '4', '5', '6'] });
    const chore = await models().Chore.findOne({ name: 'Bed' }).lean();

    assert.equal((await b.post('/settings/pin', { pin: '12ab' })).status, 302);
    assert.equal((await models().Household.findOne({ username: 'pinned' }).lean()).pinHash, '', 'not digits, so not set');
    await b.post('/settings/pin', { pin: '2468' });
    const h = await models().Household.findOne({ username: 'pinned' }).lean();
    assert.ok(h.pinHash.startsWith('$2'));
    assert.ok(!h.pinHash.includes('2468'));

    // The person who set it is unlocked for now; lock up like a kid's turn would find it.
    await b.post('/lock', { next: '/' });

    const blockedPost = await b.post('/chores', { name: 'Sneaky', repeat: 'days', days: ['1'] }, { referer: '/chores' });
    assert.equal(blockedPost.status, 302);
    assert.match(blockedPost.location, /^\/unlock\?next=%2Fchores/);
    assert.equal(await models().Chore.countDocuments({ name: 'Sneaky' }), 0);

    for (const p of ['/chores/new', `/chores/${chore._id}`, '/settings']) {
        const r = await b.get(p);
        assert.equal(r.status, 302, p);
        assert.match(r.location, /^\/unlock\?next=/, p);
    }
    assert.equal((await b.post('/people', { name: 'Intruder' })).status, 302);
    assert.equal(await models().Person.countDocuments({ name: 'Intruder' }), 0);
    assert.equal((await b.post('/rewards', { name: 'Free stuff', cost: '1' })).status, 302);
    assert.equal(await models().Reward.countDocuments({ name: 'Free stuff' }), 0);

    // Looking and ticking are open to everyone.
    assert.equal((await b.get('/')).status, 200);
    assert.equal((await b.get('/chores')).status, 200);
    assert.doesNotMatch((await b.get('/chores')).text, /Add a chore/);
    assert.equal((await b.post('/done', { chore: String(chore._id), person: String(mia._id) })).status, 303);
    assert.equal(await models().Completion.countDocuments({ chore: chore._id }), 1);
});

test('claiming needs no PIN, but handing over and undoing do', async () => {
    const b = await newHouse('pinspend');
    const mia = await addPerson(b, 'Mia', 'pink');
    await b.post('/rewards', { name: 'Treat', cost: '1' });
    await b.post('/chores', { name: 'Bed', people: String(mia._id), repeat: 'days', days: ['0', '1', '2', '3', '4', '5', '6'] });
    const chore = await models().Chore.findOne({ name: 'Bed' }).lean();
    const reward = await models().Reward.findOne({ name: 'Treat' }).lean();
    await b.post('/done', { chore: String(chore._id), person: String(mia._id) });
    await b.post('/settings/pin', { pin: '1357' });
    await b.post('/lock', { next: '/' });

    await b.post('/claim', { reward: String(reward._id), person: String(mia._id) });
    const claim = await models().Claim.findOne({ person: mia._id }).lean();
    assert.equal(claim.status, 'new');
    assert.match((await b.get('/points')).text, /class="badge">1</);

    const locked = await b.post(`/claims/${claim._id}/given`);
    assert.match(locked.location, /^\/unlock/);
    assert.equal((await models().Claim.findById(claim._id).lean()).status, 'new');
    assert.match((await b.post(`/claims/${claim._id}/undo`)).location, /^\/unlock/);

    assert.equal((await b.post('/unlock', { pin: '1357', next: '/points' })).status, 302);
    await b.post(`/claims/${claim._id}/given`);
    assert.equal((await models().Claim.findById(claim._id).lean()).status, 'given');
    assert.doesNotMatch((await b.get('/points')).text, /class="badge"/);
});

test('claiming a reward emails the grown-ups who gave an address', async () => {
    const mailer = require('../services/mailer');
    const sent = [];
    mailer.setTransportFactory(() => ({ sendMail: async (m) => { sent.push(m); }, close() {} }));
    try {
        await mailer.save({ host: 'smtp.example.com', port: '587', from: 'handled@example.com' });
        const b = await newHouse('notify');
        const mia = await addPerson(b, 'Mia', 'pink');
        await b.post('/people', { name: 'Dad', color: 'green', grownUp: '1', email: 'Dad@Example.com' });
        await b.post('/people', { name: 'Kid', color: 'blue', email: 'kid@example.com' });
        await b.post('/rewards', { name: 'Treat', cost: '1' });
        await b.post('/chores', { name: 'Bed', people: String(mia._id), repeat: 'days', days: ['0', '1', '2', '3', '4', '5', '6'] });
        const chore = await models().Chore.findOne({ name: 'Bed' }).lean();
        const reward = await models().Reward.findOne({ name: 'Treat' }).lean();
        await b.post('/done', { chore: String(chore._id), person: String(mia._id) });
        await b.post('/claim', { reward: String(reward._id), person: String(mia._id) });
        await new Promise((r) => setTimeout(r, 100));
        assert.equal(sent.length, 1);
        assert.equal(sent[0].to, 'dad@example.com');
        assert.match(sent[0].subject, /Mia claimed Treat/);
    } finally {
        mailer.setTransportFactory(null);
    }
});

test('unlocking: wrong PIN, right PIN, lock again, and a lockout after too many guesses', async () => {
    const b = await newHouse('unlocker');
    await b.post('/settings/pin', { pin: '9753' });
    await b.post('/lock', { next: '/' });
    assert.equal((await b.get('/chores/new')).status, 302);

    const wrong = await b.post('/unlock', { pin: '0000', next: '/chores/new' });
    assert.equal(wrong.status, 401);
    assert.match(wrong.text, /not the PIN/);
    assert.equal((await b.get('/chores/new')).status, 302);

    const right = await b.post('/unlock', { pin: '9753', next: '/chores/new' });
    assert.equal(right.status, 302);
    assert.equal(right.location, '/chores/new');
    assert.equal((await b.get('/chores/new')).status, 200);

    await b.post('/lock', { next: '/' });
    assert.equal((await b.get('/chores/new')).status, 302);

    // Five wrong guesses lock the house out, even for the right PIN, and even from a second device.
    const other = new Browser(ctx.base);
    await other.post('/signin', { username: 'unlocker', password: 'correct-horse-1' });
    for (let i = 0; i < 4; i++) assert.equal((await b.post('/unlock', { pin: '1111', next: '/' })).status, 401);
    assert.equal((await b.post('/unlock', { pin: '1111', next: '/' })).status, 401);
    const locked = await other.post('/unlock', { pin: '9753', next: '/' });
    assert.equal(locked.status, 429);
    assert.match(locked.text, /Too many tries/);
    assert.equal((await other.get('/chores/new')).status, 302);
});

test('a forgotten PIN can be got around with the house password, never with a wrong one', async () => {
    const b = await newHouse('forgetful');
    await b.post('/settings/pin', { pin: '8642' });
    await b.post('/lock', { next: '/' });

    const wrong = await b.post('/unlock', { password: 'not-the-password', next: '/settings' });
    assert.equal(wrong.status, 401);
    assert.match(wrong.text, /house password/);
    assert.equal((await b.get('/settings')).status, 302);

    const right = await b.post('/unlock', { password: 'correct-horse-1', next: '/settings' });
    assert.equal(right.status, 302);
    assert.equal(right.location, '/settings');
    assert.equal((await b.get('/settings')).status, 200);

    // Setting a new PIN from there works.
    await b.post('/settings/pin', { pin: '1122' });
    await b.post('/lock', { next: '/' });
    assert.equal((await b.post('/unlock', { pin: '1122', next: '/' })).status, 302);
});

test('unlock only redirects to paths on this site', async () => {
    const b = await newHouse('redirects');
    await b.post('/settings/pin', { pin: '4321' });
    await b.post('/lock', { next: '/' });
    for (const next of ['//evil.test', 'https://evil.test/x', '/\\evil.test']) {
        const r = await b.post('/unlock', { pin: '4321', next });
        assert.equal(r.location, '/', next);
        await b.post('/lock', { next: '/' });
    }
    assert.equal((await b.get('/unlock?next=//evil.test')).status, 200);
});

test('removing the PIN opens things back up', async () => {
    const b = await newHouse('unpin');
    await b.post('/settings/pin', { pin: '4321' });
    await b.post('/settings/pin', { pin: '' });
    assert.equal((await models().Household.findOne({ username: 'unpin' }).lean()).pinHash, '');
    await b.post('/lock', { next: '/' });
    assert.equal((await b.get('/chores/new')).status, 200);
});

// ---------- settings ----------

test('change house name, time zone and password', async () => {
    const b = await newHouse('settingsy');
    assert.equal((await b.post('/settings/house', { name: 'The Smiths', timezone: 'Europe/London' })).status, 302);
    let h = await models().Household.findOne({ username: 'settingsy' }).lean();
    assert.equal(h.name, 'The Smiths');
    assert.equal(h.timezone, 'Europe/London');

    await b.post('/settings/house', { name: 'Fine', timezone: 'Mars/Olympus' });
    h = await models().Household.findOne({ username: 'settingsy' }).lean();
    assert.equal(h.timezone, 'Europe/London', 'unknown zone is refused');

    await b.post('/settings/password', { current: 'wrong', password: 'brand-new-pass' });
    assert.equal((await new Browser(ctx.base).post('/signin', { username: 'settingsy', password: 'brand-new-pass' })).status, 401);
    await b.post('/settings/password', { current: 'correct-horse-1', password: 'brand-new-pass' });
    assert.equal((await new Browser(ctx.base).post('/signin', { username: 'settingsy', password: 'brand-new-pass' })).status, 302);
});

test('a house in another time zone gets its own "today"', async () => {
    const dates = require('../services/dates');
    const house = require('../services/house');
    const instant = new Date('2026-12-06T03:30:00Z');
    assert.equal(house.today({ timezone: 'America/Los_Angeles' }, instant), '2026-12-05');
    assert.equal(house.today({ timezone: 'Pacific/Auckland' }, instant), '2026-12-06');
    assert.equal(dates.dayKey(instant, 'Asia/Tokyo'), '2026-12-06');
});

// ---------- misc ----------

test('What\'s new is public and shows the version', async () => {
    const r = await new Browser(ctx.base).get('/whats-new');
    assert.equal(r.status, 200);
    assert.match(r.text, new RegExp(`v${require('../package.json').version.replace(/\./g, '\\.')}`));
});

test('the demo seed makes a house you can sign in to', async () => {
    await require('../services/demoSeed').seed();
    const b = new Browser(ctx.base);
    assert.equal((await b.post('/signin', { username: 'demo', password: 'demo-password-1' })).status, 302);
    const today = (await b.get('/')).text;
    assert.match(today, /Feed the cat/);
    assert.match(today, /Water the plants/);
});

test('pages are sent with a strict content security policy and no inline scripts', async () => {
    const b = await newHouse('csp');
    const r = await b.get('/');
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.doesNotMatch(r.text, /<script(?![^>]*src=)/);
    assert.doesNotMatch(r.text, / style="/);
    assert.doesNotMatch(r.text, / on(click|submit|change)=/);
});

test('closing sign-ups stops new houses (the first one is always allowed)', async () => {
    process.env.SIGNUPS = 'closed';
    try {
        // No house yet: the first one can still be made, or nobody could ever sign in.
        const first = await new Browser(ctx.base).post('/signup', { name: 'First', username: 'firsthouse', password: 'long-enough-1' });
        assert.equal(first.status, 302);
        const r = await new Browser(ctx.base).post('/signup', { name: 'Late', username: 'latecomer', password: 'long-enough-1' });
        assert.equal(r.status, 403);
        assert.equal(await models().Household.countDocuments({ username: 'latecomer' }), 0);
        assert.doesNotMatch((await new Browser(ctx.base).get('/signin')).text, /Make your house/);
    } finally {
        delete process.env.SIGNUPS;
    }
});

test('the 0.2.0 migration turns stars and prizes into points and rewards, and is safe to run twice', async () => {
    const db = ctx.mongoose.connection.db;
    const id = () => new ctx.mongoose.Types.ObjectId();
    await db.collection('chores').insertOne({ name: 'Old', stars: 3 });
    await db.collection('completions').insertOne({ choreName: 'Old', stars: 3 });
    await db.collection('prizes').insertOne({ _id: id(), name: 'Old prize', cost: 4 });
    await db.collection('claims').insertOne({ prizeName: 'Old prize', cost: 4 });
    const migrations = require('../services/migrations');
    await migrations.run(() => {});
    await migrations.run(() => {});
    assert.equal((await db.collection('chores').findOne({ name: 'Old' })).points, 3);
    assert.equal((await db.collection('completions').findOne({ choreName: 'Old' })).points, 3);
    assert.equal((await db.collection('rewards').findOne({ name: 'Old prize' })).cost, 4);
    const claim = await db.collection('claims').findOne({ cost: 4 });
    assert.equal(claim.rewardName, 'Old prize');
    assert.equal(claim.status, 'given');
});
