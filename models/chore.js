const mongoose = require('mongoose');

// A chore says what, who and when. See services/schedule.js for how those turn into a day's board.
//   people   nobody picked = anyone (first to do it); several picked = each of them, or take turns (`mode`)
//   repeat   'days' = on the weekdays in `days` (all seven = every day); 'once' = on `date`, until it is done
//   startDate  the day the chore was made; turns count from here
//   points   what one completion earns (or the most, when pointsMode is 'custom')
const choreSchema = new mongoose.Schema({
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    // When it is due, as HH:MM in the house's time zone. Blank means the end of the day (see services/reminders.js).
    dueTime: { type: String, default: '', match: /^([01]\d|2[0-3]):[0-5]\d$|^$/ },
    points: { type: Number, default: 1, min: 0, max: 100 },
    // 'fixed': every completion earns `points`. 'custom': whoever does it says how many (0 up to `points`).
    pointsMode: { type: String, enum: ['fixed', 'custom'], default: 'fixed' },
    // How often one person can do it: 'day' = on each of its days; 'week' / 'month' = once in that week (Monday to
    // Sunday) or calendar month, on whichever of its days they get to it. A "just once" chore is done once, ever.
    // 'person': each person it is for does it (once per period each). 'house': one person doing it covers everyone.
    scope: { type: String, enum: ['person', 'house'], default: 'person' },
    limit: { type: String, enum: ['day', 'week', 'month'], default: 'day' },
    people: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Person' }],
    mode: { type: String, enum: ['each', 'turns'], default: 'each' },
    repeat: { type: String, enum: ['days', 'once'], default: 'days' },
    days: [{ type: Number, min: 0, max: 6 }],
    date: { type: String, default: '' },
    startDate: { type: String, required: true }
}, { timestamps: true });

module.exports = mongoose.model('Chore', choreSchema);
