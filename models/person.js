const mongoose = require('mongoose');
const colors = require('../config/colors');

const personSchema = new mongoose.Schema({
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    color: { type: String, enum: colors, default: 'blue' },
    // Order on the Today board; new people go last.
    position: { type: Number, default: 0 }
}, { timestamps: true });

module.exports = mongoose.model('Person', personSchema);
