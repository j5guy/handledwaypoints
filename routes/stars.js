const express = require('express');
const mongoose = require('mongoose');
const Prize = require('../models/prize');
const Claim = require('../models/claim');
const Person = require('../models/person');
const house = require('../services/house');
const { requireHousehold, requireGrownUp } = require('../middleware/house');

const router = express.Router();
const MAX_PRIZES = 50;

// Stars: what everyone has, and what it can buy.
router.get('/stars', requireHousehold, async (req, res) => {
    const key = house.today(req.household);
    const data = await house.stars(req.household, key);
    const byId = new Map(data.people.map((p) => [p.id, p]));
    res.render('stars', { title: 'Stars', tab: 'stars', live: true, ...data, byId });
});

router.post('/prizes', requireGrownUp, async (req, res) => {
    const name = String(req.body.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const cost = Math.round(Number(req.body.cost));
    if (!name) { req.flash('error', 'What is the prize?'); return res.redirect('/stars'); }
    if (!Number.isFinite(cost) || cost < 1 || cost > 100000) { req.flash('error', 'How many stars does it cost?'); return res.redirect('/stars'); }
    if ((await Prize.countDocuments({ household: req.household._id })) >= MAX_PRIZES) { req.flash('error', `A house can have up to ${MAX_PRIZES} prizes.`); return res.redirect('/stars'); }
    await Prize.create({ household: req.household._id, name, cost });
    req.flash('ok', `Added ${name}.`);
    res.redirect('/stars');
});

router.post('/prizes/:id/delete', requireGrownUp, async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const prize = await Prize.findOneAndDelete({ _id: req.params.id, household: req.household._id });
    if (!prize) return notFound(res);
    req.flash('ok', `Removed ${prize.name}.`);
    res.redirect('/stars');
});

// Spend stars. With a PIN set this needs a grown-up, which is the "may I?" step.
router.post('/claim', requireGrownUp, async (req, res) => {
    const { prize: prizeId, person: personId } = req.body;
    if (!mongoose.isValidObjectId(prizeId) || !mongoose.isValidObjectId(personId)) return notFound(res);
    const [prize, person] = await Promise.all([
        Prize.findOne({ _id: prizeId, household: req.household._id }),
        Person.findOne({ _id: personId, household: req.household._id })
    ]);
    if (!prize || !person) return notFound(res);

    const key = house.today(req.household);
    const totals = await house.balances(req.household, key, [house.plainPerson(person)]);
    if (totals.get(String(person._id)).balance < prize.cost) {
        req.flash('error', `${person.name} needs ${prize.cost - totals.get(String(person._id)).balance} more stars for ${prize.name}.`);
        return res.redirect('/stars');
    }
    await Claim.create({ household: req.household._id, person: person._id, prizeName: prize.name, cost: prize.cost });
    req.flash('ok', `${person.name} got ${prize.name}!`);
    res.redirect('/stars');
});

// Give the stars back (a claim made by mistake).
router.post('/claims/:id/undo', requireGrownUp, async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const claim = await Claim.findOneAndDelete({ _id: req.params.id, household: req.household._id });
    if (!claim) return notFound(res);
    req.flash('ok', 'Stars given back.');
    res.redirect('/stars');
});

function notFound(res) {
    return res.status(404).render('error', { title: 'Not found', message: 'There is no such prize.' });
}

module.exports = router;
