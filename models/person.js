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
    grownUp: { type: Boolean, default: false },
    email: { type: String, default: '', trim: true, lowercase: true, maxlength: 120 },
    // Order on the Today board; new people go last.
    position: { type: Number, default: 0 }
}, { timestamps: true });

module.exports = mongoose.model('Person', personSchema);
