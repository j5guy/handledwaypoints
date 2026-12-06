const express = require('express');
const mongoose = require('mongoose');
const Person = require('../models/person');
const Household = require('../models/household');
const colors = require('../config/colors');
const accents = require('../config/accents');
const house = require('../services/house');
const safeNext = require('../utils/safeNext');
const { requireHousehold } = require('../middleware/house');

const router = express.Router();

// A profile: who is using this device, and how it looks for them. No PIN: it only changes this person's own name,
// color, email and look. (Making someone a grown-up stays on People, behind the PIN.)
router.get('/profile', requireHousehold, async (req, res) => {
    const people = await house.people(req.household);
    res.render('profile', { title: req.person ? req.person.name : 'Profile', tab: 'profile', people, colors, accents });
});

router.post('/profile/switch', requireHousehold, async (req, res) => {
    const ok = mongoose.isValidObjectId(req.body.person) && (await Person.exists({ _id: req.body.person, household: req.household._id }));
    if (!ok) return res.redirect('/profile');
    req.session.personId = String(req.body.person);
    res.redirect('/profile');
});

router.post('/profile/leave', requireHousehold, (req, res) => {
    delete req.session.personId;
    res.redirect('/profile');
});

router.post('/profile', requireHousehold, async (req, res) => {
    if (!req.person) return res.redirect('/profile');
    const name = String(req.body.name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!name) { req.flash('error', 'A name is needed.'); return res.redirect('/profile'); }
    const email = String(req.body.email || '').trim().toLowerCase().slice(0, 120);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { req.flash('error', 'That does not look like an email address.'); return res.redirect('/profile'); }
    const set = { name, email };
    if (colors.includes(req.body.color)) set.color = req.body.color;
    await Person.updateOne({ _id: req.person._id }, set);
    req.flash('ok', 'Saved.');
    res.redirect('/profile');
});

// This person's own light/dark and color; blank means "like the house".
router.post('/profile/look', requireHousehold, async (req, res) => {
    if (!req.person) return res.redirect('/profile');
    const mode = ['light', 'dark'].includes(req.body.mode) ? req.body.mode : '';
    const accent = accents[req.body.accent] ? req.body.accent : '';
    await Person.updateOne({ _id: req.person._id }, { mode, accent });
    req.flash('ok', 'Saved.');
    res.redirect('/profile');
});

// The sun in the top bar. Saved for the person using this device, or for the house when nobody picked yet.
router.post('/theme', requireHousehold, async (req, res) => {
    const mode = req.body.mode === 'light' ? 'light' : 'dark';
    if (req.person) await Person.updateOne({ _id: req.person._id }, { mode });
    else await Household.updateOne({ _id: req.household._id }, { mode });
    res.redirect(safeNext(req.body.next, '/'));
});

module.exports = router;
