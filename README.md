# Hustlers Badminton Tournament 2026

The public website for the Hustlers Badminton Tournament 2026, organised by the NSU Games and Sports Club.
Monday 14 December 2026 at NSU Indoor Ground.

**Live site:** https://mrrajamiaraj.github.io/HBT_NSUSC/

## What's on it

- **Today:** what is on each of the three courts right now, what's coming up, and the day's key times.
- **Fixtures:** all 78 matches in order, filterable by segment and searchable by team.
- **Groups:** live tables for the 8 male and 2 female groups, with every group match.
- **Bracket:** the male and female knockout brackets, filled in automatically from group results and winners.
- **Teams:** all 40 teams with players, from the registration form.
- **Rules:** the official rules, word for word.
- **Organiser panel** (`#/admin`): password-protected score, status and bracket updates.

## How it works

A static site with no build step: plain HTML, CSS and JavaScript modules, hosted on GitHub Pages.

- `assets/js/data.js` holds the official schedule, groups, teams and rules, so the site works on its own.
- Live results come from the registration Google Sheet through a Google Apps Script web app
  (`apps-script/Code.gs`). See [apps-script/README.md](apps-script/README.md) to connect it.
- The admin password is checked inside the Apps Script, never in this repository.

## Run it locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.
