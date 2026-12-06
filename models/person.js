const mongoose = require('mongoose');
const colors = require('../config/colors');

// A person in the house. Grown-ups are the house's administrators: they are told when a reward is claimed (by email,
// if they gave one). Anyone can be one; a house can have several.
const personSchema = new mongoose.Schema({
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    color: { type: String, enum: colors, default: 'blue' },
    // This person's own look; '' means "like the house".
    mode: { type: String, enum: ['', 'light', 'dark'], default: '' },
    accent: { type: String, default: '' },
    // A picture (a small square, uploaded from the Profile page). The bytes are never read with the person: see avatarUrl().
    avatar: { mime: { type: String, default: '' }, data: { type: String, default: '' }, v: { type: Number, default: 0 } },
    // What this person wants to hear about. In-app messages (the inbox on Profile) always arrive for what is switched on;
    // `email` adds an email too. `lead` is how many hours before a chore is due the reminder comes.
    notify: {
        changes: { type: Boolean, default: false },
        dueSoon: { type: Boolean, default: false },
        overdue: { type: Boolean, default: false },
        requests: { type: Boolean, default: true },
        email: { type: Boolean, default: false },
        lead: { type: Number, default: 2, min: 1, max: 12 }
    },
    grownUp: { type: Boolean, default: false },
    email: { type: String, default: '', trim: true, lowercase: true, maxlength: 120 },
    // Order on the Today board; new people go last.
    position: { type: Number, default: 0 }
}, { timestamps: true });

module.exports = mongoose.model('Person', personSchema);
