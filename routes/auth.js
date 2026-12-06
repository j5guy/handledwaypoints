const express = require('express');
const bcrypt = require('bcrypt');
const rateLimit = require('express-rate-limit');
const Household = require('../models/household');
const config = require('../config/config');
const dates = require('../services/dates');

const router = express.Router();

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => config.nodeEnv === 'test',
    handler: (req, res) => res.status(429).render('error', { title: 'Slow down', message: 'Too many tries. Wait a few minutes and try again.' })
});

// A hash to compare against when the username does not exist, so a missing house takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

function regenerate(req) {
    return new Promise((resolve, reject) => req.session.regenerate((err) => (err ? reject(err) : resolve())));
}

async function signIn(req, house) {
    await regenerate(req);
    req.session.householdId = String(house._id);
}

async function signupAllowed() {
    return config.signupsOpen || (await Household.estimatedDocumentCount()) === 0;
}

router.get('/signin', (req, res) => {
    if (req.household) return res.redirect('/');
    res.render('auth/signin', { title: 'Sign in', error: null, values: {}, signups: config.signupsOpen });
});

router.post('/signin', limiter, async (req, res) => {
    const username = String(req.body.username || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const house = username ? await Household.findOne({ username }) : null;
    const ok = await bcrypt.compare(password, house ? house.passwordHash : DUMMY_HASH);
    if (!house || !ok) {
        return res.status(401).render('auth/signin', { title: 'Sign in', error: 'That name and password do not match.', values: { username }, signups: config.signupsOpen });
    }
    await signIn(req, house);
    res.redirect('/');
});

router.get('/signup', async (req, res) => {
    if (req.household) return res.redirect('/');
    if (!(await signupAllowed())) return res.status(403).render('error', { title: 'Closed', message: 'New houses cannot be made on this server.' });
    res.render('auth/signup', { title: 'New house', error: null, values: { timezone: config.defaultTimezone } });
});

router.post('/signup', limiter, async (req, res) => {
    if (!(await signupAllowed())) return res.status(403).render('error', { title: 'Closed', message: 'New houses cannot be made on this server.' });
    const values = {
        name: String(req.body.name || '').trim(),
        username: String(req.body.username || '').trim().toLowerCase(),
        timezone: String(req.body.timezone || config.defaultTimezone)
    };
    const password = String(req.body.password || '');
    const fail = (error) => res.status(400).render('auth/signup', { title: 'New house', error, values });

    if (!values.name || values.name.length > 60) return fail('Give your house a name.');
    if (!/^[a-z0-9._-]{3,40}$/.test(values.username)) return fail('Sign-in name: 3 to 40 letters, numbers, dots, dashes or underscores.');
    if (password.length < 8) return fail('Password needs at least 8 characters.');
    if (password.length > 200) return fail('That password is too long.');
    if (!dates.isTimeZone(values.timezone)) values.timezone = config.defaultTimezone;
    if (await Household.exists({ username: values.username })) return fail('That sign-in name is taken.');

    let house;
    try {
        house = await Household.create({ name: values.name, username: values.username, passwordHash: await bcrypt.hash(password, 12), timezone: values.timezone });
    } catch (err) {
        if (err && err.code === 11000) return fail('That sign-in name is taken.');
        throw err;
    }
    await signIn(req, house);
    res.redirect('/');
});

router.post('/signout', async (req, res) => {
    await new Promise((resolve) => req.session.destroy(() => resolve()));
    res.clearCookie('connect.sid');
    res.redirect('/signin');
});

module.exports = router;
