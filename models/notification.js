const mongoose = require('mongoose');

// One message for one person, shown in the inbox on their Profile (and emailed if they asked). `key` stops the same
// reminder being sent twice: it is unique per person, and left out for messages that may repeat.
const notificationSchema = new mongoose.Schema({
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true, index: true },
    person: { type: mongoose.Schema.Types.ObjectId, ref: 'Person', required: true },
    kind: { type: String, required: true },
    text: { type: String, required: true, maxlength: 300 },
    link: { type: String, default: '' },
    key: { type: String },
    read: { type: Boolean, default: false }
}, { timestamps: true });

notificationSchema.index({ person: 1, read: 1, createdAt: -1 });
notificationSchema.index({ person: 1, key: 1 }, { unique: true, partialFilterExpression: { key: { $type: 'string' } } });

module.exports = mongoose.model('Notification', notificationSchema);
