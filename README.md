# kiosko-plugin-calendar

Meetings from published ICS calendars (Outlook/Teams, Google…): a countdown to the next one, the agenda of the next days and how full your week is. And the days that aren't meetings: the next birthdays with the age each one turns, and your country's public holidays with the bridges they make.

A plugin for [Kiosko](https://github.com/kiosko-lcd/kiosko), the widget mosaic for small USB LCD panels.

![Next meeting](docs/next.png)

## Install

In Kiosko, **Plugins → Install from npm** → `kiosko-plugin-calendar`, then restart Kiosko. Or from a terminal:

```sh
npm install --prefix ~/.config/kiosko/plugins kiosko-plugin-calendar
```

(macOS: `~/Library/Application Support/Kiosko/plugins`, Windows: `%APPDATA%\Kiosko\plugins`.)

## Requirements

- The ICS address of a published calendar (Outlook: *Settings → Calendar → Shared calendars → Publish*; Google: *Secret address in iCal format*). Treat it as a password.
- For birthdays: your contacts as a vCard file or address, a birthday calendar (ICS), or names and dates typed in.
- For holidays: nothing; no key nor account.

## What it does on your machine

- **Internet**: the calendar and contacts addresses you set in its options, and `nagerholidays.com` for the holidays (once a week per country and year, only while a holidays card is on a screen).
- **Files**: reads the contacts or calendar files you pick for the birthdays, again only when they change.
- **Disk**: keeps a copy of what it read in its data folder, so a card still has something to show offline.

## Widgets

### Next meeting — `calendar/next`

A big countdown to your next meeting. Its colour climbs the semaphore as it nears, and it takes the tile over when it’s about to start.

![Next meeting](docs/next.png)

Uses: `calendar/events`.

| Option | Type | Default | |
|---|---|---|---|
| `showTitle` | boolean | `true` | Show the title. Off: only the time and the countdown. Private meetings never show it. |
| `showAttendees` | boolean | `true` | Show who attends. With the title. Outlook’s published calendars don’t carry them. |
| `greyMs` | duration (ms) | `7200000` | Awake from (before it starts). Further away it is drawn dim and lets the panel sleep. |
| `readyMs` | duration (ms) | `1800000` | Info colour from (before it starts) |
| `warnMs` | duration (ms) | `600000` | Warning colour from (before it starts). Also when, back to back, the next meeting replaces the one under way. |
| `alertMs` | duration (ms) | `180000` | Alert from (before it starts). From here until it ends, it takes its tile over. |
| `hideTentative` | boolean | `false` | Skip tentative meetings. Invitations not accepted yet. |
| `calendars` | list | `[]` | Calendars. Empty: all. Names as each calendar calls itself (Work, Holidays…), comma-separated; * matches anything, a leading ! leaves out. |

### Agenda — `calendar/agenda`

The meetings left today and those of the next days: the one under way highlighted, the next one with its countdown.

![Agenda](docs/agenda.png)

Uses: `calendar/events`.

| Option | Type | Default | |
|---|---|---|---|
| `days` | number | `2` | Days. Today included: 1 is only today, 2 today and tomorrow. The source must look as many days ahead, minus one. |
| `showTitle` | boolean | `true` | Show the titles. Off: "Meeting" instead, for a screen others see. Private meetings never show theirs. |
| `rows` | number | `0` | Rows. 0 = as many as fit. A number shows that many, in rows of a readable size (fewer when the tile is too small for them); the rest are counted in "+N more". |
| `calendars` | list | `[]` | Calendars. Empty: all. Names as each calendar calls itself (Work, Holidays…), comma-separated; * matches anything, a leading ! leaves out. |
| `greyMs` | duration (ms) | `7200000` | Awake from (before it starts). With no meeting this close, it lets the panel sleep. |
| `warnMs` | duration (ms) | `600000` | Warning colour from (before it starts). From here the card takes its tile over. |
| `alertMs` | duration (ms) | `180000` | Alert colour from (before it starts) |
| `holdMs` | duration (ms) | `600000` | Keep the tile after a start. Once you know where you are, the tile goes back to its rotation. |

### Your week in meetings — `calendar/week-load`

Meeting hours against free hours on each working day of the week, the busiest days in amber or red, the next free block long enough for deep work, and the week’s total.

![Your week in meetings](docs/week-load.png)

Uses: `calendar/events`.

| Option | Type | Default | |
|---|---|---|---|
| `days` | `week` \| `rest` \| `next5` | `"week"` | Days. The working days and hours of Settings → Work hours; holidays are days off. Once the week’s work is over, the whole week and its rest are the coming one. The source must look as many days ahead. |
| `blockMs` | duration (ms) | `7200000` | Free block to look for. The next stretch without meetings at least this long, within work hours: for deep work. |
| `warnPercent` | number | `50` | Amber from. Share of the day’s work hours in meetings. |
| `alertPercent` | number | `75` | Red from. Share of the day’s work hours in meetings. |
| `hideTentative` | boolean | `false` | Don’t count tentative meetings. Invitations not accepted yet. All-day events and those marked free never count. |
| `calendars` | list | `[]` | Calendars. Empty: all. Names as each calendar calls itself (Work, Holidays…), comma-separated; * matches anything, a leading ! leaves out. |

Meeting time is the time inside each day's work hours (Kiosko → Settings → Work hours) taken by at least one meeting: two meetings at the same hour count once; all-day events, events marked free and declined meetings (Outlook keeps them as free, or drops them) don't count; holidays are days off. Each day is a strip of its work hours on a common time axis, with its meetings filled in and the next free block outlined.

### Birthdays — `calendar/birthdays`

The next birthdays and the age each one turns, from your contacts or a birthday calendar: today’s big and in green. Out of the rotation while there are none coming.

![Birthdays](docs/birthdays.png)

Uses: `calendar/birthdays`.

| Option | Type | Default | |
|---|---|---|---|
| `days` | number | `30` | Days ahead. Birthdays further away are not shown; with none in these days, the card passes its turn. |
| `showAge` | boolean | `true` | Show the age. When the year of birth is known. |
| `showSurnames` | boolean | `true` | Show surnames. Off: first names only, for a screen others see. |
| `rows` | number | `0` | Rows. 0 = as many as fit. A number shows that many, in rows of a readable size (fewer when the tile is too small for them); the rest are counted in "+N more". |

The age shows only when the year of birth is known: contacts often have the day and month alone, and then the row says the day only. Someone born on 29 February has their birthday on the 28th in other years. On the day, the card keeps the panel awake; the rest of the time it lets it sleep.

### Holidays — `calendar/holidays`

The next public holiday of your country and region, how long until it, the next bridge (the working day that, taken off, makes a long weekend) and the holidays after it.

![Holidays](docs/holidays.png)

Uses: `calendar/holidays`.

| Option | Type | Default | |
|---|---|---|---|
| `days` | number | `120` | Days ahead. With no holiday in these days, the card passes its turn. |
| `showBridges` | boolean | `true` | Show the next bridge. By your working days in Settings → Work hours. |
| `bridgeDays` | number | `1` | Days to take, at most. 1: a bridge; 2: also two working days between holidays and the weekend. |
| `showOwn` | boolean | `true` | Include your days off. Those in Settings → Work hours (local holidays, say). |
| `rows` | number | `0` | Rows. 0 = as many as fit. A number shows that many, in rows of a readable size (fewer when the tile is too small for them); the rest are counted in "+N more". |

Bridges are worked out on your machine from the holidays, your working days and your own days off (Kiosko → Settings → Work hours): a bridge is a working day or two that, taken off, join a holiday to a weekend or to another holiday. Your own days off (the local holiday of your town, a day you took) count as holidays, here and for the bridges. The card keeps the panel awake on a holiday, on the day before one, and on the day before a bridge.

## Data sources

### Calendar meetings — `calendar/events`

Meetings of this week and the next days from one or more published calendars (ICS). Free and focus-time events are left out, and all-day ones unless you ask for them. Read every 5 min while a widget uses it. Options are set once in Kiosko → Settings → Data sources.

| Option | Type | Default | |
|---|---|---|---|
| `urls` | list | `[]` | Calendars (ICS addresses). The secret address of a published calendar (Outlook on the web: Settings → Calendar → Shared calendars → Publish a calendar → ICS). Anyone with it can read your agenda: treat it like a password. |
| `ignore` | list | `["focus time","tiempo de concentración"]` | Ignore titles containing. Busy blocks that are not meetings, like focus time. Case and accents don’t matter. |
| `horizonDays` | number | `6` | Days ahead. Besides today. The agenda shows as many days as this plus one, at most. |
| `includeAllDay` | boolean | `false` | Include all-day events. Holidays, trips, on-call days: listed at the top of their day in the agenda. They never count as the next meeting. |

### Birthdays — `calendar/birthdays`

Birthdays from your contacts (a vCard file or address: Google Contacts, iCloud, Outlook, Nextcloud, your phone), from a birthday calendar (ICS) or typed in, with the year of birth when known. Read every 6 hours while a card uses it; files only when they change.

| Option | Type | Default | |
|---|---|---|---|
| `files` | list | `[]` | Contacts or calendar files. A .vcf exported from Google Contacts, iCloud, Outlook or your phone, or an .ics. Read again only when it changes. |
| `addresses` | list | `[]` | Contacts or calendar addresses. A vCard or ICS address, such as Nextcloud’s export (https://user:app-password@…/contacts?export) or a published birthday calendar. Anyone with it reads your contacts: treat it like a password. |
| `people` | map | `{}` | Birthdays typed in. 1985-04-12, or 04-12 without the year. |
| `showAgeFromFirstYear` | boolean | `true` | Calendars: the first year is the year of birth. For yearly events that start on the day of birth, as calendars made from contacts do. Turn it off if yours started the year you typed them in. |

- **vCard** (3.0, 4.0 and Android's 2.1): the `BDAY` of each contact, with or without the year (`--0412`), Apple's placeholder year left out (`X-APPLE-OMIT-YEAR`). Exports of Google Contacts, iCloud, Outlook, Evolution, Android and Nextcloud read the same.
- **Birthday calendars** (ICS): one yearly event per person. The name comes out of the title (`🎂 Ana García (1986)`, `Alex's birthday`, `Cumpleaños de Luis`, `Geburtstag von Jonas`, `王芳的生日`…) and the year from the title, from Nextcloud's own field, or from the first year of the series (**showAgeFromFirstYear**). Nextcloud's «Contact birthdays» also holds wedding anniversaries (`💍 Ana García (2015)`) and deaths (`Death of …`): only its birthdays count (its `X-NEXTCLOUD-BC-FIELD-TYPE`), and an «Aniversario» is never taken for a birthday.
- **Nextcloud**: the address book's export, with an app password (*Settings → Security → Devices & sessions → Create new app password*) in the address: `https://user:app-password@cloud.example.com/remote.php/dav/addressbooks/users/user/contacts?export`. The password travels as HTTP authentication and never shows in logs nor errors. Its «Contact birthdays» calendar works too (`…/calendars/user/contact_birthdays?export`).
- The same person in two lists (a file and an address, say) shows once.
- **Size and what is kept**: a file or an address is read up to 32 MB (past that, the address keeps its last copy and the log says why). Pictures are never parsed, and the copy of an address kept for when it doesn't answer (in the cache folder: RAM on Linux) holds only names and dates, none of the contacts' phones, addresses, notes or pictures.

### Public holidays — `calendar/holidays`

Your country’s and your region’s public holidays, this year’s and the next’s, from [Nager.Date](https://nagerholidays.com) (no key). Asked once a week per country and year and kept on disk: if Nager.Date doesn't answer, the copy goes on; when it asks to wait, the plugin waits.

| Option | Type | Default | |
|---|---|---|---|
| `country` | string | `""` | Country. Its two-letter code (ES, DE, US…). Empty: the one of Kiosko’s language, if it names one (es-ES). |
| `region` | string | `""` | Region. Its ISO 3166-2 code, for the regional holidays: ES-MD (Madrid), DE-BY (Bavaria), US-CA… Empty: national ones only. Local holidays: add them in Settings → Work hours. |
| `types` | list | `["Public"]` | Kinds of holiday. Public holidays, unless you want others too. |
| `names` | map | `{}` | Your names for them. Nager.Date names them in English: give any of them a name in your language. |

- **Names in English.** Nager.Date's current API (v4) names the holidays in English only, so the cards show them so, in every language. Give them your own names under **names** (the list offers Nager.Date's names to pick from).
- **National and regional only.** Nager.Date has no local holidays (a town's patron saint): add them as days off in Kiosko → Settings → Work hours, and they count here, bridges included.
- **Coverage.** About two hundred countries. China's data gives the main day of each holiday, not the whole week off nor the weekends worked in exchange; Taiwan has none.
- **Terms.** Nager.Date is free for private and non-profit use; commercial use asks for an active [sponsorship](https://github.com/sponsors/nager) ([terms](https://nagerholidays.com/legal/termsofservice)). This plugin is not affiliated with Nager.Date.

### Several accounts

One source already reads up to ten calendars and merges them, and each card can keep some by name (**Calendars**): that is the simplest way to see work and personal meetings together, and the right one for the countdown, which should see the personal appointment that clashes with work.

To keep them apart instead, Kiosko 0.2.12 and later give the source **profiles**: named configurations, each with its own addresses and options, say «Work» with the Outlook calendar and «Personal» with the family and holiday ones, its own days ahead and ignored titles. Each profile is read on its own and keeps its own copies on disk, and each card picks its profile in the inspector (**Source profile**; **New profile…** makes one from the tile), where the Calendars filter lists that profile's calendars. A screen others see can then show the work agenda alone, with no filter to get wrong. Settings → Data sources shows the profiles as tabs. A card with no profile reads the source's own options, as before; with older Kiosko versions there is one set of calendars.

## Development

```sh
npm install
npm test          # node:test
npm run check     # TypeScript
npm run build     # dist/index.js, what Kiosko loads
```

To try it in a running Kiosko without publishing: `kiosko plugins link .` and restart Kiosko.

Working on Kiosko and its plugins together: clone them side by side
(`kiosko/` and `kiosko-plugins/kiosko-plugin-calendar/`) and run `npm install` in
`kiosko/`; its workspaces link every plugin found in `../kiosko-plugins`.

## License

MIT
