// Due-soon and overdue reminders. `tick` runs every few minutes (server.js) and is safe to run as often as you like: each
// reminder has a key (person, chore, day), so it is only ever sent once.
//
// "Due" is the chore's own time (`dueTime`), or the end of the day when it has none. A chore that is still on the list
// from an earlier day (a one-off nobody did) is overdue all day.
const Household = require('../models/household');
const Person = require('../models/person');
const house = require('./house');
const dates = require('./dates');
const notify = require('./notify');

const END_OF_DAY = 24 * 60;
const toMinutes = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

async function tick(now = new Date()) {
    // Only houses where somebody asked for reminders.
    const wanting = await Person.find({ $or: [{ 'notify.dueSoon': true }, { 'notify.overdue': true }] }).lean();
    if (!wanting.length) return 0;
    const byHouse = new Map();
    for (const p of wanting) {
        const k = String(p.household);
        if (!byHouse.has(k)) byHouse.set(k, new Map());
        byHouse.get(k).set(String(p._id), p);
    }
    let sent = 0;
    for (const [houseId, people] of byHouse) {
        const h = await Household.findById(houseId).lean();
        if (!h) continue;
        const key = dates.dayKey(now, h.timezone);
        const minutes = dates.minutesOfDay(now, h.timezone);
        const board = await house.board(h, key);
        for (const row of board.rows) {
            const person = people.get(row.person.id);
            if (!person) continue;
            for (const item of row.items) {
                if (item.done) continue;
                const c = item.chore;
                const late = c.repeat === 'once' && c.date < key;
                const due = c.dueTime ? toMinutes(c.dueTime) : END_OF_DAY;
                const link = '/';
                if (person.notify.overdue && (late || minutes >= due)) {
                    if (await notify.send(person, { kind: 'overdue', text: `"${c.name}" is overdue`, link, key: `late:${c.id}:${key}` })) sent++;
                } else if (person.notify.dueSoon && !late && minutes < due && minutes >= due - (person.notify.lead || 2) * 60) {
                    const when = c.dueTime ? `due at ${dates.clock(c.dueTime)}` : 'due by the end of today';
                    if (await notify.send(person, { kind: 'due-soon', text: `"${c.name}" is ${when}`, link, key: `soon:${c.id}:${key}` })) sent++;
                }
            }
        }
    }
    return sent;
}

// Start the clock. Not used in tests, which call tick() with a made-up time.
function start(everyMs = 5 * 60 * 1000) {
    const timer = setInterval(() => { tick().catch((err) => console.error('reminders failed:', err.message)); }, everyMs);
    timer.unref();
    return timer;
}

module.exports = { tick, start };
