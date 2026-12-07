// Calendar-day helpers. A "day" is a plain 'YYYY-MM-DD' string in the household's own time zone, so a chore done at
// 11pm still counts for that evening no matter where the server clock sits. No dependencies, so it is easy to test.

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isDayKey(value) {
    const m = KEY_RE.exec(String(value || ''));
    if (!m) return false;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

function toUtc(key) {
    const m = KEY_RE.exec(key);
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fromUtc(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

// 'YYYY-MM-DD' for an instant, as seen on the wall in `timeZone`. An unknown zone falls back to UTC.
function dayKey(date, timeZone) {
    let fmt;
    try {
        fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    } catch {
        fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
    }
    return fmt.format(date);
}

function isTimeZone(name) {
    try { new Intl.DateTimeFormat('en-US', { timeZone: String(name) }); return true; } catch { return false; }
}

// 0 = Sunday ... 6 = Saturday.
function weekday(key) { return new Date(toUtc(key)).getUTCDay(); }
function addDays(key, n) { return fromUtc(toUtc(key) + n * DAY_MS); }
function daysBetween(a, b) { return Math.round((toUtc(b) - toUtc(a)) / DAY_MS); }

// Weeks run Monday to Sunday.
function weekStart(key) { return addDays(key, -((weekday(key) + 6) % 7)); }

// The first day of the month `key` is in.
function monthStart(key) { return `${key.slice(0, 8)}01`; }

function parts(key) {
    const m = KEY_RE.exec(key);
    return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

// "Saturday, Dec 5"
function longDate(key) {
    const { m, d } = parts(key);
    return `${DAY_NAMES[weekday(key)]}, ${MONTH_SHORT[m - 1]} ${d}`;
}

// "Sat, Dec 5"
function shortDate(key) {
    const { m, d } = parts(key);
    return `${DAY_SHORT[weekday(key)]}, ${MONTH_SHORT[m - 1]} ${d}`;
}

// Minutes since midnight at `date` in a time zone (0 to 1439).
function minutesOfDay(date, timeZone) {
    let fmt;
    try { fmt = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); } catch { fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
    return Number(parts.hour) * 60 + Number(parts.minute);
}

// "20:00" -> "8:00 pm"
function clock(hhmm) {
    const [h, m] = String(hhmm).split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

module.exports = { minutesOfDay, clock, DAY_NAMES, DAY_SHORT, isDayKey, dayKey, isTimeZone, weekday, addDays, daysBetween, weekStart, monthStart, MONTH_NAMES, longDate, shortDate };
