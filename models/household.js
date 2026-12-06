const mongoose = require('mongoose');
const { defaultTimezone } = require('../config/config');

// One house = one sign-in, shared by everyone who lives there. People inside it are profiles, not accounts, so kids
// need no password. An optional grown-up PIN keeps changes (chores, people, prizes) for the grown-ups.
const householdSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 60 },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, minlength: 3, maxlength: 40 },
    passwordHash: { type: String, required: true },
    timezone: { type: String, default: defaultTimezone },
    pinHash: { type: String, default: '' },
    // Wrong-PIN counting lives on the house, not the session, so clearing cookies or using another phone does not
    // hand out fresh guesses.
    pinFails: { type: Number, default: 0 },
    pinLockUntil: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('Household', householdSchema);
