const mongoose = require('mongoose');

// "This was done." One per chore, person and day. The chore's name and the points are copied in, so history and the
// point count survive the chore being renamed or deleted.
//   slot  the person's id, or 'any' for a chore anyone can do (only one person gets it done per day)
// The unique index is what stops a double tap, or two phones at once, from counting a chore twice.
const completionSchema = new mongoose.Schema({
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true, index: true },
    chore: { type: mongoose.Schema.Types.ObjectId, required: true },
    choreName: { type: String, required: true },
    person: { type: mongoose.Schema.Types.ObjectId, ref: 'Person', required: true, index: true },
    slot: { type: String, required: true },
    date: { type: String, required: true },
    points: { type: Number, required: true, min: 0 }
}, { timestamps: true });

completionSchema.index({ chore: 1, slot: 1, date: 1 }, { unique: true });
completionSchema.index({ household: 1, date: 1 });

module.exports = mongoose.model('Completion', completionSchema);
