// What a person has done and what is coming up, for the History page: a month calendar and a list.
//
// The calendar works out each day with the same rules as the Today board (services/schedule.js), so what it shows as
// coming up is what Today will show. Past days show what was done (from the saved completions, so deleted or renamed
// chores still appear) and what was left undone, judged by the chores as they are now.
const Completion = require('../models/completion');
const house = require('./house');
const dates = require('./dates');
const schedule = require('./schedule');

const YM_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

// 'YYYY-MM' to the days of that month's calendar grid (Monday to Sunday, whole weeks).
function monthGrid(ym) {
    const first = `${ym}-01`;
    const next = `${dates.addDays(first, 31).slice(0, 8)}01`;
    const last = dates.addDays(next, -1);
    const start = dates.weekStart(first);
    const end = dates.addDays(dates.weekStart(last), 6);
    const days = [];
    for (let k = start; k <= end; k = dates.addDays(k, 1)) days.push(k);
    return { first, last, days, prev: dates.addDays(first, -1).slice(0, 7), next: next.slice(0, 7) };
}

const clockAt = (at, timeZone) => {
    try { return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(at)); } catch { return ''; }
};

function describeChore(c, byId) {
    return {
        repeat: schedule.describeRepeat(c),
        due: c.dueTime ? `Due at ${dates.clock(c.dueTime)}` : 'Due by the end of the day',
        who: c.people.length ? c.people.map((id) => (byId.get(id) || {}).name).filter(Boolean).join(', ') : 'Anyone',
        points: c.points
    };
}

// One person's month. Returns { ym, label, prev, next, today, weeks: [[day]], stats }.
//   day   { key, n, inMonth, isToday, items: [{ status, name, points, text, detail }] }
//   status 'done' | 'missed' | 'todo' | 'upcoming' | 'anyone' | 'covered'
async function month(household, person, ymWanted, now = new Date()) {
    const today = house.today(household, now);
    const ym = YM_RE.test(String(ymWanted || '')) ? ymWanted : today.slice(0, 7);
    const grid = monthGrid(ym);
    const [people, chores] = await Promise.all([house.people(household), house.chores(household)]);
    const peopleById = new Map(people.map((p) => [p.id, p]));
    const choreById = new Map(chores.map((c) => [c.id, c]));
    const onceIds = chores.filter((c) => c.repeat === 'once').map((c) => c.id);

    // Everything the days of this grid need: its own completions, finished one-offs, and the week or month before it
    // for weekly and monthly chores that were done earlier in the same week or month.
    const since = dates.monthStart(grid.days[0]);
    const rows = await Completion.find({
        household: household._id,
        $or: [{ date: { $gte: since, $lte: grid.days[grid.days.length - 1] } }, ...(onceIds.length ? [{ chore: { $in: onceIds }, date: { $lte: grid.days[grid.days.length - 1] } }] : [])]
    }).sort({ createdAt: 1 }).lean();
    const completions = rows.map(house.plainCompletion);

    const days = grid.days.map((key) => {
        const board = schedule.buildDay({ chores, people, completions, key });
        const items = [];
        for (const c of completions) {
            if (c.date !== key || c.person !== person.id) continue;
            const chore = choreById.get(c.chore);
            items.push({
                status: 'done', name: c.choreName, points: c.points,
                text: `Done${c.at ? ` at ${clockAt(c.at, household.timezone)}` : ''}`,
                detail: chore ? describeChore(chore, peopleById) : null
            });
        }
        const mine = board.rows.find((r) => r.person.id === person.id);
        for (const item of (mine ? mine.items : [])) {
            if (item.done) {
                // Done by someone else for the whole house: covered, nothing for this person to do.
                if (item.completion && item.completion.person !== person.id) {
                    const by = peopleById.get(item.completion.person);
                    items.push({ status: 'covered', name: item.chore.name, points: 0, text: `Done by ${by ? by.name : 'someone else'}`, detail: describeChore(item.chore, peopleById) });
                }
                continue;
            }
            const status = key < today ? 'missed' : key === today ? 'todo' : 'upcoming';
            items.push({
                status, name: item.chore.name, points: item.chore.points,
                text: status === 'missed' ? 'Not done' : status === 'todo' ? 'To do today' : 'Coming up',
                detail: describeChore(item.chore, peopleById)
            });
        }
        if (key >= today) {
            for (const item of board.anyone) {
                if (item.done) continue;
                items.push({ status: 'anyone', name: item.chore.name, points: item.chore.points, text: key === today ? 'Up for grabs today' : 'Up for grabs', detail: describeChore(item.chore, peopleById) });
            }
        }
        return { key, n: Number(key.slice(8)), inMonth: key.startsWith(ym), isToday: key === today, label: dates.longDate(key), items };
    });

    const inMonth = days.filter((d) => d.inMonth);
    const doneItems = inMonth.flatMap((d) => d.items).filter((i) => i.status === 'done');
    const missed = inMonth.flatMap((d) => d.items).filter((i) => i.status === 'missed').length;
    const weeks = [];
    for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
    return {
        ym, today, prev: grid.prev, next: grid.next, weeks,
        label: `${dates.MONTH_NAMES[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`,
        stats: { done: doneItems.length, points: doneItems.reduce((n, i) => n + i.points, 0), missed }
    };
}

// The list: most recent first, in pages of `PAGE` completions. `before` is the day to start below ('' = from today).
const PAGE = 100;
async function list(household, person, before) {
    const find = { household: household._id, person: person.id };
    if (dates.isDayKey(before)) find.date = { $lt: before };
    const rows = await Completion.find(find).sort({ date: -1, createdAt: -1 }).limit(PAGE + 1).lean();
    const more = rows.length > PAGE;
    const shown = rows.slice(0, PAGE);
    const groups = [];
    for (const c of shown) {
        let g = groups[groups.length - 1];
        if (!g || g.key !== c.date) { g = { key: c.date, label: dates.longDate(c.date), items: [], points: 0 }; groups.push(g); }
        g.items.push({ name: c.choreName, points: c.points, time: clockAt(c.createdAt, household.timezone) });
        g.points += c.points;
    }
    return { groups, more, next: more ? shown[shown.length - 1].date : '' };
}

module.exports = { month, list, monthGrid, PAGE };
