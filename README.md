# Knitting Tracker

A phone-friendly web app for tracking knitting projects: where each work in progress stands,
how long is left, which tools are on which project, and photos along the way.

## What it does today

- **Projects** grouped by status (in progress, finishing, hibernating, planned, done, frogged).
- **Row counter and sections**: split a pattern into sections with row counts. Optional stitch
  counts for the first and last row weight progress by stitches, so growing rows count for more.
- **Pattern steps, repeats and charts**: each section can hold row-by-row instructions, a repeat count
  (for cable and lace repeats) and a colorwork or cable chart. The counter shows the instruction,
  repeat and chart line for the row you are on.
- **Pattern PDF kept with the project**: a PDF you pick is stored with the project, opens from there,
  and syncs to your other devices (up to 25 MB each).
- **Read a pattern PDF**: with your own Claude API key saved on the More tab, pick a pattern PDF on a
  project and Claude lays out its sections, steps, repeats, colors and charts for you to review and
  apply. The PDF is sent to Anthropic; each read is charged to your API account. Check the result
  against the pattern, charts especially.
- **Trace a colorwork chart from a picture**: in a section's chart editor, pick a screenshot of the
  chart. The app finds the grid, counts stitches and rows, and takes each square's printed color, on
  the device with no AI. You say which project color each chart color is. Small symbol charts (cables)
  can be read with Claude instead.
- **Colors**: name the colors a pattern calls for (MC, CC1…), pick how each looks and which yarn it is,
  and tag steps and chart squares with them.
- **Timer and time log**: time a knitting session or add minutes by hand.
- **Time remaining**: worked out from your own pace on that project, plus minutes you set for
  unfinished finishing steps (blocking, seaming and so on).
- **Tools**: needles, hooks and notions, each with a home, a project it is in use on, or a borrower.
- **Photos** per project, scaled down on the device before they are stored.
- **Ravelry import** (More tab): copies your pattern library, queue, stash and projects from Ravelry.
  It only reads; nothing is written back. Re-syncing refreshes patterns and yarn and adds new
  projects, leaving projects already in the app untouched.
- **Yarn** and **Patterns** tabs: searchable lists from Ravelry with photos. Yarn can be grouped by
  weight, color or fiber, on the tab and when choosing yarn for a project. Patterns can be grouped
  by type (hat, sweater, socks…), yarn weight or yardage. A new project starts by
  choosing a pattern from your library or queue, or with none.
- **Will the yarn last**: for each yarn on a project, enter how much you have and how much is left
  (in yards, or weigh the ball and type grams). The app projects use to the end from progress so far
  and flags yarn that is tight or likely to run out. Before you start, it compares what you have with
  the yardage the pattern calls for.
- **Sync between devices** (More tab): saves a copy of everything, photos included, to a private GitHub
  repository you own, and merges it with each device. It runs when the app opens and a few seconds
  after each change. For each record the most recent save wins.
- **Backup**: download everything as one file and restore it on another device.

Everything is stored in the browser on the device (IndexedDB). There is no server; sync uses a GitHub
repository as shared storage.

### Connecting Ravelry

Create an app at ravelry.com/pro/developer with **Basic Auth: personal** credentials (the read-only
type cannot see your own library or stash). Enter your Ravelry username and the two keys on the More
tab. The keys are kept in that browser only and are never part of the repository or a backup.

### Setting up sync

1. Create a private repository, for example `knitting-data`.
2. Create a fine-grained personal access token limited to that repository with
   **Contents: Read and write**.
3. On each device, enter the repository (`owner/name`) and the token on the More tab.

The token is kept in that browser only. The repository holds `data.json`, a `photos/` folder and a `files/` folder of pattern PDFs.

## Not built yet

- Downloading pattern PDFs from Ravelry inside the app. Ravelry refuses download links to personal API
  keys, so the app links to Ravelry's own download page and you pick the downloaded file.

- Importing the Ravelry needle inventory into Tools.

## Running it

    npm install
    npm run dev      # local development
    npm test         # unit tests for the estimate maths
    npm run build    # production build in dist/
