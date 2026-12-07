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
        version: 'v0.7.1',
        highlights: ['Behind-the-scenes release setup; nothing changes in how you use Handled']
    },
    {
        version: 'v0.7.0',
        highlights: [
            'History: a calendar and a list of what you did, with chores coming up',
            'Tap a day for the details of each chore',
            'Administrators get Reports, with a spreadsheet download'
        ]
    },
    {
        version: 'v0.6.0',
        highlights: [
            'Chores can repeat daily, on certain days, weekly or monthly',
            'Choose whether each person does a chore once, or once for the whole house',
            'Monthly chores can be set to certain days of the month, or any day',
            'Any number of points, not just the standard ones'
        ]
    },
    {
        version: 'v0.5.3',
        highlights: ['Directory users is now a table, with Edit opening a pop-up']
    },
    {
        version: 'v0.5.2',
        highlights: ['Directory people always have a profile, and administrators can edit their name, email and admin setting']
    },
    {
        version: 'v0.5.1',
        highlights: ['Fuller help pages for people and for administrators']
    },
    {
        version: 'v0.5.0',
        highlights: [
            'Pictures: everyone can have an avatar, and keeps the name they choose',
            'Choose what you are told: chores added, changed or removed, almost due, overdue',
            'Ask for a chore, or a one-off, and a grown-up says yes or no',
            'Chores can have a Due by time'
        ],
        notes: [
            {
                title: 'Requests',
                text: 'Chores, then Requests. Anyone with a profile can ask. Grown-ups can add the chore with one tap, change it first, or say not now. You are told the answer.'
            },
            {
                title: 'Messages',
                text: 'Your profile has a Tell me when section and a Messages list. Add your email and switch on Also email me to get them in your inbox as well.'
            }
        ]
    },
    {
        version: 'v0.4.0',
        highlights: [
            'People who sign in with the directory join a house your administrator picks, instead of each getting their own',
            'Each one gets their own profile in that house, and the app knows who they are',
            'Administrators can see everyone who signs in with the directory, and move or remove them'
        ],
        notes: [
            {
                title: 'Directory users',
                text: 'Admin, Directory users lists everyone who has signed in with the directory, which house they open, and who is waiting for approval. People are still how kids and anyone without an account are kept: they have no sign-in, so that page stays.'
            }
        ]
    },
    {
        version: 'v0.3.0',
        highlights: [
            'Everyone has a profile: pick who you are on a device, then set your own color and light or dark',
            'The sun at the top now switches light and dark. Settings moved into your profile',
            'Administrators can choose every icon and upload a logo',
            'People who sign in with the directory can wait for approval, or sign up straight away'
        ],
        notes: [
            {
                title: 'Profiles',
                text: 'Tap the person icon at the top. The first time, pick your name; after that you can change your name, color and email, and choose your own light or dark and accent color. House settings, Admin and Sign out are on the same page.'
            },
            {
                title: 'Directory sign-up',
                text: 'Administrators can let anyone in the directory (or in one group) sign up without approval, or require approval for everyone else. People waiting show up under Admin, Houses, and administrators with an email address are told.'
            }
        ]
    },
    {
        version: 'v0.2.0',
        highlights: [
            'Stars are now points, and points buy rewards. Tap your face to claim one',
            'Grown-ups are told when a reward is claimed, in the app and by email',
            'Made for phones first, and still fine on a desktop browser',
            'Admin: your own name, color and light or dark, plus email, sign-in with a directory, and houses'
        ],
        notes: [
            {
                title: 'Points and rewards',
                text: 'Chores earn 1, 2, 3, 5 or 10 points. Grown-ups set rewards with a price. Anyone can claim one they can afford: the points are taken and the grown-ups are told. When it has been handed over, a grown-up taps Given. Your old stars and prizes carry over as points and rewards.'
            },
            {
                title: 'Grown-ups',
                text: 'In People, tick Grown-up on whoever is one and add an email if they want to be emailed about claims.'
            },
            {
                title: 'Your own look',
                text: 'Administrators can set the name, tagline, color and light or dark for the whole site. Every house can pick its own color and light or dark in Settings.'
            }
        ]
    },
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
