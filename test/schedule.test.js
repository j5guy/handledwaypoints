// The rules that decide what is on the board. Pure, so no database.
const test = require('node:test');
const assert = require('node:assert/strict');
const dates = require('../services/dates');
const schedule = require('../services/schedule');

const SAT = '2026-12-05'; // a Saturday
const people = [
    { id: 'mia', name: 'Mia', color: 'pink' },
    { id: 'sam', name: 'Sam', color: 'blue' },
    { id: 'dad', name: 'Dad', color: 'green' }
];
const EVERY = [0, 1, 2, 3, 4, 5, 6];
const chore = (over) => ({
    id: 'c1', name: 'Dishes', points: 1, people: [], mode: 'each', repeat: 'days', days: EVERY, date: '', startDate: '2026-11-01', ...over
});
const done = (c, person, date, slot) => ({ id: `${c}-${person}-${date}`, chore: c, person, slot: slot || person, date, points: 1 });

test('dates: weekday, add, between, week start', () => {
    assert.equal(dates.weekday(SAT), 6);
    assert.equal(dates.addDays(SAT, 1), '2026-12-06');
    assert.equal(dates.addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(dates.daysBetween('2026-12-01', SAT), 4);
    assert.equal(dates.weekStart(SAT), '2026-11-30'); // Monday
    assert.equal(dates.weekStart('2026-11-30'), '2026-11-30');
    assert.equal(dates.weekStart('2026-12-06'), '2026-11-30'); // Sunday belongs to the week that began Monday
    assert.equal(dates.longDate(SAT), 'Saturday, Dec 5');
});

test('dates: dayKey uses the house time zone, not the server clock', () => {
    const instant = new Date('2026-12-06T03:30:00Z'); // 10:30pm Saturday in New York, already Sunday in UTC
    assert.equal(dates.dayKey(instant, 'America/New_York'), '2026-12-05');
    assert.equal(dates.dayKey(instant, 'UTC'), '2026-12-06');
    assert.equal(dates.dayKey(instant, 'Not/AZone'), '2026-12-06'); // unknown zone falls back to UTC
});

test('dates: isDayKey rejects things that are not real days', () => {
    assert.ok(dates.isDayKey('2026-02-28'));
    assert.ok(!dates.isDayKey('2026-02-30'));
    assert.ok(!dates.isDayKey('2026-2-3'));
    assert.ok(!dates.isDayKey(''));
    assert.ok(!dates.isDayKey(undefined));
});

test('isScheduled: weekdays, start date, and one-offs', () => {
    const weekdays = chore({ days: [1, 2, 3, 4, 5] });
    assert.equal(schedule.isScheduled(weekdays, SAT), false);
    assert.equal(schedule.isScheduled(weekdays, '2026-12-04'), true);
    assert.equal(schedule.isScheduled(chore({ startDate: '2026-12-06' }), SAT), false, 'not before it was made');
    const once = chore({ repeat: 'once', date: SAT, days: [] });
    assert.equal(schedule.isScheduled(once, '2026-12-04'), false);
    assert.equal(schedule.isScheduled(once, SAT), true);
    assert.equal(schedule.isScheduled(once, '2026-12-09'), true, 'a one-off stays until it is done');
});

test('assignees: nobody picked means anyone; each means all; people who were removed are ignored', () => {
    const byId = new Map(people.map((p) => [p.id, p]));
    assert.deepEqual(schedule.assignees(chore(), byId, SAT), []);
    assert.deepEqual(schedule.assignees(chore({ people: ['mia', 'sam'] }), byId, SAT), ['mia', 'sam']);
    assert.deepEqual(schedule.assignees(chore({ people: ['ghost', 'sam'] }), byId, SAT), ['sam']);
    assert.deepEqual(schedule.assignees(chore({ people: ['ghost'] }), byId, SAT), [], 'all removed falls back to anyone');
});

test('turns rotate on the days the chore actually happens', () => {
    const byId = new Map(people.map((p) => [p.id, p]));
    const dishes = chore({ people: ['mia', 'sam'], mode: 'turns', startDate: '2026-12-01' });
    const order = [0, 1, 2, 3, 4].map((i) => schedule.assignees(dishes, byId, dates.addDays('2026-12-01', i))[0]);
    assert.deepEqual(order, ['mia', 'sam', 'mia', 'sam', 'mia']);

    // A once-a-week chore must still rotate (counting calendar days would never move it between two people).
    const weekly = chore({ people: ['mia', 'sam', 'dad'], mode: 'turns', days: [6], startDate: '2026-11-07' });
    const sats = ['2026-11-07', '2026-11-14', '2026-11-21', '2026-11-28', SAT];
    assert.deepEqual(sats.map((d) => schedule.assignees(weekly, byId, d)[0]), ['mia', 'sam', 'dad', 'mia', 'sam']);
});

test('turns: reading the same day twice gives the same person (no state)', () => {
    const byId = new Map(people.map((p) => [p.id, p]));
    const dishes = chore({ people: ['mia', 'sam'], mode: 'turns', startDate: '2026-11-01' });
    assert.deepEqual(schedule.assignees(dishes, byId, SAT), schedule.assignees(dishes, byId, SAT));
});

test('buildDay: rows per person, shared chores, and done state', () => {
    const chores = [
        chore({ id: 'bed', name: 'Bed', people: ['mia', 'sam'] }),
        chore({ id: 'trash', name: 'Trash', people: ['dad'], days: [2, 5] }), // not Saturday
        chore({ id: 'tidy', name: 'Tidy' })
    ];
    const completions = [done('bed', 'mia', SAT), done('tidy', 'sam', SAT, 'any')];
    const day = schedule.buildDay({ chores, people, completions, key: SAT });

    const row = (id) => day.rows.find((r) => r.person.id === id);
    assert.deepEqual(row('mia').items.map((i) => [i.chore.id, i.done]), [['bed', true]]);
    assert.equal(row('mia').allDone, true);
    assert.deepEqual(row('sam').items.map((i) => [i.chore.id, i.done]), [['bed', false]]);
    assert.equal(row('sam').allDone, false);
    assert.equal(row('dad').total, 0, 'nothing today is not "all done"');
    assert.equal(row('dad').allDone, false);

    assert.equal(day.anyone.length, 1);
    assert.equal(day.anyone[0].done, true);
    assert.equal(day.anyone[0].by.id, 'sam');
});

test('buildDay: yesterday\'s completion does not count today', () => {
    const chores = [chore({ id: 'bed', people: ['mia'] })];
    const day = schedule.buildDay({ chores, people, completions: [done('bed', 'mia', '2026-12-04')], key: SAT });
    assert.equal(day.rows[0].items[0].done, false);
});

test('buildDay: a one-off chore stays until done, then goes away, but shows as done on the day it was done', () => {
    const once = chore({ id: 'plants', repeat: 'once', date: '2026-12-01', days: [], people: ['mia'] });
    const open = schedule.buildDay({ chores: [once], people, completions: [], key: SAT });
    assert.equal(open.rows[0].items.length, 1);

    const sameDay = schedule.buildDay({ chores: [once], people, completions: [done('plants', 'mia', SAT)], key: SAT });
    assert.deepEqual(sameDay.rows[0].items.map((i) => i.done), [true]);

    const later = schedule.buildDay({ chores: [once], people, completions: [done('plants', 'mia', SAT)], key: '2026-12-07' });
    assert.equal(later.rows[0].items.length, 0);
});

test('buildDay: a turns chore appears for exactly one person', () => {
    const dishes = chore({ id: 'dishes', people: ['mia', 'sam'], mode: 'turns', startDate: '2026-12-01' });
    const day = schedule.buildDay({ chores: [dishes], people, completions: [], key: '2026-12-02' });
    assert.deepEqual(day.rows.map((r) => r.total), [0, 1, 0]);
});

test('describeRepeat reads like a person would say it', () => {
    assert.equal(schedule.describeRepeat(chore()), 'Every day');
    assert.equal(schedule.describeRepeat(chore({ days: [1, 2, 3, 4, 5] })), 'Weekdays');
    assert.equal(schedule.describeRepeat(chore({ days: [6, 0] })), 'Weekends');
    assert.equal(schedule.describeRepeat(chore({ days: [1, 3, 5] })), 'Mon, Wed, Fri');
    assert.equal(schedule.describeRepeat(chore({ repeat: 'once', date: SAT, days: [] })), 'Once, Sat, Dec 5');
});

test('weekly and monthly chores: done once, they stay done for the rest of the week or month', () => {
    const weekly = chore({ limit: 'week' });
    const mon = '2026-11-30';
    const before = schedule.buildDay({ chores: [weekly], people, completions: [], key: SAT });
    assert.equal(before.anyone[0].done, false);
    const after = schedule.buildDay({ chores: [weekly], people, completions: [done('c1', 'mia', mon, 'any')], key: SAT });
    assert.equal(after.anyone[0].done, true);
    // The week before does not count, and neither does the week after.
    assert.equal(schedule.buildDay({ chores: [weekly], people, completions: [done('c1', 'mia', '2026-11-29', 'any')], key: SAT }).anyone[0].done, false);
    assert.equal(schedule.buildDay({ chores: [weekly], people, completions: [done('c1', 'mia', mon, 'any')], key: '2026-12-07' }).anyone[0].done, false);
    const monthly = chore({ limit: 'month' });
    assert.equal(schedule.buildDay({ chores: [monthly], people, completions: [done('c1', 'mia', '2026-12-01', 'any')], key: '2026-12-28' }).anyone[0].done, true);
    assert.equal(schedule.buildDay({ chores: [monthly], people, completions: [done('c1', 'mia', '2026-11-30', 'any')], key: '2026-12-01' }).anyone[0].done, false);
});

test('once for each person, or once for the whole house', () => {
    const each = chore({ limit: 'week', people: ['mia', 'sam'] });
    const mine = [done('c1', 'mia', '2026-12-01')];
    let day = schedule.buildDay({ chores: [each], people, completions: mine, key: SAT });
    assert.deepEqual(day.rows.map((r) => r.items[0] && r.items[0].done), [true, false, undefined]);
    const house = chore({ limit: 'week', scope: 'house', people: ['mia', 'sam'] });
    day = schedule.buildDay({ chores: [house], people, completions: mine, key: SAT });
    assert.deepEqual(day.rows.map((r) => r.items[0] && r.items[0].done), [true, true, undefined]);
});

test('monthly chores on chosen days of the month', () => {
    const onDays = chore({ limit: 'month', monthDays: [1, 15, -1] });
    const on = (key) => schedule.buildDay({ chores: [onDays], people, completions: [], key }).anyone.length === 1;
    assert.equal(on('2026-12-01'), true);
    assert.equal(on('2026-12-15'), true);
    assert.equal(on('2026-12-31'), true); // last day
    assert.equal(on('2026-12-30'), false);
    assert.equal(on('2027-02-28'), true); // last day of a short month
    assert.equal(schedule.buildDay({ chores: [chore({ limit: 'month' })], people, completions: [], key: '2026-12-09' }).anyone.length, 1); // any day
    assert.equal(schedule.describeRepeat(onDays), 'Once a month (1st, 15th, last day)');
    assert.equal(schedule.describeRepeat(chore({ limit: 'month', monthDays: [2, 3, 11, 22] })), 'Once a month (2nd, 3rd, 11th, 22nd)');
});

test('describing how a chore repeats', () => {
    assert.equal(schedule.describeRepeat(chore({ limit: 'week' })), 'Once a week');
    assert.equal(schedule.describeRepeat(chore({ limit: 'month', scope: 'house', days: [6, 0] })), 'Once a month, once for the house');
    assert.equal(schedule.freqOf(chore({})), 'daily');
    assert.equal(schedule.freqOf(chore({ days: [1] })), 'custom');
    assert.equal(schedule.freqOf(chore({ limit: 'month' })), 'monthly');
});
