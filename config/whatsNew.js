// Public, plain-language release notes shown at /whats-new. Newest first.
//
// This is the user-facing rewrite of RELEASE_NOTES (which is written for developers and stays the source of truth)
// — add an entry here whenever a release has something people would notice. Keep it a .js file: the Docker image's
// .dockerignore drops *.md, so a markdown file would not ship.
//
// `highlights`: short bullets for the top of each release.
// `notes`: optional fuller write-up, [{ title, text }] — plain text, no HTML.
module.exports = [
    {
        version: 'v0.1.0',
        highlights: [
            'Today shows everyone\'s chores. Tap one when it is done',
            'Chores can repeat on any days, happen once, or take turns between people',
            'Every chore earns stars. Spend them on prizes',
            'An optional grown-up PIN keeps kids from changing chores'
        ],
        notes: [
            {
                title: 'One sign-in for the whole house',
                text: 'Everyone shares the house sign-in. People are just names with a color, so kids never need a password. Open the app on any phone or tablet, sign in once, and it stays signed in.'
            },
            {
                title: 'Grown-up PIN',
                text: 'Set a PIN in Settings and adding or changing chores, people and prizes (and spending stars) asks for it first. Checking chores off never does. Forgot the PIN? The house password gets you in.'
            }
        ]
    }
];
