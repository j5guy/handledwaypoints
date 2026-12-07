// Numbers for administrators: how much is getting done, house by house and person by person, and a CSV of everything.
const Household = require('../models/household');
const Person = require('../models/person');
const Chore = require('../models/chore');
const Completion = require('../models/completion');
const Claim = require('../models/claim');
const dates = require('./dates');
const house = require('./house');
const schedule = require('./schedule');

const RANGES = { 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days', 365: 'Last year' };

// The first and last day of a range, ending today (UTC; each house's own days are what they are stored as).
function span(range, now = new Date()) {
    const days = RANGES[range] ? Number(range) : 30;
    const to = dates.dayKey(now, 'UTC');
    return { days, from: dates.addDays(to, -(days - 1)), to };
}

// Every house: people, chores, what was done and earned in the range, and what was spent.
async function overview(range, now) {
    const { from, to, days } = span(range, now);
    const [houses, people, chores, done, spent] = await Promise.all([
        Household.find({}).sort({ name: 1 }).select('name username').lean(),
        Person.aggregate([{ $group: { _id: '$household', n: { $sum: 1 } } }]),
        Chore.aggregate([{ $group: { _id: '$household', n: { $sum: 1 } } }]),
        Completion.aggregate([{ $match: { date: { $gte: from, $lte: to } } }, { $group: { _id: '$household', n: { $sum: 1 }, points: { $sum: '$points' }, who: { $addToSet: '$person' } } }]),
        Claim.aggregate([{ $match: { createdAt: { $gte: new Date(`${from}T00:00:00Z`) } } }, { $group: { _id: '$household', n: { $sum: 1 }, cost: { $sum: '$cost' } } }])
    ]);
    const by = (rows) => new Map(rows.map((r) => [String(r._id), r]));
    const p = by(people); const c = by(chores); const d = by(done); const s = by(spent);
    const rows = houses.map((h) => {
        const id = String(h._id);
        return {
            id, name: h.name, username: h.username, people: (p.get(id) || {}).n || 0, chores: (c.get(id) || {}).n || 0,
            done: (d.get(id) || {}).n || 0, earned: (d.get(id) || {}).points || 0, active: ((d.get(id) || {}).who || []).length,
            claims: (s.get(id) || {}).n || 0, spent: (s.get(id) || {}).cost || 0
        };
    });
    const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
    return { from, to, days, rows, totals: { houses: rows.length, people: sum('people'), chores: sum('chores'), done: sum('done'), earned: sum('earned'), claims: sum('claims'), spent: sum('spent') } };
}

// One house: each person's done, earned, spent, and how much of what was on their list got done; plus done per day.
async function houseReport(h, range, now) {
    const { from, to, days } = span(range, now);
    const [people, chores, rows, claims] = await Promise.all([
        house.people(h), house.chores(h),
        Completion.find({ household: h._id, date: { $gte: from, $lte: to } }).lean(),
        Claim.find({ household: h._id, createdAt: { $gte: new Date(`${from}T00:00:00Z`) } }).lean()
    ]);
    // Weekly, monthly and one-off chores need earlier completions to know whether they were already done.
    const earlier = await Completion.find({ household: h._id, date: { $gte: dates.monthStart(from), $lt: from } }).lean();
    const onceIds = chores.filter((c) => c.repeat === 'once').map((c) => c.id);
    const onceDone = onceIds.length ? await Completion.find({ household: h._id, chore: { $in: onceIds }, date: { $lt: from } }).lean() : [];
    const completions = [...earlier, ...onceDone, ...rows].map(house.plainCompletion);

    const wanted = new Map(people.map((p) => [p.id, { person: p, done: 0, earned: 0, spent: 0, planned: 0, missed: 0, top: new Map() }]));
    const perDay = new Map();
    for (const c of completions) {
        if (c.date < from || c.date > to) continue;
        perDay.set(c.date, (perDay.get(c.date) || 0) + 1);
        const w = wanted.get(c.person);
        if (!w) continue;
        w.done++;
        w.earned += c.points;
        w.top.set(c.choreName, (w.top.get(c.choreName) || 0) + 1);
    }
    for (const cl of claims) { const w = wanted.get(String(cl.person)); if (w) w.spent += cl.cost; }

    // What was on each person's list each day, from the chores as they are now (never before a chore existed).
    const limit = Math.min(days, 366);
    for (let i = 0; i < limit; i++) {
        const key = dates.addDays(from, i);
        if (key > house.today(h, now)) break;
        const day = schedule.buildDay({ chores, people, completions, key });
        for (const row of day.rows) {
            const w = wanted.get(row.person.id);
            for (const item of row.items) {
                if (item.done && item.completion && item.completion.date !== key) continue;
                w.planned++;
                if (!item.done) w.missed++;
            }
        }
    }
    const peopleRows = [...wanted.values()].map((w) => ({
        id: w.person.id, name: w.person.name, color: w.person.color, done: w.done, earned: w.earned, spent: w.spent, missed: w.missed,
        rate: w.planned ? Math.round(((w.planned - w.missed) / w.planned) * 100) : null,
        top: [...w.top.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, n]) => `${name} (${n})`).join(', ')
    }));
    const chart = [];
    for (let i = 0; i < Math.min(days, 30); i++) {
        const key = dates.addDays(to, -(Math.min(days, 30) - 1 - i));
        chart.push({ key, label: dates.shortDate(key), n: perDay.get(key) || 0 });
    }
    return { from, to, days, people: peopleRows, chart, chartMax: Math.max(1, ...chart.map((d) => d.n)), total: [...perDay.values()].reduce((a, b) => a + b, 0) };
}

// Spreadsheet programs run text that starts with = + - @ as a formula; a leading quote keeps names that do from doing so.
const cell = (v) => {
    let s = String(v === undefined || v === null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// CSV of every completion in the range, for one house or all.
async function csv(houseId, range, now) {
    const { from, to } = span(range, now);
    const find = { date: { $gte: from, $lte: to } };
    if (houseId) find.household = houseId;
    const [rows, houses, people] = await Promise.all([
        Completion.find(find).sort({ date: 1, createdAt: 1 }).lean(),
        Household.find({}).select('name').lean(), Person.find({}).select('name').lean()
    ]);
    const hn = new Map(houses.map((h) => [String(h._id), h.name]));
    const pn = new Map(people.map((p) => [String(p._id), p.name]));
    const lines = [['Date', 'House', 'Person', 'Chore', 'Points'].join(',')];
    for (const r of rows) lines.push([r.date, hn.get(String(r.household)) || '', pn.get(String(r.person)) || '', r.choreName, r.points].map(cell).join(','));
    return `${lines.join('\r\n')}\r\n`;
}

module.exports = { RANGES, span, overview, houseReport, csv, cell };
