const express = require('express');
const mongoose = require('mongoose');
const Person = require('../models/person');
const Chore = require('../models/chore');
const Completion = require('../models/completion');
const Claim = require('../models/claim');
const colors = require('../config/colors');
const house = require('../services/house');
const { requireHousehold, requireGrownUp } = require('../middleware/house');

const router = express.Router();
const MAX_PEOPLE = 20;

// People: who lives here. Anyone can look; changing takes a grown-up when a PIN is set.
router.get('/people', requireHousehold, async (req, res) => {
    const people = await house.people(req.household);
    res.render('people', { title: 'People', tab: 'people', people, colors, nextColor: pickColor(people) });
});

router.post('/people', requireGrownUp, async (req, res) => {
    const name = cleanName(req.body.name);
    if (!name) { req.flash('error', 'What is their name?'); return res.redirect('/people'); }
    const people = await house.people(req.household);
    if (people.length >= MAX_PEOPLE) { req.flash('error', `A house can have up to ${MAX_PEOPLE} people.`); return res.redirect('/people'); }
    const color = colors.includes(req.body.color) ? req.body.color : pickColor(people);
    const last = await Person.findOne({ household: req.household._id }).sort({ position: -1 }).lean();
    await Person.create({ household: req.household._id, name, color, grownUp: !!req.body.grownUp, email: cleanEmail(req.body.email), position: last ? last.position + 1 : 0 });
    req.flash('ok', `Added ${name}.`);
    res.redirect('/people');
});

router.post('/people/:id', requireGrownUp, async (req, res) => {
    const person = await findPerson(req);
    if (!person) return notFound(res);
    const name = cleanName(req.body.name);
    if (!name) { req.flash('error', 'A name is needed.'); return res.redirect('/people'); }
    person.name = name;
    if (colors.includes(req.body.color)) person.color = req.body.color;
    person.grownUp = !!req.body.grownUp;
    person.email = cleanEmail(req.body.email);
    await person.save();
    req.flash('ok', 'Saved.');
    res.redirect('/people');
});

// Removes the person and everything of theirs: points, rewards claimed, and their place on chores.
router.post('/people/:id/delete', requireGrownUp, async (req, res) => {
    const person = await findPerson(req);
    if (!person) return notFound(res);
    await Promise.all([
        Chore.updateMany({ household: req.household._id }, { $pull: { people: person._id } }),
        Completion.deleteMany({ household: req.household._id, person: person._id }),
        Claim.deleteMany({ household: req.household._id, person: person._id })
    ]);
    await person.deleteOne();
    req.flash('ok', `Removed ${person.name}.`);
    res.redirect('/people');
});

async function findPerson(req) {
    if (!mongoose.isValidObjectId(req.params.id)) return null;
    return Person.findOne({ _id: req.params.id, household: req.household._id });
}

function notFound(res) {
    return res.status(404).render('error', { title: 'Not found', message: 'There is no such person.' });
}

// Blank, or something that looks like an address; anything else is dropped.
const cleanEmail = (v) => { const e = String(v || '').trim().toLowerCase().slice(0, 120); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : ''; };
const cleanName = (v) => String(v || '').trim().replace(/\s+/g, ' ').slice(0, 40);

// The next color nobody has yet, so people look different on the board by default.
function pickColor(people) {
    const used = new Set(people.map((p) => p.color));
    return colors.find((c) => !used.has(c)) || colors[people.length % colors.length];
}

module.exports = router;
