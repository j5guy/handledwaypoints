// Time zones for the house picker: a short list of the usual ones first, then every other zone the server knows.
const COMMON = [
    'America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage',
    'Pacific/Honolulu', 'America/Toronto', 'America/Vancouver', 'America/Mexico_City', 'America/Sao_Paulo',
    'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo',
    'Australia/Sydney', 'Pacific/Auckland', 'UTC'
];

function all() {
    let known = [];
    try { known = Intl.supportedValuesOf('timeZone'); } catch { /* very old runtime: only the common list */ }
    if (!known.includes('UTC')) known = [...known, 'UTC'];
    return known;
}

// { common: [...], other: [...] }, both in display order, no zone twice.
function groups() {
    const known = all();
    const common = COMMON.filter((z) => known.includes(z));
    const other = known.filter((z) => !common.includes(z));
    return { common, other: other.length || common.length ? other : [] };
}

module.exports = { COMMON, all, groups };
