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
    const everDone = new Set();    // chores done on any day up to today (hides finished one-off chores)
    for (const c of completions) {
        if (c.date === key) todays.set(`${c.chore}|${c.slot}`, c);
        if (c.date <= key) everDone.add(c.chore);
    }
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
            const completion = todays.get(`${chore.id}|any`) || null;
            anyone.push({ chore, done: !!completion, completion, by: completion ? peopleById.get(completion.person) || null : null });
            continue;
        }
        for (const id of who) {
            const completion = todays.get(`${chore.id}|${id}`) || null;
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
    const days = [...new Set(chore.days || [])].sort((a, b) => a - b);
    if (days.length === 7) return 'Every day';
    if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) return 'Weekdays';
    if (days.length === 2 && days.includes(0) && days.includes(6)) return 'Weekends';
    return days.map((d) => dates.DAY_SHORT[d]).join(', ');
}

module.exports = { isScheduled, turnsSoFar, assignees, buildDay, describeRepeat };
