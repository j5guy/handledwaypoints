const mongoose = require('mongoose');

// A person who signs in with the directory (LDAP / Active Directory). The directory owns the password; this record says
// which house they belong to, what they are called, and whether an administrator still has to approve them.
//   house   the house they open when they sign in (a shared house, or one made just for them)
//   person  their profile inside that house, so the app knows who is using the device
const directoryUserSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    displayName: { type: String, default: '' },
    email: { type: String, default: '' },
    house: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', default: null, index: true },
    person: { type: mongoose.Schema.Types.ObjectId, ref: 'Person', default: null },
    status: { type: String, enum: ['active', 'pending'], default: 'active' },
    isAdmin: { type: Boolean, default: false },
    // An administrator changed the name or email here: the directory no longer overwrites them at sign-in.
    edited: { type: Boolean, default: false },
    lastSignIn: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('DirectoryUser', directoryUserSchema);
