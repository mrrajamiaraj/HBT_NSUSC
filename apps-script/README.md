# Connect the Google Sheet (live results)

The website reads live scores from the tournament registration spreadsheet through a small Google Apps Script.
The script adds two tabs to the spreadsheet, **HBT Matches** and **HBT Teams**, and only those tabs are ever sent to the website.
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

- Use the **Organiser login** link at the bottom of the website, or go to `#/admin`.
- Or type straight into the **HBT Matches** tab. The site picks up changes within about 20 seconds.
  - **Score:** `21-18` for one set, `21-18, 19-21, 21-15` for best of 3.
  - **Winner:** the winning team's name, exactly as written in the Team A or Team B column.
  - **Status:** `scheduled`, `live` or `done`.
- Knockout teams fill in by themselves when a group finishes or a match has a winner.
  To override, type the team names into **Team A** and **Team B** for that knockout match.
- Fix player names for any team in the **HBT Teams** tab.

## Changing the password

Change the `ADMIN_PASSWORD` value in **Project Settings > Script Properties**. It takes effect straight away, with no redeploy.
