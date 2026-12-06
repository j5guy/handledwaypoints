const mongoose = require('mongoose');
const Household = require('../models/household');
const Claim = require('../models/claim');
const Person = require('../models/person');
const { grownUpMinutes } = require('../config/config');
const safeNext = require('../utils/safeNext');

// Who is signed in (a house), and whether a grown-up has unlocked changes. Sets req.household and the view locals
// `canManage` (may change things right now) and `hasPin` (a PIN is set, so there is something to unlock).
async function loadHousehold(req, res, next) {
    req.household = null;
    req.person = null;
    res.locals.me = null;
    res.locals.household = null;
    res.locals.hasPin = false;
    res.locals.canManage = false;
    res.locals.waiting = 0;
    const id = req.session && req.session.householdId;
    if (id) {
        const house = await Household.findById(id).lean();
        if (house) {
            req.household = house;
            res.locals.household = house;
            res.locals.hasPin = !!house.pinHash;
            res.locals.canManage = canManage(req);
            // Who is using this device, if they said (Profile). Stale ids (a removed person) are forgotten.
            const pid = req.session.personId;
            if (pid) {
                const me = mongoose.isValidObjectId(pid) ? await Person.findOne({ _id: pid, household: house._id }).lean() : null;
                if (me) { req.person = me; res.locals.me = me; } else delete req.session.personId;
            }
            res.locals.waiting = await Claim.countDocuments({ household: house._id, status: 'new' });
        } else {
            delete req.session.householdId;
        }
    }
    next();
}

// With no PIN set everyone may change things; with one, only while it is unlocked.
function canManage(req) {
    if (!req.household) return false;
    if (!req.household.pinHash) return true;
    return Number(req.session && req.session.grownUntil) > Date.now();
}

function requireHousehold(req, res, next) {
    if (req.household) return next();
    return res.redirect('/signin');
}

// Guards anything that changes the house. Each use pushes the unlock window forward, so a grown-up who is busy
// adding chores is not asked again halfway through.
function requireGrownUp(req, res, next) {
    if (!req.household) return res.redirect('/signin');
    if (!canManage(req)) {
        const back = req.method === 'GET' ? req.originalUrl : refererPath(req);
        if (req.method !== 'GET') req.flash('error', 'Ask a grown-up to unlock first.');
        return res.redirect('/unlock?next=' + encodeURIComponent(safeNext(back)));
    }
    if (req.household.pinHash) req.session.grownUntil = Date.now() + grownUpMinutes * 60 * 1000;
    next();
}

function refererPath(req) {
    try {
        const ref = req.get('referer');
        if (!ref) return '/';
        const u = new URL(ref);
        return u.pathname + u.search;
    } catch {
        return '/';
    }
}

module.exports = { loadHousehold, requireHousehold, requireGrownUp, canManage };
