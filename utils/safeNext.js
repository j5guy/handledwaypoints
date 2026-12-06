// Only ever redirect to a path on this site: starts with one slash, no scheme, no second slash or backslash that a
// browser would read as another host, no control characters.
function safeNext(value, fallback = '/') {
    const s = String(value || '');
    if (!s.startsWith('/') || s.startsWith('//') || s.includes('\\') || /[\u0000-\u001f]/.test(s)) return fallback;
    return s;
}

module.exports = safeNext;
