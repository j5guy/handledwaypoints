// What is on for a given day. Pure functions over plain objects (no database), so the rules that matter most are
// easy to test.
//
// Shapes (ids are strings):
//   person     { id, name, color }
//   chore      { id, name, points, people: [personId], mode: 'each' | 'turns', repeat: 'days' | 'once',
//                days: [0-6], date, startDate }
//   completion { id, chore, person, slot, date, points }          slot = person id, or 'any' for "first to do it"
//
// Rules:
//   - A chore with nobody picked is "anyone": the first person to do it gets it done for the day.
//   - With people picked, 'each' means every one of them has it; 'turns' means one of them per day, rotating.
//   - A repeating chore runs on its chosen weekdays from the day it was made. Nothing carries over to tomorrow.
//   - A "just once" chore shows from its date until somebody does it.
const dates = require('./dates');

const MAX_ROTATION_LOOKBACK = 4000;

function isScheduled(chore, key) {
    if (chore.repeat === 'once') return key >= chore.date;
    if (chore.startDate && key < chore.startDate) return false;
    if (chore.limit === 'month') {
        const picked = chore.monthDays || [];
        if (!picked.length) return true;
        const isLast = dates.addDays(key, 1).slice(8) === '01';
        return picked.includes(Number(key.slice(8))) || (isLast && picked.includes(-1));
    }
    return (chore.days || []).includes(dates.weekday(key));
}

// How many times a repeating chore has come up before `key`; decides whose turn it is.
function turnsSoFar(chore, key) {
    const start = chore.startDate || key;
    const span = Math.min(dates.daysBetween(start, key), MAX_ROTATION_LOOKBACK);
    let n = 0;
    for (let i = span; i >= 1; i--) {
        if (isScheduled(chore, dates.addDays(key, -i))) n++;
    }
    return n;
}

// The first day of the day, week or month a repeating chore is being counted in, or '' for a just-once chore.
function periodStart(chore, key) {
    if (!chore || chore.repeat === 'once') return '';
    if (chore.limit === 'day' || !chore.limit) return key;
    if (chore.limit === 'week') return dates.weekStart(key);
    if (chore.limit === 'month') return dates.monthStart(key);
    return '';
}

// People who have this chore on `key`, in the order the chore lists them. Empty means "anyone".
function assignees(chore, peopleById, key) {
    const live = (chore.people || []).filter((id) => peopleById.has(id));
    if (!live.length) return [];
    if (chore.mode === 'turns' && live.length > 1 && chore.repeat !== 'once') {
        return [live[turnsSoFar(chore, key) % live.length]];
    }
    return live;
}

// The board for one day.
//   people  rows, one per person in the order given, each { person, items: [{ chore, done, completion }] }
//   anyone  chores nobody in particular owns: [{ chore, done, completion, by }]
function buildDay({ chores, people, completions, key }) {
    const peopleById = new Map(people.map((p) => [p.id, p]));
    const todays = new Map();      // slot key -> completion for today
    const periods = new Map();     // slot key -> completion in this day, week or month (the chore's own period)
    const shared = new Map();      // chore id -> completion in its period (for chores where one person covers everyone)
    const everDone = new Set();    // chores done on any day up to today (hides finished one-off chores)
    const byId = new Map(chores.map((c) => [c.id, c]));
    for (const c of completions) {
        if (c.date === key) todays.set(`${c.chore}|${c.slot}`, c);
        if (c.date <= key) everDone.add(c.chore);
        const from = periodStart(byId.get(c.chore), key);
        if (from && c.date >= from && c.date <= key) {
            periods.set(`${c.chore}|${c.slot}`, c);
            shared.set(c.chore, c);
        }
    }
    // The completion that counts for this chore and slot: today's, or one earlier in its week or month.
    const found = (chore, slot) => {
        if (chore.repeat !== 'once' && chore.scope === 'house') return shared.get(chore.id) || null;
        return todays.get(`${chore.id}|${slot}`) || periods.get(`${chore.id}|${slot}`) || null;
    };
    const rows = people.map((person) => ({ person, items: [] }));
    const rowById = new Map(rows.map((r) => [r.person.id, r]));
    const anyone = [];

    for (const chore of chores) {
        if (!isScheduled(chore, key)) continue;
        const doneToday = [...todays.values()].some((c) => c.chore === chore.id);
        // A one-off chore that was finished on an earlier day is over.
        if (chore.repeat === 'once' && everDone.has(chore.id) && !doneToday) continue;

        const who = assignees(chore, peopleById, key);
        if (!who.length) {
            const completion = found(chore, 'any');
            anyone.push({ chore, done: !!completion, completion, by: completion ? peopleById.get(completion.person) || null : null });
            continue;
        }
        for (const id of who) {
            const completion = found(chore, id);
            rowById.get(id).items.push({ chore, done: !!completion, completion });
        }
    }
    for (const row of rows) {
        row.total = row.items.length;
        row.doneCount = row.items.filter((i) => i.done).length;
        row.allDone = row.total > 0 && row.doneCount === row.total;
    }
    return { rows, anyone };
}

// "Every day", "Weekdays", "Mon, Wed, Fri", "Once, Sat, Dec 5"
function describeRepeat(chore) {
    if (chore.repeat === 'once') return `Once, ${dates.shortDate(chore.date)}`;
    const every = describeDays(chore);
    const who = chore.scope === 'house' ? ', once for the house' : '';
    if (chore.limit === 'week' || chore.limit === 'month') {
        const base = chore.limit === 'week' ? 'Once a week' : 'Once a month';
        if (chore.limit === 'month') return (chore.monthDays && chore.monthDays.length ? `${base} (${describeMonthDays(chore.monthDays)})` : base) + who;
        return (every === 'Every day' ? base : `${base} (${every})`) + who;
    }
    return every + who;
}

// "1st, 15th, last day"
function describeMonthDays(days) {
    const nth = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th')}`;
    const sorted = [...days].sort((a, b) => (a === -1 ? 99 : a) - (b === -1 ? 99 : b));
    return sorted.map((d) => (d === -1 ? 'last day' : nth(d))).join(', ');
}

// Which choice on the form a chore is: daily, custom days, weekly, monthly or just once.
function freqOf(chore) {
    if (chore.repeat === 'once') return 'once';
    if (chore.limit === 'week') return 'weekly';
    if (chore.limit === 'month') return 'monthly';
    return new Set(chore.days || []).size === 7 ? 'daily' : 'custom';
}

function describeDays(chore) {
    const days = [...new Set(chore.days || [])].sort((a, b) => a - b);
    if (days.length === 7) return 'Every day';
    if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) return 'Weekdays';
    if (days.length === 2 && days.includes(0) && days.includes(6)) return 'Weekends';
    return days.map((d) => dates.DAY_SHORT[d]).join(', ');
}

module.exports = { freqOf, periodStart, isScheduled, turnsSoFar, assignees, buildDay, describeRepeat };
