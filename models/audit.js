const mongoose = require('mongoose');

// What administrators changed, and notable sign-in events, newest first on Admin > Log.
const auditSchema = new mongoose.Schema({
    by: { type: String, default: '' },        // sign-in name of the house that did it ('' for the server itself)
    action: { type: String, required: true }, // e.g. 'ldap.update', 'house.delete'
    target: { type: String, default: '' },
    detail: { type: String, default: '', maxlength: 300 }
}, { timestamps: { createdAt: 'at', updatedAt: false } });

auditSchema.index({ at: -1 });

module.exports = mongoose.model('Audit', auditSchema);
