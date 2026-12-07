const express = require('express');
const mongoose = require('mongoose');
const house = require('../services/house');
const history = require('../services/history');
const dates = require('../services/dates');
const { requireHousehold } = require('../middleware/house');

const router = express.Router();

// History: what a person did, as a calendar (with what is coming up) or a list. Anyone in the house can look at anyone's,
// the way the Today board already shows everyone's.
router.get('/history', requireHousehold, async (req, res) => {
    const people = await house.people(req.household);
    if (!people.length) return res.render('history', { title: 'History', tab: 'history', people, who: null, view: 'calendar' });
    const wanted = mongoose.isValidObjectId(req.query.person) ? String(req.query.person) : (req.person ? String(req.person._id) : '');
    const who = people.find((p) => p.id === wanted) || people[0];
    const view = req.query.view === 'list' ? 'list' : 'calendar';
    const data = { title: 'History', tab: 'history', people, who, view, weekdays: [1, 2, 3, 4, 5, 6, 0].map((d) => dates.DAY_SHORT[d]) };
    if (view === 'list') data.list = await history.list(req.household, who, String(req.query.before || ''));
    else data.cal = await history.month(req.household, who, String(req.query.m || ''));
    const stats = (await house.balances(req.household, house.today(req.household), people)).get(who.id);
    res.render('history', { ...data, totals: stats });
});

module.exports = router;
