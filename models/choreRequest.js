const mongoose = require('mongoose');

// "Can we have this chore?" or "I want to do this one thing". A grown-up approves it (it becomes a chore) or denies it.
//   repeat 'once' (a single event on `date`) or 'days' (a regular chore, on `days`)
const choreRequestSchema = new mongoose.Schema({
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true, index: true },
    person: { type: mongoose.Schema.Types.ObjectId, ref: 'Person', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    note: { type: String, default: '', maxlength: 200 },
    repeat: { type: String, enum: ['once', 'days'], default: 'once' },
    date: { type: String, default: '' },
    days: [{ type: Number, min: 0, max: 6 }],
    status: { type: String, enum: ['pending', 'approved', 'denied'], default: 'pending' },
    reply: { type: String, default: '', maxlength: 200 },
    decidedBy: { type: String, default: '' },
    decidedAt: { type: Date, default: null },
    chore: { type: mongoose.Schema.Types.ObjectId, default: null }
}, { timestamps: true });

choreRequestSchema.index({ household: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('ChoreRequest', choreRequestSchema);
