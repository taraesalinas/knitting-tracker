# Knitting Tracker

A phone-friendly web app for tracking knitting projects: where each work in progress stands,
how long is left, which tools are on which project, and photos along the way.

## What it does today

- **Projects** grouped by status (in progress, finishing, hibernating, planned, done, frogged).
- **Row counter and sections**: split a pattern into sections with row counts. Optional stitch
  counts for the first and last row weight progress by stitches, so growing rows count for more.
- **Timer and time log**: time a knitting session or add minutes by hand.
- **Time remaining**: worked out from your own pace on that project, plus minutes you set for
  unfinished finishing steps (blocking, seaming and so on).
- **Tools**: needles, hooks and notions, each with a home, a project it is in use on, or a borrower.
- **Photos** per project, scaled down on the device before they are stored.
- **Ravelry import** (More tab): copies your pattern library, queue, stash and projects from Ravelry.
  It only reads; nothing is written back. Re-syncing refreshes patterns and yarn and adds new
  projects, leaving projects already in the app untouched.
- **Yarn** and **Patterns** tabs: searchable lists from Ravelry. Start a project from a pattern, and
  assign stash yarn to a project.
- **Backup**: download everything as one file and restore it on another device.

Everything is stored in the browser on the device (IndexedDB). There is no server and no sync yet.

### Connecting Ravelry

Create an app at ravelry.com/pro/developer with **Basic Auth: personal** credentials (the read-only
type cannot see your own library or stash). Enter your Ravelry username and the two keys on the More
tab. The keys are kept in that browser only and are never part of the repository or a backup.

## Not built yet

- Importing the Ravelry needle inventory into Tools.
- "Will I run out of yarn" estimates.
- Syncing between devices.

## Running it

    npm install
    npm run dev      # local development
    npm test         # unit tests for the estimate maths
    npm run build    # production build in dist/
