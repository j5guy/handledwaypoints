// History (calendar and list) for people, and Reports for administrators.
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, Browser } = require('./harness');
const history = require('../services/history');
const reports = require('../services/reports');
const dates = require('../services/dates');

let ctx;
test.before(async () => { ctx = await start(); });
test.after(async () => { await ctx.stop(); });
test.beforeEach(async () => {
    for (const m of Object.values(ctx.mongoose.models)) await m.deleteMany({});
});

const m = (name) => require(`../models/${name}`);

async function house(username = 'hist') {
    const b = new Browser(ctx.base);
    assert.equal((await b.post('/signup', { name: 'The House', username, password: 'correct-horse-1', timezone: 'UTC' })).status, 302);
    await b.post('/people', { name: 'Mia', color: 'pink' });
    await b.post('/people', { name: 'Sam', color: 'blue' });
    return b;
}

test('the month grid is whole Monday-to-Sunday weeks', () => {
    const g = history.monthGrid('2026-12');
    assert.equal(g.days[0], '2026-11-30');
    assert.equal(g.days[g.days.length - 1], '2027-01-03');
    assert.equal(g.days.length % 7, 0);
    assert.equal(g.prev, '2026-11');
    assert.equal(g.next, '2027-01');
});

test('csv cells cannot start a spreadsheet formula', () => {
    assert.equal(reports.cell('=1+1'), "'=1+1");
    assert.equal(reports.cell('a,b'), '"a,b"');
    assert.equal(reports.cell('say "hi"'), '"say ""hi"""');
    assert.equal(reports.cell(5), '5');
});

test('history: what was done, what was missed and what is coming up', async () => {
    const b = await house();
    const mia = await m('person').findOne({ name: 'Mia' }).lean();
    const sam = await m('person').findOne({ name: 'Sam' }).lean();
    await b.post('/chores', { name: 'Feed the cat', people: String(mia._id), freq: 'daily', points: '2' });
    await b.post('/chores', { name: 'Take out bins', people: String(sam._id), freq: 'daily', points: '1' });
    const chore = await m('chore').findOne({ name: 'Feed the cat' }).lean();
    const today = dates.dayKey(new Date(), 'UTC');
    await m('chore').updateOne({ _id: chore._id }, { startDate: dates.addDays(today, -5) });
    await m('completion').create({ household: chore.household, chore: chore._id, choreName: 'Feed the cat', person: mia._id, slot: String(mia._id), date: dates.addDays(today, -1), points: 2 });
    await m('completion').create({ household: chore.household, chore: new (require('mongoose').Types.ObjectId)(), choreName: 'Old removed chore', person: mia._id, slot: String(mia._id), date: dates.addDays(today, -2), points: 3 });

    await b.post('/profile/switch', { person: String(mia._id) });
    const ym = today.slice(0, 7);
    const page = (await b.get(`/history?m=${ym}`)).text;
    assert.match(page, /Calendar/);
    assert.match(page, new RegExp(`id="day-${today}"`));
    // The person is Mia: her chore, not Sam's.
    assert.match(page, /Feed the cat/);
    assert.doesNotMatch(page, /Take out bins/);
    assert.match(page, /Old removed chore/);
    assert.match(page, /This chore has been removed/);

    const next = dates.addDays(today, 40).slice(0, 7);
    const future = (await b.get(`/history?m=${next}`)).text;
    assert.match(future, /Coming up/);

    // Someone else's calendar, by choosing them; bad input is ignored.
    assert.match((await b.get(`/history?person=${sam._id}&m=${ym}`)).text, /Take out bins/);
    assert.equal((await b.get('/history?m=nonsense&person=zzz')).status, 200);

    const list = (await b.get('/history?view=list')).text;
    assert.match(list, /Feed the cat/);
    assert.match(list, /Old removed chore/);
});

test('history: weekly chores are not shown as missed once done that week', async () => {
    const b = await house('weeklyhist');
    const mia = await m('person').findOne({ name: 'Mia' }).lean();
    await b.post('/chores', { name: 'Mow', people: String(mia._id), freq: 'weekly', days: ['0', '1', '2', '3', '4', '5', '6'], points: '5', scope: 'person' });
    const chore = await m('chore').findOne({ name: 'Mow' }).lean();
    const today = dates.dayKey(new Date(), 'UTC');
    const monday = dates.weekStart(today);
    await m('chore').updateOne({ _id: chore._id }, { startDate: dates.addDays(monday, -7) });
    await m('completion').create({ household: chore.household, chore: chore._id, choreName: 'Mow', person: mia._id, slot: String(mia._id), date: monday, points: 5 });
    const h = await m('household').findById(chore.household).lean();
    const person = { id: String(mia._id) };
    const cal = await history.month(h, person, today.slice(0, 7));
    const days = cal.weeks.flat().filter((d) => d.key >= monday && d.key <= today);
    assert.equal(days.flatMap((d) => d.items).filter((i) => i.status === 'missed').length, 0);
    assert.equal(days.flatMap((d) => d.items).filter((i) => i.status === 'done').length, 1);
});

test('reports: administrators only, with a csv that is safe to open', async () => {
    const boss = await house('reporter');
    const other = new Browser(ctx.base);
    await other.post('/signup', { name: 'Other', username: 'notadmin', password: 'correct-horse-1', timezone: 'UTC' });
    assert.equal((await other.get('/admin/reports')).status, 404);
    assert.equal((await other.get('/admin/reports.csv')).status, 404);

    const mia = await m('person').findOne({ name: 'Mia' }).lean();
    await b_chore(boss, mia);
    const h = await m('household').findOne({ username: 'reporter' }).lean();
    const page = await boss.get('/admin/reports?range=30');
    assert.equal(page.status, 200);
    assert.match(page.text, /The House/);
    const detail = await boss.get(`/admin/reports?range=30&house=${h._id}`);
    assert.match(detail.text, /Mia/);
    assert.match(detail.text, /Done each day/);
    const csv = await boss.get(`/admin/reports.csv?range=30&house=${h._id}`);
    assert.match(csv.text, /^Date,House,Person,Chore,Points/);
    assert.match(csv.text, /'=SUM\(1\)/);
});

async function b_chore(b, mia) {
    await b.post('/chores', { name: '=SUM(1)', people: String(mia._id), freq: 'daily', points: '1' });
    const chore = await m('chore').findOne({ name: '=SUM(1)' }).lean();
    await b.post('/done', { chore: String(chore._id), person: String(mia._id) });
}
