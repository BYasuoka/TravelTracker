# TravelTracker

TravelTracker is a static personal web app for tracking multi-state work travel and estimating state-by-state gross income for quarterly tax planning.

## Why this GitHub Pages design

GitHub Pages is excellent for hosting a static site, but it should not hold a GitHub personal access token in browser code. Because of that, this project uses a **local-first + repo CSV sync** workflow:

1. The web app runs entirely as a static site.
2. Your working entries are stored in browser local storage while you use the app.
3. You can import/export CSV directly in the browser at any time.
4. When you want the repo copy updated, export the CSV and run the provided Python sync script.
5. The sync script validates the export and updates `data/travel-log.csv`, which becomes the canonical repo file you can commit, review quarterly, and share with a CPA.

This avoids fake persistence, avoids exposing secrets in client code, and still gives you a real repo-backed CSV audit trail over time.

## Project structure

```text
TravelTracker/
├── .nojekyll
├── index.html
├── assets/
│   ├── app.js
│   └── styles.css
├── data/
│   ├── travel-log.csv
│   └── travel-log.sample.csv
├── docs/
│   └── csv-schema.md
├── exports/
│   └── (generated when you export summaries locally)
└── scripts/
    ├── export_cpa_summary.py
    └── sync_repo_csv.py
```

## Features

- Daily work-log entries with state, customer, project, trip dates, work date, hours, rates, and notes
- Overtime entry using either:
  - base hourly rate + overtime multiplier
  - direct overtime hourly rate
- Automatic calculation of:
  - regular hours
  - overtime hours
  - daily gross pay
  - trip gross pay
  - total gross pay by state
  - quarterly totals by state
- Dashboard totals for:
  - estimated income by state
  - estimated income by quarter
  - total regular hours
  - total overtime hours
  - total gross pay
- Filters for state, quarter, customer, and date range
- Full entry table with edit, duplicate, and delete actions
- Quarterly CPA summary section
- CSV import and export
- Quick-add repeated daily entries across a date range
- Fresh installs start empty so the tracker is ready for real use right away

## CSV schema

Canonical schema reference: [docs/csv-schema.md](./docs/csv-schema.md)

Canonical repo file:

```text
data/travel-log.csv
```

Stable column order:

```text
entry_id,trip_id,state,customer,project_name,work_date,trip_start_date,trip_end_date,hours_worked,regular_hours,overtime_hours,regular_rate,overtime_rate,gross_pay,quarter,year,notes,created_at,updated_at
```

## Run locally

Because this is a static site, you can serve it with Python:

```bash
cd TravelTracker
python3 -m http.server 4173
```

Then open:

```text
http://localhost:4173
```

On first load, the app reads `data/travel-log.csv`. If that file only has headers, the app starts empty.

## Day-to-day workflow

1. Open the app locally or through GitHub Pages.
2. Add or edit entries in the browser.
3. Use the dashboard and filters to review quarter/state totals.
4. Export the full CSV when you want to preserve or sync your latest data.

## Sync the repo CSV

After exporting from the app, run:

```bash
python3 scripts/sync_repo_csv.py --input /path/to/travel-log-export.csv
```

What this does:

- validates the CSV columns and required fields
- normalizes numeric fields to two decimals
- merges rows into `data/travel-log.csv` by `entry_id`
- keeps the canonical repo CSV sorted by work date and trip

If you want to completely replace the repo CSV with the export:

```bash
python3 scripts/sync_repo_csv.py --input /path/to/travel-log-export.csv --mode replace
```

Once synced:

```bash
git add data/travel-log.csv
git commit -m "Update travel log CSV"
git push
```

## Export a quarterly CPA summary from the repo CSV

```bash
python3 scripts/export_cpa_summary.py
```

Default output:

```text
exports/travel-log-quarterly-summary.csv
```

## Deploy to GitHub Pages

This repo is already structured for direct static hosting.

### Option 1: Project Pages from the repository root

1. Push this repo to GitHub.
2. In GitHub, open `Settings` -> `Pages`.
3. Set `Source` to `Deploy from a branch`.
4. Select your main branch and the `/ (root)` folder.
5. Save.

### Option 2: User or org Pages

If you later rename the repo to match a user/org Pages pattern, the same static files still work.

## GitHub setup notes

- The site itself does **not** require a GitHub token.
- To publish updates, you only need normal git access for your repo.
- If you have not connected this local repo to GitHub yet, you can:
  1. create an empty GitHub repo
  2. add it as a remote in VS Code or the terminal
  3. push `main`
  4. enable Pages in repo settings

## Important assumptions

- Regular vs overtime is based on a configurable **daily regular-hour threshold** in the app settings.
- This is intended for planning and recordkeeping, not as a substitute for payroll records or tax advice.
- State filing thresholds vary and change over time, so this version does not embed legal threshold logic.

## Suggested next setup step

If you want, the next step after reviewing the UI locally is wiring this local repo to a GitHub remote and turning on Pages.
