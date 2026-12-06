const mongoose = require('mongoose');
const { defaultTimezone } = require('../config/config');

// One house = one sign-in, shared by everyone who lives there. People inside it are profiles, not accounts, so kids
// need no password. An optional grown-up PIN keeps changes (chores, people, rewards) for the grown-ups.
const householdSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 60 },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, minlength: 3, maxlength: 40 },
    passwordHash: { type: String, required: true },
    timezone: { type: String, default: defaultTimezone },
    // 'ldap' houses sign in with a directory account and have no password here. `directoryUsers` are further directory
    // names that open the same house (a second parent).
    authSource: { type: String, enum: ['local', 'ldap'], default: 'local' },
    directoryUsers: [{ type: String }],
    // Optional, for password reset email.
    email: { type: String, default: '', trim: true, lowercase: true, maxlength: 120 },
    // A directory person who signed in when new people need approval waits as 'pending' until an administrator approves.
    status: { type: String, enum: ['active', 'pending'], default: 'active' },
    // Server administrator: may open Admin. The first house made is one.
    isAdmin: { type: Boolean, default: false },
    // This house's own look; '' means "use the server's".
    mode: { type: String, enum: ['', 'light', 'dark'], default: '' },
    accent: { type: String, default: '' },
    resetHash: { type: String, default: '' },
    resetExpires: { type: Date, default: null },
    pinHash: { type: String, default: '' },
    // Wrong-PIN counting lives on the house, not the session, so clearing cookies or using another phone does not
    // hand out fresh guesses.
    pinFails: { type: Number, default: 0 },
    pinLockUntil: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('Household', householdSchema);
