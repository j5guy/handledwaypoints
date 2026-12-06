// Small line icons, drawn with currentColor so they follow the text color. Used in views as <%- icon('today') %>.
const wrap = (body) =>
    `<svg class="icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

const icons = {
    today: wrap('<circle cx="5" cy="17" r="2"/><circle cx="12" cy="9" r="2"/><circle cx="19" cy="5" r="2.2"/><path d="M6.6 15.6l4-5M13.6 8l3.8-2"/>'),
    chores: wrap('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M3.5 6l1.2 1.2L6.8 5M3.5 12l1.2 1.2L6.8 11M3.5 18l1.2 1.2L6.8 17"/>'),
    stars: wrap('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
    people: wrap('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.2a3.2 3.2 0 010 5.6M18 14.4c2 .8 3.5 2.8 3.5 5.6"/>'),
    settings: wrap('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>'),
    lock: wrap('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>'),
    unlock: wrap('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 017.5-1.9"/>'),
    check: wrap('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    plus: wrap('<path d="M12 5v14M5 12h14"/>'),
    out: wrap('<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>')
};

function icon(name) {
    return icons[name] || '';
}

module.exports = { icon, names: Object.keys(icons) };
