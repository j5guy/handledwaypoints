// "Mia Chen" -> "MC", "sam" -> "S"
function initials(name) {
    const words = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    const first = Array.from(words[0])[0];
    const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : '';
    return (first + last).toUpperCase();
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// What goes inside a round avatar: their picture if they have one, else their initials. `person.avatar` is a URL or ''.
function face(person) {
    if (person && person.avatar) return `<img class="avatar-img" src="${escapeHtml(person.avatar)}" alt="" width="40" height="40">`;
    return escapeHtml(initials(person ? person.name : ''));
}

// The URL of a person's picture ('' when none); `v` changes when they upload a new one, so it is not served stale.
const avatarUrl = (p) => (p && p.avatar && p.avatar.mime ? `/avatar/${p._id || p.id}?v=${p.avatar.v || 0}` : '');

module.exports = { initials, face, avatarUrl };
