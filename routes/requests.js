const express = require('express');
const mongoose = require('mongoose');
const ChoreRequest = require('../models/choreRequest');
const Chore = require('../models/chore');
const house = require('../services/house');
const dates = require('../services/dates');
const notify = require('../services/notify');
const { describeRepeat } = require('../services/schedule');
const { requireHousehold, requireGrownUp } = require('../middleware/house');
const { approveRequest } = require('./chores');

const router = express.Router();
const MAX_PENDING_EACH = 10;

// Requests: "can we have this chore?" or "I want to do this one thing". Anyone with a profile can ask; a grown-up answers.
router.get('/requests', requireHousehold, async (req, res) => {
    const [people, pending, recent] = await Promise.all([
        house.people(req.household),
        ChoreRequest.find({ household: req.household._id, status: 'pending' }).sort({ createdAt: 1 }).lean(),
        ChoreRequest.find({ household: req.household._id, status: { $ne: 'pending' } }).sort({ decidedAt: -1 }).limit(10).lean()
    ]);
    const byId = new Map(people.map((p) => [p.id, p]));
    const decorate = (r) => ({ ...r, who: byId.get(String(r.person)), when: describeRepeat({ repeat: r.repeat, date: r.date, days: r.days }) });
    res.render('requests', { title: 'Requests', tab: 'chores', pending: pending.map(decorate), recent: recent.map(decorate), today: house.today(req.household), values: {}, error: null });
});

router.post('/requests', requireHousehold, async (req, res) => {
    if (!req.person) { req.flash('error', 'Pick who you are first.'); return res.redirect('/profile'); }
    const name = String(req.body.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const note = String(req.body.note || '').trim().slice(0, 200);
    const repeat = req.body.repeat === 'days' ? 'days' : 'once';
    const date = String(req.body.date || '');
    const days = [...new Set([].concat(req.body.days === undefined ? [] : req.body.days).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    const fail = (error) => { req.flash('error', error); return res.redirect('/requests'); };
    if (!name) return fail('What is it?');
    if (repeat === 'once' && !dates.isDayKey(date)) return fail('Pick a date.');
    if (repeat === 'days' && !days.length) return fail('Pick at least one day.');
    if ((await ChoreRequest.countDocuments({ household: req.household._id, person: req.person._id, status: 'pending' })) >= MAX_PENDING_EACH) {
        return fail('You have a lot of requests waiting already.');
    }
    const request = await ChoreRequest.create({ household: req.household._id, person: req.person._id, name, note, repeat, date: repeat === 'once' ? date : '', days: repeat === 'days' ? days : [] });
    notify.requestMade(req.household._id, req.person, request).catch(() => {});
    req.flash('ok', 'Sent. A grown-up will answer.');
    res.redirect('/requests');
});

async function findPending(req) {
    if (!mongoose.isValidObjectId(req.params.id)) return null;
    return ChoreRequest.findOne({ _id: req.params.id, household: req.household._id, status: 'pending' });
}

const gone = (res) => res.status(404).render('error', { title: 'Not found', message: 'That request is not waiting any more.' });

// Add it as a chore straight away: a one-off goes to the person who asked, a regular chore is for anyone.
router.post('/requests/:id/approve', requireGrownUp, async (req, res) => {
    const r = await findPending(req);
    if (!r) return gone(res);
    const once = r.repeat === 'once';
    const chore = await Chore.create({
        household: req.household._id, name: r.name, points: 1, people: once ? [r.person] : [], mode: 'each',
        repeat: r.repeat, days: once ? [] : (r.days.length ? r.days : [0, 1, 2, 3, 4, 5, 6]), date: once ? (r.date || house.today(req.household)) : '', startDate: house.today(req.household)
    });
    notify.choreEvent(req.household._id, 'added', chore, req.person).catch(() => {});
    await approveRequest(r, chore, req.person);
    req.flash('ok', `Added ${r.name}.`);
    res.redirect('/requests');
});

router.post('/requests/:id/deny', requireGrownUp, async (req, res) => {
    const r = await findPending(req);
    if (!r) return gone(res);
    r.status = 'denied';
    r.reply = String(req.body.reply || '').trim().slice(0, 200);
    r.decidedBy = req.person ? req.person.name : '';
    r.decidedAt = new Date();
    await r.save();
    notify.requestDecided(r, false, r.decidedBy).catch(() => {});
    req.flash('ok', 'Answered.');
    res.redirect('/requests');
});

// Whoever asked can take it back.
router.post('/requests/:id/cancel', requireHousehold, async (req, res) => {
    const r = await findPending(req);
    if (!r || !req.person || String(r.person) !== String(req.person._id)) return gone(res);
    await r.deleteOne();
    req.flash('ok', 'Request removed.');
    res.redirect('/requests');
});

module.exports = router;
