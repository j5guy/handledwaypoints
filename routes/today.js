const express = require('express');
const mongoose = require('mongoose');
const Completion = require('../models/completion');
const schedule = require('../services/schedule');
const house = require('../services/house');
const dates = require('../services/dates');
const { requireHousehold } = require('../middleware/house');

const router = express.Router();

// Today: everyone's chores for the day, tap to check off.
router.get('/', requireHousehold, async (req, res) => {
    const key = house.today(req.household);
    const board = await house.board(req.household, key);
    const totals = await house.balances(req.household, key, board.people);
    res.render('today', { title: 'Today', tab: 'today', live: true, key, dateLabel: dates.longDate(key), board, totals });
});

// Check a chore off, or take the check back (`undo=1`). Idempotent: a double tap, or two phones at once, counts once.
router.post('/done', requireHousehold, async (req, res) => {
    const choreId = String(req.body.chore || '');
    const personId = String(req.body.person || '');
    if (!mongoose.isValidObjectId(choreId) || !mongoose.isValidObjectId(personId)) return notFound(res);

    const key = house.today(req.household);
    const board = await house.board(req.household, key);
    const person = board.people.find((p) => p.id === personId);
    if (!person) return notFound(res);

    // The chore has to be on today's board: either on this person's row, or one anyone can do.
    const row = board.rows.find((r) => r.person.id === personId);
    const mine = row.items.find((i) => i.chore.id === choreId);
    const shared = board.anyone.find((i) => i.chore.id === choreId);
    const item = mine || shared;
    if (!item) return notFound(res);
    const slot = mine ? personId : 'any';

    if (req.body.undo === '1') {
        // A weekly or monthly chore may have been done on an earlier day of this week or month: take that one back.
        const from = schedule.periodStart(item.chore, key) || key;
        const find = { household: req.household._id, chore: choreId, date: { $gte: from, $lte: key } };
        if (!(item.chore.repeat !== 'once' && item.chore.scope === 'house')) find.slot = slot;
        const last = await Completion.findOne(find).sort({ date: -1 });
        if (last) await last.deleteOne();
    } else if (!item.done) {
        try {
            // A chore with "points chosen when done" takes what was typed, from 0 up to the most it is worth.
            const most = item.chore.points;
            const asked = Math.round(Number(req.body.points));
            const earned = item.chore.pointsMode === 'custom' && req.body.points !== undefined && req.body.points !== '' && Number.isFinite(asked) ? Math.min(most, Math.max(0, asked)) : most;
            await Completion.create({
                household: req.household._id, chore: choreId, choreName: item.chore.name, person: personId,
                slot, date: key, points: earned
            });
        } catch (err) {
            if (!(err && err.code === 11000)) throw err; // somebody else just did it; that is fine
        }
    }
    res.redirect(303, '/');
});

function notFound(res) {
    return res.status(404).render('error', { title: 'Not found', message: 'That is not on today\'s list.' });
}

module.exports = router;
