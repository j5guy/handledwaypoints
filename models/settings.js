const mongoose = require('mongoose');

// One document (_id 'site') holding every setting an administrator can change. Everything here has a control on an
// Admin page. `smtp` and `ldap` hold secrets (encrypted) and are never given to a page: services/settings.js drops them
// from the cached copy that views see.
const settingsSchema = new mongoose.Schema({
    _id: { type: String, default: 'site' },
    siteName: { type: String, default: 'Handled Waypoints', maxlength: 40 },
    tagline: { type: String, default: 'Chores for the whole house', maxlength: 80 },
    accent: { type: String, default: 'lime' },
    // Which icon each slot uses (config/iconSlots.js); a missing key means the slot's default.
    icons: { type: Object, default: {} },
    // An uploaded logo (a data URL's parts). Never given to pages: services/settings.js reduces it to a URL.
    logo: { mime: { type: String, default: '' }, data: { type: String, default: '' }, v: { type: Number, default: 0 } },
    mode: { type: String, enum: ['system', 'light', 'dark'], default: 'system' },
    signupsOpen: { type: Boolean, default: true },
    defaultTimezone: { type: String, default: '' },
    // The address people reach the site at, used in emailed links. Without it (or PUBLIC_URL) no link is ever emailed:
    // a link built from the request's Host header could be pointed at someone else's server.
    publicUrl: { type: String, default: '', maxlength: 200 },
    smtp: {
        host: { type: String, default: '' },
        port: { type: Number, default: 587 },
        secure: { type: Boolean, default: false },
        user: { type: String, default: '' },
        passEnc: { type: String, default: '' },
        from: { type: String, default: '' }
    },
    ldap: {
        enabled: { type: Boolean, default: false },
        url: { type: String, default: '' },
        startTLS: { type: Boolean, default: false },
        verifyCertificate: { type: Boolean, default: true },
        bindDN: { type: String, default: '' },
        bindPasswordEnc: { type: String, default: '' },
        searchBase: { type: String, default: '' },
        searchFilter: { type: String, default: '(uid={{username}})' },
        usernameAttribute: { type: String, default: 'uid' },
        nameAttribute: { type: String, default: 'cn' },
        emailAttribute: { type: String, default: 'mail' },
        autoCreate: { type: Boolean, default: true },
        defaultHouse: { type: String, default: '' },
        approval: { type: Boolean, default: false },
        autoGroup: { type: String, default: '' },
        requiredGroup: { type: String, default: '' },
        adminGroup: { type: String, default: '' }
    }
}, { timestamps: true });

settingsSchema.statics.get = async function () {
    return this.findOneAndUpdate({ _id: 'site' }, { $setOnInsert: { _id: 'site' } }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
};

module.exports = mongoose.model('Settings', settingsSchema);
