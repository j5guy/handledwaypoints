const express = require('express');
const mongoose = require('mongoose');
const Person = require('../models/person');
const Household = require('../models/household');
const Notification = require('../models/notification');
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
    const inbox = req.person ? await Notification.find({ person: req.person._id }).sort({ createdAt: -1 }).limit(20).lean() : [];
    res.render('profile', { title: req.person ? req.person.name : 'Profile', tab: 'profile', people, colors, accents, inbox });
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

// Pictures: small squares only (the page shrinks them), checked here by type, size and first bytes. No SVG: a person's
// upload is never something that could carry a script.
const AVATAR_MAX = 40 * 1024;
const MAGIC = { 'image/png': (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])), 'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8, 'image/webp': (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' };

router.post('/profile/avatar', requireHousehold, async (req, res) => {
    if (!req.person) return res.redirect('/profile');
    if (req.body.remove === '1') {
        await Person.updateOne({ _id: req.person._id }, { avatar: { mime: '', data: '', v: 0 } });
        req.flash('ok', 'Picture removed.');
        return res.redirect('/profile');
    }
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body.avatar || ''));
    const bytes = m ? Buffer.from(m[2], 'base64') : null;
    if (!m || !bytes.length || !MAGIC[m[1]](bytes)) { req.flash('error', 'Choose a PNG, JPEG or WebP picture.'); return res.redirect('/profile'); }
    if (bytes.length > AVATAR_MAX) { req.flash('error', 'That picture is too big.'); return res.redirect('/profile'); }
    const cur = await Person.findById(req.person._id).select('avatar.v').lean();
    await Person.updateOne({ _id: req.person._id }, { avatar: { mime: m[1], data: m[2], v: ((cur && cur.avatar && cur.avatar.v) || 0) + 1 } });
    req.flash('ok', 'Picture saved.');
    res.redirect('/profile');
});

// Only the people in the same house may see it. Served as an image and nothing else.
router.get('/avatar/:id', requireHousehold, async (req, res) => {
    const p = mongoose.isValidObjectId(req.params.id) ? await Person.findOne({ _id: req.params.id, household: req.household._id }).select('avatar').lean() : null;
    if (!p || !p.avatar || !p.avatar.data) return res.status(404).end();
    res.set({ 'Content-Type': p.avatar.mime, 'Content-Security-Policy': "sandbox; default-src 'none'", 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400' });
    res.send(Buffer.from(p.avatar.data, 'base64'));
});

// What to be told about. Everything starts off, except hearing about requests (grown-ups).
router.post('/profile/notify', requireHousehold, async (req, res) => {
    if (!req.person) return res.redirect('/profile');
    const on = (k) => req.body[k] === '1';
    const lead = [1, 2, 4, 8].includes(Number(req.body.lead)) ? Number(req.body.lead) : 2;
    await Person.updateOne({ _id: req.person._id }, { notify: { changes: on('changes'), dueSoon: on('dueSoon'), overdue: on('overdue'), requests: on('requests'), email: on('email'), lead } });
    req.flash('ok', 'Saved.');
    res.redirect('/profile');
});

router.post('/profile/inbox/read', requireHousehold, async (req, res) => {
    if (req.person) {
        if (req.body.clear === '1') await Notification.deleteMany({ person: req.person._id });
        else await Notification.updateMany({ person: req.person._id, read: false }, { read: true });
    }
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
