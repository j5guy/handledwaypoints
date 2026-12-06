const express = require('express');
const mongoose = require('mongoose');
const Reward = require('../models/reward');
const Claim = require('../models/claim');
const Person = require('../models/person');
const house = require('../services/house');
const mailer = require('../services/mailer');
const { requireHousehold, requireGrownUp } = require('../middleware/house');

const router = express.Router();
const MAX_REWARDS = 50;

// Points: what everyone has, and what it can buy.
router.get('/points', requireHousehold, async (req, res) => {
    const key = house.today(req.household);
    const data = await house.points(req.household, key);
    const byId = new Map(data.people.map((p) => [p.id, p]));
    res.render('points', { title: 'Points', tab: 'points', live: true, ...data, byId });
});

// The old address, for bookmarks and home-screen icons made before 0.2.0.
router.get('/stars', (req, res) => res.redirect(301, '/points'));

router.post('/rewards', requireGrownUp, async (req, res) => {
    const name = String(req.body.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const cost = Math.round(Number(req.body.cost));
    if (!name) { req.flash('error', 'What is the reward?'); return res.redirect('/points'); }
    if (!Number.isFinite(cost) || cost < 1 || cost > 100000) { req.flash('error', 'How many points does it cost?'); return res.redirect('/points'); }
    if ((await Reward.countDocuments({ household: req.household._id })) >= MAX_REWARDS) { req.flash('error', `A house can have up to ${MAX_REWARDS} rewards.`); return res.redirect('/points'); }
    await Reward.create({ household: req.household._id, name, cost });
    req.flash('ok', `Added ${name}.`);
    res.redirect('/points');
});

router.post('/rewards/:id/delete', requireGrownUp, async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const reward = await Reward.findOneAndDelete({ _id: req.params.id, household: req.household._id });
    if (!reward) return notFound(res);
    req.flash('ok', `Removed ${reward.name}.`);
    res.redirect('/points');
});

// Anyone can claim a reward they can afford. The points are taken now, and the grown-ups are told. (The PIN guards
// handing it over and undoing, not asking.)
router.post('/claim', requireHousehold, async (req, res) => {
    const { reward: rewardId, person: personId } = req.body;
    if (!mongoose.isValidObjectId(rewardId) || !mongoose.isValidObjectId(personId)) return notFound(res);
    const [reward, person] = await Promise.all([
        Reward.findOne({ _id: rewardId, household: req.household._id }),
        Person.findOne({ _id: personId, household: req.household._id })
    ]);
    if (!reward || !person) return notFound(res);

    const key = house.today(req.household);
    const totals = await house.balances(req.household, key, [house.plainPerson(person)]);
    const have = totals.get(String(person._id)).balance;
    if (have < reward.cost) {
        req.flash('error', `${person.name} needs ${reward.cost - have} more points for ${reward.name}.`);
        return res.redirect('/points');
    }
    const claim = await Claim.create({ household: req.household._id, person: person._id, rewardName: reward.name, cost: reward.cost });
    notifyGrownUps(req.household, person, claim, res.locals.siteName).catch(() => {});
    req.flash('ok', `${person.name} claimed ${reward.name}! A grown-up has been told.`);
    res.redirect('/points');
});

// A grown-up hands it over.
router.post('/claims/:id/given', requireGrownUp, async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const claim = await Claim.findOneAndUpdate(
        { _id: req.params.id, household: req.household._id, status: 'new' },
        { status: 'given', givenAt: new Date() }
    );
    if (!claim) return notFound(res);
    req.flash('ok', 'Marked as given.');
    res.redirect('/points');
});

// Give the points back (a claim made by mistake).
router.post('/claims/:id/undo', requireGrownUp, async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const claim = await Claim.findOneAndDelete({ _id: req.params.id, household: req.household._id });
    if (!claim) return notFound(res);
    req.flash('ok', 'Points given back.');
    res.redirect('/points');
});

// Email every grown-up who left an address. Best effort: the in-app list is the real notice.
async function notifyGrownUps(houseDoc, person, claim, siteName) {
    const grownUps = await Person.find({ household: houseDoc._id, grownUp: true, email: { $ne: '' } }).lean();
    if (!grownUps.length || !(await mailer.isConfigured())) return;
    const text = `${person.name} claimed "${claim.rewardName}" for ${claim.cost} points.\n\nOpen Points in ${siteName} (${houseDoc.name}) to mark it as given.`;
    for (const g of grownUps) {
        await mailer.sendMail({ to: g.email, subject: `${person.name} claimed ${claim.rewardName}`, text });
    }
}

function notFound(res) {
    return res.status(404).render('error', { title: 'Not found', message: 'There is no such reward.' });
}

module.exports = router;
