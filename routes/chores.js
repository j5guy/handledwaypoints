const express = require('express');
const mongoose = require('mongoose');
const Chore = require('../models/chore');
const ChoreRequest = require('../models/choreRequest');
const house = require('../services/house');
const notify = require('../services/notify');
const dates = require('../services/dates');
const { describeRepeat } = require('../services/schedule');
const { requireHousehold, requireGrownUp } = require('../middleware/house');

const router = express.Router();
const MAX_CHORES = 300;

// Chores: everything that needs doing. Anyone can look; changing takes a grown-up when a PIN is set.
router.get('/chores', requireHousehold, async (req, res) => {
    const [people, chores] = await Promise.all([house.people(req.household), house.chores(req.household)]);
    const byId = new Map(people.map((p) => [p.id, p]));
    const rows = chores.map((c) => ({
        chore: c,
        who: c.people.map((id) => byId.get(id)).filter(Boolean),
        when: describeRepeat(c)
    }));
    res.render('chores/index', { title: 'Chores', tab: 'chores', rows, people });
});

router.get('/chores/new', requireGrownUp, async (req, res) => {
    const people = await house.people(req.household);
    const values = { name: '', points: 1, limit: 'day', monthDays: [], scope: 'person', freq: 'daily', people: [], mode: 'each', repeat: 'days', days: [0, 1, 2, 3, 4, 5, 6], date: house.today(req.household), dueTime: '' };
    // "Add as a chore" on a request fills the form in from it; the grown-up can change anything before saving.
    const request = await pendingRequest(req, req.query.request);
    if (request) {
        values.name = request.name;
        values.repeat = request.repeat;
        values.freq = request.repeat === 'once' ? 'once' : (request.days.length === 7 || !request.days.length ? 'daily' : 'custom');
        if (request.repeat === 'once') { values.date = request.date || values.date; values.people = [String(request.person)]; } else if (request.days.length) values.days = request.days;
    }
    res.render('chores/form', { title: 'New chore', tab: 'chores', people, chore: null, error: null, values, request });
});

router.post('/chores', requireGrownUp, async (req, res) => {
    const people = await house.people(req.household);
    const parsed = parseForm(req.body, people);
    const request = await pendingRequest(req, req.body.fromRequest);
    if (parsed.error) return res.status(400).render('chores/form', { title: 'New chore', tab: 'chores', people, chore: null, error: parsed.error, values: parsed.values, request });
    if ((await Chore.countDocuments({ household: req.household._id })) >= MAX_CHORES) {
        return res.status(400).render('chores/form', { title: 'New chore', tab: 'chores', people, chore: null, error: `That is the most chores a house can have (${MAX_CHORES}).`, values: parsed.values, request });
    }
    const created = await Chore.create({ household: req.household._id, ...parsed.data, startDate: house.today(req.household) });
    notify.choreEvent(req.household._id, 'added', created, req.person).catch(() => {});
    if (request) await approveRequest(request, created, req.person);
    req.flash('ok', `Added ${parsed.data.name}.`);
    res.redirect('/chores');
});

router.get('/chores/:id', requireGrownUp, async (req, res) => {
    const chore = await findChore(req);
    if (!chore) return notFound(res);
    const people = await house.people(req.household);
    res.render('chores/form', { title: 'Change chore', tab: 'chores', people, chore, error: null, values: house.plainChore(chore) });
});

router.post('/chores/:id', requireGrownUp, async (req, res) => {
    const chore = await findChore(req);
    if (!chore) return notFound(res);
    const people = await house.people(req.household);
    const parsed = parseForm(req.body, people);
    if (parsed.error) return res.status(400).render('chores/form', { title: 'Change chore', tab: 'chores', people, chore, error: parsed.error, values: parsed.values });
    chore.set(parsed.data);
    await chore.save();
    notify.choreEvent(req.household._id, 'changed', chore, req.person).catch(() => {});
    req.flash('ok', 'Saved.');
    res.redirect('/chores');
});

