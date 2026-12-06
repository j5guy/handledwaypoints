// Reads a house's data from the database as plain objects (string ids) for services/schedule.js.
const Person = require('../models/person');
const Chore = require('../models/chore');
const Completion = require('../models/completion');
const Claim = require('../models/claim');
const Reward = require('../models/reward');
const dates = require('./dates');
const { avatarUrl } = require('../utils/format');
const schedule = require('./schedule');

const plainPerson = (p) => ({ id: String(p._id), name: p.name, color: p.color, avatar: avatarUrl(p), grownUp: !!p.grownUp, email: p.email || '' });
const plainChore = (c) => ({
    id: String(c._id), name: c.name, points: c.points, people: (c.people || []).map(String), mode: c.mode, pointsMode: c.pointsMode || 'fixed', limit: c.limit || 'day', scope: c.scope || 'person', freq: schedule.freqOf(c),
    repeat: c.repeat, days: c.days || [], date: c.date || '', startDate: c.startDate, dueTime: c.dueTime || ''
});
const plainCompletion = (c) => ({
    id: String(c._id), chore: String(c.chore), choreName: c.choreName, person: String(c.person), slot: c.slot,
    date: c.date, points: c.points, at: c.createdAt
});
const plainClaim = (c) => ({ id: String(c._id), person: String(c.person), rewardName: c.rewardName, cost: c.cost, status: c.status || 'given', at: c.createdAt, givenAt: c.givenAt });
const plainReward = (p) => ({ id: String(p._id), name: p.name, cost: p.cost });

async function people(house) {
    const rows = await Person.find({ household: house._id }).select('-avatar.data').sort({ position: 1, _id: 1 }).lean();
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
    const weekIds = chs.filter((c) => c.repeat !== 'once' && c.limit === 'week').map((c) => c.id);
    const monthIds = chs.filter((c) => c.repeat !== 'once' && c.limit === 'month').map((c) => c.id);
    // Today's completions, plus any earlier ones for one-off chores (a finished one-off should not come back) and for
    // weekly and monthly chores (done once already this week or month).
    const rows = await Completion.find({
        household: house._id,
        $or: [
            { date: key },
            ...(onceIds.length ? [{ chore: { $in: onceIds }, date: { $lte: key } }] : []),
            ...(weekIds.length ? [{ chore: { $in: weekIds }, date: { $gte: dates.weekStart(key), $lte: key } }] : []),
            ...(monthIds.length ? [{ chore: { $in: monthIds }, date: { $gte: dates.monthStart(key), $lte: key } }] : [])
        ]
    }).lean();
    const completions = rows.map(plainCompletion);
    return { key, people: ppl, chores: chs, ...schedule.buildDay({ chores: chs, people: ppl, completions, key }) };
}

// Points per person: earned, spent, what is left, and what was earned since Monday. Returns Map(personId -> totals).
async function balances(house, key, peopleList) {
    const [earned, spent] = await Promise.all([
        Completion.aggregate([
            { $match: { household: house._id } },
            { $group: { _id: '$person', earned: { $sum: '$points' }, week: { $sum: { $cond: [{ $gte: ['$date', dates.weekStart(key)] }, '$points', 0] } } } }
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

// Everything the Points page needs.
async function points(house, key) {
    const ppl = await people(house);
    const [totals, claims, rewards, waiting] = await Promise.all([
        balances(house, key, ppl),
        Claim.find({ household: house._id }).sort({ createdAt: -1 }).limit(15).lean(),
        Reward.find({ household: house._id }).sort({ cost: 1, name: 1 }).lean(),
        Claim.find({ household: house._id, status: 'new' }).sort({ createdAt: 1 }).lean()
    ]);
    return { people: ppl, totals, claims: claims.map(plainClaim), rewards: rewards.map(plainReward), toGive: waiting.map(plainClaim) };
}

// How many claims a grown-up still has to hand over (the badge on the Points tab).
async function waitingCount(house) {
    return Claim.countDocuments({ household: house._id, status: 'new' });
}

module.exports = { plainPerson, plainChore, plainCompletion, plainClaim, plainReward, people, chores, today, board, balances, points, waitingCount };
