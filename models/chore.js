const mongoose = require('mongoose');

// A chore says what, who and when. See services/schedule.js for how those turn into a day's board.
//   people   nobody picked = anyone (first to do it); several picked = each of them, or take turns (`mode`)
//   repeat   'days' = on the weekdays in `days` (all seven = every day); 'once' = on `date`, until it is done
//   startDate  the day the chore was made; turns count from here
//   points   what one completion earns
const choreSchema = new mongoose.Schema({
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    points: { type: Number, default: 1, min: 0, max: 100 },
    people: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Person' }],
    mode: { type: String, enum: ['each', 'turns'], default: 'each' },
    repeat: { type: String, enum: ['days', 'once'], default: 'days' },
    days: [{ type: Number, min: 0, max: 6 }],
    date: { type: String, default: '' },
    startDate: { type: String, required: true }
}, { timestamps: true });

module.exports = mongoose.model('Chore', choreSchema);
