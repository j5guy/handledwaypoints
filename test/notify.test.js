// Notification preferences, chore-change messages, due and overdue reminders, and chore requests.
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, Browser } = require('./harness');

let ctx;
test.before(async () => { ctx = await start(); });
test.after(async () => { await ctx.stop(); });
test.beforeEach(async () => {
    for (const m of Object.values(ctx.mongoose.models)) await m.deleteMany({});
});

const Person = () => require('../models/person');
const Chore = () => require('../models/chore');
const Notification = () => require('../models/notification');
const ChoreRequest = () => require('../models/choreRequest');
const ALL = ['0', '1', '2', '3', '4', '5', '6'];

// One house with Mia (a kid), Dad (a grown-up with an email) and a browser signed in as the house.
async function family(username = 'fam') {
    const b = new Browser(ctx.base);
    assert.equal((await b.post('/signup', { name: 'Family', username, password: 'correct-horse-1', timezone: 'UTC' })).status, 302);
    await b.post('/people', { name: 'Mia', color: 'pink' });
    await b.post('/people', { name: 'Dad', color: 'green', grownUp: '1', email: 'dad@example.com' });
    const mia = await Person().findOne({ name: 'Mia' }).lean();
    const dad = await Person().findOne({ name: 'Dad' }).lean();
    return { b, mia, dad };
}

async function as(b, person) { await b.post('/profile/switch', { person: String(person._id) }); }

test('preferences are saved per person and start off', async () => {
    const { b, mia } = await family();
    assert.equal(mia.notify.changes, false);
    await as(b, mia);
    await b.post('/profile/notify', { changes: '1', dueSoon: '1', lead: '4', email: '1' });
    const saved = await Person().findById(mia._id).lean();
    assert.deepEqual([saved.notify.changes, saved.notify.dueSoon, saved.notify.overdue, saved.notify.email, saved.notify.lead], [true, true, false, true, 4]);
    assert.match((await b.get('/profile')).text, /Tell me when/);
});

