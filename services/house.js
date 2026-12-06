// Reads a house's data from the database as plain objects (string ids) for services/schedule.js.
const Person = require('../models/person');
const Chore = require('../models/chore');
const Completion = require('../models/completion');
const Claim = require('../models/claim');
const Prize = require('../models/prize');
const dates = require('./dates');
const schedule = require('./schedule');

const plainPerson = (p) => ({ id: String(p._id), name: p.name, color: p.color });
const plainChore = (c) => ({
    id: String(c._id), name: c.name, stars: c.stars, people: (c.people || []).map(String), mode: c.mode,
    repeat: c.repeat, days: c.days || [], date: c.date || '', startDate: c.startDate
});
const plainCompletion = (c) => ({
    id: String(c._id), chore: String(c.chore), choreName: c.choreName, person: String(c.person), slot: c.slot,
    date: c.date, stars: c.stars, at: c.createdAt
});
const plainClaim = (c) => ({ id: String(c._id), person: String(c.person), prizeName: c.prizeName, cost: c.cost, at: c.createdAt });
const plainPrize = (p) => ({ id: String(p._id), name: p.name, cost: p.cost });

async function people(house) {
    const rows = await Person.find({ household: house._id }).sort({ position: 1, _id: 1 }).lean();
    return rows.map(plainPerson);
}

async function chores(house) {
    const rows = await Chore.find({ household: house._id }).sort({ name: 1 }).lean();
    return rows.map(plainChore);
}

function today(house, now = new Date()) {
    return dates.dayKey(now, house.timezone);
}

// Everything the Today board needs for one day.
async function board(house, key) {
    const [ppl, chs] = await Promise.all([people(house), chores(house)]);
    const onceIds = chs.filter((c) => c.repeat === 'once').map((c) => c.id);
    // Today's completions, plus any earlier ones for one-off chores (a finished one-off should not come back).
    const rows = await Completion.find({
        household: house._id,
        $or: [{ date: key }, ...(onceIds.length ? [{ chore: { $in: onceIds }, date: { $lte: key } }] : [])]
    }).lean();
    const completions = rows.map(plainCompletion);
    return { key, people: ppl, chores: chs, ...schedule.buildDay({ chores: chs, people: ppl, completions, key }) };
}

// Stars per person: earned, spent, what is left, and what was earned since Monday. Returns Map(personId -> totals).
async function balances(house, key, peopleList) {
    const [earned, spent] = await Promise.all([
        Completion.aggregate([
            { $match: { household: house._id } },
            { $group: { _id: '$person', earned: { $sum: '$stars' }, week: { $sum: { $cond: [{ $gte: ['$date', dates.weekStart(key)] }, '$stars', 0] } } } }
        ]),
        Claim.aggregate([
            { $match: { household: house._id } },
            { $group: { _id: '$person', spent: { $sum: '$cost' } } }
        ])
    ]);
    const out = new Map(peopleList.map((p) => [p.id, { earned: 0, spent: 0, balance: 0, week: 0 }]));
    for (const row of earned) {
        const t = out.get(String(row._id));
        if (t) { t.earned = row.earned; t.week = row.week; }
    }
    for (const row of spent) {
        const t = out.get(String(row._id));
        if (t) t.spent = row.spent;
    }
    for (const t of out.values()) t.balance = t.earned - t.spent;
    return out;
}

// Everything the Stars page needs.
async function stars(house, key) {
    const ppl = await people(house);
    const [totals, claims, prizes] = await Promise.all([
        balances(house, key, ppl),
        Claim.find({ household: house._id }).sort({ createdAt: -1 }).limit(15).lean(),
        Prize.find({ household: house._id }).sort({ cost: 1, name: 1 }).lean()
    ]);
    return { people: ppl, totals, claims: claims.map(plainClaim), prizes: prizes.map(plainPrize) };
}

module.exports = { plainPerson, plainChore, plainCompletion, plainClaim, plainPrize, people, chores, today, board, balances, stars };