router.post('/chores/:id/delete', requireGrownUp, async (req, res) => {
    const chore = await findChore(req);
    if (!chore) return notFound(res);
    await chore.deleteOne();
    notify.choreEvent(req.household._id, 'removed', chore, req.person).catch(() => {});
    req.flash('ok', `Deleted ${chore.name}. Points already earned stay.`);
    res.redirect('/chores');
});

// A request that is still waiting, in this house, or null.
async function pendingRequest(req, id) {
    if (!id || !mongoose.isValidObjectId(id)) return null;
    return ChoreRequest.findOne({ _id: id, household: req.household._id, status: 'pending' });
}

async function approveRequest(request, chore, by) {
    request.status = 'approved';
    request.chore = chore._id;
    request.decidedBy = by ? by.name : '';
    request.decidedAt = new Date();
    await request.save();
    notify.requestDecided(request, true, by && by.name).catch(() => {});
}

async function findChore(req) {
    if (!mongoose.isValidObjectId(req.params.id)) return null;
    return Chore.findOne({ _id: req.params.id, household: req.household._id });
}

function notFound(res) {
    return res.status(404).render('error', { title: 'Not found', message: 'There is no such chore.' });
}

const list = (v) => [].concat(v === undefined ? [] : v).map(String);

// Turns the form into chore fields. On a mistake, returns the message and the values to put back in the form.
function parseForm(body, people) {
    const ids = new Set(people.map((p) => p.id));
    const picked = [...new Set(list(body.people).filter((id) => ids.has(id)))];
    // `freq` is the form's choice; an older form that only sends `repeat` means once or custom days.
    const freq = ['daily', 'custom', 'weekly', 'monthly', 'once'].includes(body.freq) ? body.freq : (body.repeat === 'once' ? 'once' : 'custom');
    const repeat = freq === 'once' ? 'once' : 'days';
    // Daily and monthly chores are not tied to weekdays; weekly and certain-days ones are.
    const days = freq === 'daily' || freq === 'monthly' ? [0, 1, 2, 3, 4, 5, 6] : [...new Set(list(body.days).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    // The days of the month a monthly chore can be done on (-1 = the last day). None picked = any day of the month.
    const monthDays = freq === 'monthly' ? [...new Set(list(body.monthDays).map(Number).filter((d) => Number.isInteger(d) && ((d >= 1 && d <= 31) || d === -1)))].sort((a, b) => a - b) : [];
    // 1, 2, 3, 5 and 10 are on the form; "another number" beats them when it is filled in.
    const rawPoints = body.pointsOther !== undefined && String(body.pointsOther).trim() !== '' ? body.pointsOther : body.points;
    const points = Math.min(100, Math.max(0, Math.round(Number(rawPoints === undefined || rawPoints === '' ? 1 : rawPoints)) || 0));
    const limit = freq === 'weekly' ? 'week' : freq === 'monthly' ? 'month' : 'day';
    const scope = repeat === 'days' && body.scope === 'house' ? 'house' : 'person';
    const dueTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.dueTime || '')) ? String(body.dueTime) : '';
    const values = {
        name: String(body.name || '').trim(), points, people: picked, mode: body.mode === 'turns' && limit === 'day' && scope === 'person' ? 'turns' : 'each', freq, limit, scope, monthDays,
        repeat, days, date: String(body.date || ''), dueTime
    };
    const fail = (error) => ({ error, values });

    if (!values.name) return fail('What is the chore called?');
    if (values.name.length > 80) return fail('That name is too long.');
    if (repeat === 'days' && !days.length) return fail('Pick at least one day.');
    if (repeat === 'once' && !dates.isDayKey(values.date)) return fail('Pick a date.');

    return {
        values,
        data: {
            name: values.name, points, limit, scope, monthDays, dueTime, people: picked, mode: picked.length > 1 ? values.mode : 'each', repeat,
            days: repeat === 'days' ? days : [], date: repeat === 'once' ? values.date : ''
        }
    };
}

module.exports = router;
module.exports.parseForm = parseForm;
module.exports.approveRequest = approveRequest;
