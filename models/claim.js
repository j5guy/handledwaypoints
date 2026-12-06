const mongoose = require('mongoose');

// Stars spent on a prize. The name and cost are copied in so the record outlives the prize.
const claimSchema = new mongoose.Schema({
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true, index: true },
    person: { type: mongoose.Schema.Types.ObjectId, ref: 'Person', required: true, index: true },
    prizeName: { type: String, required: true },
    cost: { type: Number, required: true, min: 1 }
}, { timestamps: true });

module.exports = mongoose.model('Claim', claimSchema);
