const mongoose = require('mongoose');

const prizeSchema = new mongoose.Schema({
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    cost: { type: Number, required: true, min: 1, max: 100000 }
}, { timestamps: true });

module.exports = mongoose.model('Prize', prizeSchema);
