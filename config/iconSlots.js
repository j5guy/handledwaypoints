// The places an icon appears that an administrator may change (Admin > Icons). `default` is used until one is picked.
const { pickable } = require('../utils/icons');

const slots = {
    today: { label: 'Today tab', default: 'today' },
    chores: { label: 'Chores tab', default: 'chores' },
    points: { label: 'Points tab', default: 'points' },
    people: { label: 'People tab', default: 'people' },
    profile: { label: 'Profile (top bar)', default: 'user' },
    theme: { label: 'Light / dark button', default: 'sun' },
    admin: { label: 'Admin (top bar)', default: 'shield' },
    settings: { label: 'Settings', default: 'cog' }
};

// The icon name a slot uses given what the site saved. Anything not in the pick list falls back to the default.
function choose(saved, slot) {
    const s = slots[slot];
    const v = saved && saved[slot];
    return v && pickable.includes(v) ? v : s.default;
}

module.exports = { slots, choose };
