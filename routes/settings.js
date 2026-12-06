const express = require('express');
const bcrypt = require('bcrypt');
const Household = require('../models/household');
const config = require('../config/config');
const dates = require('../services/dates');
const accents = require('../config/accents');
const mailer = require('../services/mailer');
const safeNext = require('../utils/safeNext');
const { requireHousehold, requireGrownUp } = require('../middleware/house');

const router = express.Router();

// ---- Grown-up PIN: unlock / lock ----

router.get('/unlock', requireHousehold, (req, res) => {
    const next = safeNext(req.query.next, '/');
    if (!req.household.pinHash) return res.redirect(next);
    res.render('unlock', { title: 'Grown-ups', tab: '', next, error: null });
});

router.post('/unlock', requireHousehold, async (req, res) => {
    const next = safeNext(req.body.next, '/');
    const house = await Household.findById(req.household._id);
    if (!house.pinHash) return res.redirect(next);

    const wait = house.pinLockUntil ? Math.ceil((house.pinLockUntil - Date.now()) / 60000) : 0;
    if (wait > 0) {
        return res.status(429).render('unlock', { title: 'Grown-ups', tab: '', next, error: `Too many tries. Wait ${wait} minute${wait === 1 ? '' : 's'}.` });
    }
    // Either the PIN, or (if it was forgotten) the house password. Both count towards the same lockout.
    const usingPassword = typeof req.body.password === 'string' && req.body.password !== '';
    const ok = usingPassword
        ? await bcrypt.compare(req.body.password, house.passwordHash)
        : await bcrypt.compare(String(req.body.pin || ''), house.pinHash);
    if (ok) {
        house.pinFails = 0;
        house.pinLockUntil = null;
        await house.save();
        req.session.grownUntil = Date.now() + config.grownUpMinutes * 60 * 1000;
        return res.redirect(next);
    }
    house.pinFails += 1;
    if (house.pinFails >= config.pinTries) {
        house.pinFails = 0;
        house.pinLockUntil = new Date(Date.now() + config.pinLockMinutes * 60 * 1000);
    }
    await house.save();
    res.status(401).render('unlock', { title: 'Grown-ups', tab: '', next, error: usingPassword ? 'That is not the house password.' : 'That is not the PIN.' });
});

router.post('/lock', requireHousehold, (req, res) => {
    delete req.session.grownUntil;
    res.redirect(safeNext(req.body.next, '/'));
});

// ---- Settings ----

router.get('/settings', requireGrownUp, async (req, res) => {
    res.render('settings', { title: 'Settings', tab: 'settings', accents, canReset: await mailer.isConfigured() });
});

// This house's own look; empty means "like the rest of the site".
router.post('/settings/look', requireGrownUp, async (req, res) => {
    const mode = ['light', 'dark'].includes(req.body.mode) ? req.body.mode : '';
    const accent = accents[req.body.accent] ? req.body.accent : '';
    await Household.updateOne({ _id: req.household._id }, { mode, accent });
    req.flash('ok', 'Saved.');
    res.redirect('/settings');
});

router.post('/settings/email', requireGrownUp, async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase().slice(0, 120);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { req.flash('error', 'That does not look like an email address.'); return res.redirect('/settings'); }
    await Household.updateOne({ _id: req.household._id }, { email });
    req.flash('ok', 'Saved.');
    res.redirect('/settings');
});

router.post('/settings/house', requireGrownUp, async (req, res) => {
    const name = String(req.body.name || '').trim().slice(0, 60);
    const timezone = String(req.body.timezone || '');
    if (!name) { req.flash('error', 'Give your house a name.'); return res.redirect('/settings'); }
    if (!dates.isTimeZone(timezone)) { req.flash('error', 'That time zone is not known.'); return res.redirect('/settings'); }
    await Household.updateOne({ _id: req.household._id }, { name, timezone });
    req.flash('ok', 'Saved.');
    res.redirect('/settings');
});

// Set, change or remove the PIN. An empty `pin` removes it.
router.post('/settings/pin', requireGrownUp, async (req, res) => {
    const pin = String(req.body.pin || '').trim();
    if (!pin) {
        await Household.updateOne({ _id: req.household._id }, { pinHash: '', pinFails: 0, pinLockUntil: null });
        delete req.session.grownUntil;
        req.flash('ok', 'PIN removed. Anyone can change things now.');
        return res.redirect('/settings');
    }
    if (!/^\d{4,8}$/.test(pin)) { req.flash('error', 'A PIN is 4 to 8 digits.'); return res.redirect('/settings'); }
    await Household.updateOne({ _id: req.household._id }, { pinHash: await bcrypt.hash(pin, 10), pinFails: 0, pinLockUntil: null });
    // Whoever just set it should not be locked out of the page they are on.
    req.session.grownUntil = Date.now() + config.grownUpMinutes * 60 * 1000;
    req.flash('ok', 'PIN set. Changes now need it.');
    res.redirect('/settings');
});

router.post('/settings/password', requireGrownUp, async (req, res) => {
    const house = await Household.findById(req.household._id);
    const next = String(req.body.password || '');
    if (!(await bcrypt.compare(String(req.body.current || ''), house.passwordHash))) {
        req.flash('error', 'The current password is not right.');
        return res.redirect('/settings');
    }
    if (next.length < 8 || next.length > 200) { req.flash('error', 'New password needs at least 8 characters.'); return res.redirect('/settings'); }
    house.passwordHash = await bcrypt.hash(next, 12);
    await house.save();
    req.flash('ok', 'Password changed.');
    res.redirect('/settings');
});

module.exports = router;
