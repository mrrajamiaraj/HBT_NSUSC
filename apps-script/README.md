# Connect the Google Sheet (live results)

The website reads live scores from the tournament registration spreadsheet through a small Google Apps Script.
The script adds three tabs to the spreadsheet: **HBT Matches** and **HBT Teams**, which feed the website, and **HBT Log**, a private record of every change. Only the first two are ever sent to the website, and only their result and player-name columns.
Phone numbers, NSU IDs, pictures and payment details in the form responses stay private.

## Set it up (about 3 minutes)

1. Open the spreadsheet **Hustlers Badminton Tournament 2026 Registration (Responses)**.
2. Go to **Extensions > Apps Script**.
3. Delete everything in `Code.gs`, paste in `apps-script/Code.gs` from this repository, and press **Save**.
4. Click **Project Settings** (the gear icon), scroll to **Script Properties**, click **Add script property**,
   enter `ADMIN_PASSWORD` as the property and your organiser password as the value, then **Save script properties**.
   Until this is set, the organiser panel refuses every change.
5. Click **Deploy > New deployment**. Choose the type **Web app**, then set:
   - **Execute as:** Me
   - **Who has access:** Anyone
6. Click **Deploy**, then **Authorize access** and allow it with your Google account.
7. Copy the **Web app URL** (it ends in `/exec`).
8. In this repository, open `assets/js/config.js` and paste the URL between the quotes of `API_URL`. Commit the change.

The first time the site loads, the script creates the two tabs and fills them with the 78 matches and 40 teams.

## Updating scores

- Use the **Admin** button at the top of the website. Sign in once; the site then uses a private session that lasts 6 hours from your last change, so the password is never sent again.
- Or type straight into the **HBT Matches** tab. The site picks up changes within about 20 seconds.
  - **Score:** `21-18` for one set, `21-18, 19-21, 21-15` for best of 3.
  - **Winner:** the winning team's name, exactly as written in the Team A or Team B column.
  - **Status:** `scheduled`, `live` or `done`.
- Knockout teams fill in by themselves when a group finishes or a match has a winner.
  To override, type the team names into **Team A** and **Team B** for that knockout match.
- Fix player names for any team in the **HBT Teams** tab.

## Updating the script

When `Code.gs` in this repository changes, the live web app keeps running the old code until you publish a new version:

1. In **Extensions > Apps Script**, replace everything in `Code.gs` with the new file and press **Save**.
2. Click **Deploy > Manage deployments**, select the web app, click the pencil (**Edit**), set **Version** to **New version**, then **Deploy**.

The web app URL stays the same, so the website needs no change.

## Safety features

- Wrong passwords: after 20 wrong attempts within 15 minutes, new sign-ins pause for 15 minutes. Organisers who are already signed in keep working.
- Only valid scores (`21-18`, or up to three sets), real team names and `scheduled` / `live` / `done` are accepted. Nothing typed on the website can become a spreadsheet formula.
- Every saved change, sign-in and sign-in pause is written to the **HBT Log** tab with the old and new values. Passwords and session tokens are never logged.

## Changing the password

Change the `ADMIN_PASSWORD` value in **Project Settings > Script Properties**. It takes effect straight away, with no redeploy. Change it after the tournament, and any time you think someone else has seen it.