test('people who asked hear about chores added, changed and removed, but not about their own changes', async () => {
    const { b, mia, dad } = await family('changes');
    await as(b, mia);
    await b.post('/profile/notify', { changes: '1' });
    await as(b, dad);
    await b.post('/profile/notify', { changes: '1' });

    await b.post('/chores', { name: 'Vacuum', repeat: 'days', days: ALL, points: '2' });
    await new Promise((r) => setTimeout(r, 150));
    const chore = await Chore().findOne({ name: 'Vacuum' }).lean();
    let miaMsgs = await Notification().find({ person: mia._id }).lean();
    assert.equal(miaMsgs.length, 1);
    assert.match(miaMsgs[0].text, /Dad added the chore "Vacuum"/);
    assert.equal(await Notification().countDocuments({ person: dad._id }), 0);

    await b.post(`/chores/${chore._id}`, { name: 'Vacuum', repeat: 'days', days: ALL, points: '3' });
    await b.post(`/chores/${chore._id}/delete`);
    await new Promise((r) => setTimeout(r, 150));
    miaMsgs = await Notification().find({ person: mia._id }).sort({ createdAt: 1 }).lean();
    assert.deepEqual(miaMsgs.map((m) => m.kind), ['chore-added', 'chore-changed', 'chore-removed']);

    // She sees them on her profile, with a badge, and can mark them read.
    await as(b, mia);
    assert.match((await b.get('/profile')).text, /Dad added the chore/);
    assert.match((await b.get('/')).text, /badge dot">3</);
    await b.post('/profile/inbox/read', {});
    assert.doesNotMatch((await b.get('/')).text, /badge dot/);
});

test('email is added only when asked for, and only with an address', async () => {
    const mailer = require('../services/mailer');
    const sent = [];
    mailer.setTransportFactory(() => ({ sendMail: async (m) => { sent.push(m); }, close() {} }));
    try {
        await mailer.save({ host: 'smtp.example.com', port: '587', from: 'h@example.com' });
        const { b, mia, dad } = await family('mailing');
        await as(b, dad);
        await b.post('/profile/notify', { changes: '1', email: '1' });
        await as(b, mia);
        await b.post('/chores', { name: 'Dishes', repeat: 'days', days: ALL });
        await new Promise((r) => setTimeout(r, 150));
        // Dad made no change himself here (Mia did), so he is told, by email too.
        assert.equal(sent.length, 1);
        assert.equal(sent[0].to, 'dad@example.com');
        assert.match(sent[0].subject, /Mia added the chore "Dishes"/);
    } finally { mailer.setTransportFactory(null); }
});

test('due-soon and overdue reminders arrive once, at the right time, for the right person', async () => {
    const reminders = require('../services/reminders');
    const { b, mia, dad } = await family('due');
    await as(b, mia);
    await b.post('/profile/notify', { dueSoon: '1', overdue: '1', lead: '2' });
    await b.post('/chores', { name: 'Homework', people: String(mia._id), repeat: 'days', days: ALL, dueTime: '17:00' });
    await b.post('/chores', { name: "Dad's job", people: String(dad._id), repeat: 'days', days: ALL, dueTime: '17:00' });
    const day = (h, m = 0) => new Date(Date.UTC(2030, 0, 15, h, m));

    assert.equal(await reminders.tick(day(10)), 0);
    assert.equal(await reminders.tick(day(15, 30)), 1);
    assert.equal(await reminders.tick(day(15, 40)), 0);
    let msgs = await Notification().find({ person: mia._id }).lean();
    assert.equal(msgs.length, 1);
    assert.match(msgs[0].text, /"Homework" is due at 5:00 pm/);

    assert.equal(await reminders.tick(day(17, 5)), 1);
    assert.equal(await reminders.tick(day(18)), 0);
    msgs = await Notification().find({ person: mia._id }).sort({ createdAt: 1 }).lean();
    assert.deepEqual(msgs.map((m) => m.kind), ['due-soon', 'overdue']);
    // Dad did not ask, so nothing for him.
    assert.equal(await Notification().countDocuments({ person: dad._id }), 0);

    // Once it is done, no more reminders the next time round.
    const chore = await Chore().findOne({ name: 'Homework' }).lean();
    await Notification().deleteMany({});
    const h = await require('../models/household').findOne({ username: 'due' }).lean();
    await require('../models/completion').create({ household: h._id, chore: chore._id, choreName: 'Homework', person: mia._id, slot: String(mia._id), date: '2030-01-15', points: 1 });
    assert.equal(await reminders.tick(day(19)), 0);
});

test('a request goes to the grown-ups, who can add it as a chore or say no; the requester is told', async () => {
    const { b, mia, dad } = await family('asking');
    await as(b, dad);
    await b.post('/profile/notify', { requests: '1' });
    await as(b, mia);
    await b.post('/profile/notify', { changes: '' });

    // Needs a profile first.
    const stranger = new Browser(ctx.base);
    await stranger.post('/signin', { username: 'asking', password: 'correct-horse-1' });
    assert.match((await stranger.post('/requests', { name: 'Walk the dog', repeat: 'once', date: '2030-02-01' })).location, /profile/);

    assert.equal((await b.post('/requests', { name: '', repeat: 'once', date: '2030-02-01' })).status, 302);
    assert.equal(await ChoreRequest().countDocuments({}), 0);
    await b.post('/requests', { name: 'Walk the dog', note: 'Saturday', repeat: 'once', date: '2030-02-01' });
    await b.post('/requests', { name: 'Water plants', repeat: 'days', days: ['1', '4'] });
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(await ChoreRequest().countDocuments({ status: 'pending' }), 2);
    const told = await Notification().find({ person: dad._id }).sort({ createdAt: 1, _id: 1 }).lean();
    assert.equal(told.length, 2);
    assert.match(told[0].text, /Mia asked for a one-off: "Walk the dog"/);
    assert.match((await b.get('/requests')).text, /Walk the dog/);

    // With a PIN, only a grown-up unlocking can answer. Dad picks up the phone.
    await as(b, dad);
    await b.post('/settings/pin', { pin: '2468' });
    await b.post('/lock', { next: '/' });
    const dog = await ChoreRequest().findOne({ name: 'Walk the dog' }).lean();
    const plants = await ChoreRequest().findOne({ name: 'Water plants' }).lean();
    assert.match((await b.post(`/requests/${dog._id}/approve`)).location, /^\/unlock/);
    await b.post('/unlock', { pin: '2468', next: '/requests' });

    await b.post(`/requests/${dog._id}/approve`);
    const chore = await Chore().findOne({ name: 'Walk the dog' }).lean();
    assert.equal(chore.repeat, 'once');
    assert.equal(chore.date, '2030-02-01');
    assert.deepEqual(chore.people.map(String), [String(mia._id)]);
    assert.equal((await ChoreRequest().findById(dog._id).lean()).status, 'approved');

    // "Change first": the form comes filled in, and saving it answers the request.
    const form = await b.get(`/chores/new?request=${plants._id}`);
    assert.match(form.text, /value="Water plants"/);
    assert.match(form.text, /From a request/);
    await b.post('/chores', { name: 'Water the plants', fromRequest: String(plants._id), repeat: 'days', days: ['1', '4'], points: '2' });
    assert.equal((await ChoreRequest().findById(plants._id).lean()).status, 'approved');
    assert.ok(await Chore().findOne({ name: 'Water the plants' }));

    await b.post('/requests', { name: 'Skip school', repeat: 'once', date: '2030-02-02' }); // as Dad (still the picked person)
    const skip = await ChoreRequest().findOne({ name: 'Skip school' }).lean();
    await b.post(`/requests/${skip._id}/deny`, { reply: 'Nice try' });
    assert.equal((await ChoreRequest().findById(skip._id).lean()).status, 'denied');

    await new Promise((r) => setTimeout(r, 150));
    const answers = await Notification().find({ person: mia._id }).lean();
    assert.equal(answers.filter((n) => n.kind === 'request-approved').length, 2);
    await as(b, mia);
    assert.match((await b.get('/profile')).text, /was approved by Dad/);

    // Another house cannot touch it.
    const other = new Browser(ctx.base);
    await other.post('/signup', { name: 'Other', username: 'nosy', password: 'correct-horse-1', timezone: 'UTC' });
    assert.equal((await other.post(`/requests/${skip._id}/deny`)).status, 404);
});

test('whoever asked can take a request back; nobody else can', async () => {
    const { b, mia, dad } = await family('retract');
    await as(b, mia);
    await b.post('/requests', { name: 'Paint the fence', repeat: 'once', date: '2030-03-01' });
    const r = await ChoreRequest().findOne({ name: 'Paint the fence' }).lean();
    await as(b, dad);
    assert.equal((await b.post(`/requests/${r._id}/cancel`)).status, 404);
    await as(b, mia);
    await b.post(`/requests/${r._id}/cancel`);
    assert.equal(await ChoreRequest().countDocuments({}), 0);
});
