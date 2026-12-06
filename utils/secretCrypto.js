// Encrypts small secrets (the SMTP and directory passwords) at rest with a key derived from the session secret.
// Changing the session secret makes them unreadable: they decrypt to '' and must be typed in again.
const crypto = require('crypto');
const key = () => crypto.createHash('sha256').update('handled-secret:' + require('../config/secret').get()).digest();

exports.encrypt = (plain) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
    const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
    return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${enc.toString('base64')}`;
};

exports.decrypt = (blob) => {
    try {
        const [v, iv, tag, enc] = String(blob).split(':');
        if (v !== 'v1') return '';
        const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
        d.setAuthTag(Buffer.from(tag, 'base64'));
        return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8');
    } catch { return ''; }
};
