const mongoose = require('mongoose');

// Points spent on a reward. The name and cost are copied in so the record outlives the reward.
//   status  'new' until a grown-up has handed it over ('given'). Points are taken when it is claimed, not when it is
//           given; undoing a claim gives them back.
const claimSchema = new mongoose.Schema({
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true, index: true },
    person: { type: mongoose.Schema.Types.ObjectId, ref: 'Person', required: true, index: true },
    rewardName: { type: String, required: true },
    cost: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ['new', 'given'], default: 'new' },
    givenAt: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('Claim', claimSchema);
