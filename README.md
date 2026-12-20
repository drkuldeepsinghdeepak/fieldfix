# FieldFix: from field-visit notes to closed gaps

**Codegeist 2026 · Category: Apps for Specialized Industries (public health) · Bonus: Best Agents (Rovo)**

Programme managers who supervise hospitals find the same gaps visit after visit:
no anaesthetist, an expired blood storage licence, a broken OT table. The findings
sit in a Word report or a WhatsApp message, and nobody tracks whether they were
fixed. FieldFix turns visit notes into owned, time-bound Jira actions, chases what
is overdue, and drafts the next district report in Confluence, all from one
conversation with a Rovo agent.

## What it does

| Piece | Forge module | What it does |
| --- | --- | --- |
| FieldFix agent | `rovo:agent` | Reads pasted visit notes, extracts gaps, sets severity and due dates, asks you to confirm |
| Log facility gap | `action` (CREATE) | Creates one Jira issue per gap with district, facility, category and severity labels |
| List open gaps | `action` (GET) | Lists unresolved or overdue gaps, filtered by district |
| Add gap update | `action` (UPDATE) | Adds a progress comment to a gap |
| Publish visit report | `action` (CREATE) | Publishes the approved report as a Confluence page |
| Facility gap history | `action` (GET) | Finds repeat findings: the same problem coming back visit after visit |
| Gap card | `jira:issuePanel` (UI Kit) | Shows severity, due status and an overdue warning on each issue |
| District scorecard | `jira:dashboardGadget` (UI Kit charts) | Stat tiles, status-by-district chart, sortable table with repeat findings and closure % |
| Daily escalation | `scheduledTrigger` | Every day, comments on Critical gaps past due (and High gaps 7+ days late) and tags them `ff-escalated` |

What makes it different:

- **Reads Hindi, Hinglish and WhatsApp-style notes** and writes clean English actions
- **Knows the domain**: FRU functionality criteria, GOI and UP C-section norms, NHM roles and abbreviations
- **Catches repeat findings** automatically and raises their severity
- **Pre-visit brief**: "I'm visiting Sitapur tomorrow" returns a checklist of what to verify

No patient data is stored. The agent is told to strip names or personal health details from notes.

---

## Step-by-step setup (do this on a laptop, not a phone)

### Step 1. Tools on your computer

1. Install **Node.js 22 LTS** from nodejs.org.
2. Open a terminal (Command Prompt / PowerShell on Windows) and run:
   ```
   npm install -g @forge/cli
   forge --version
   ```

### Step 2. Atlassian accounts

1. Register for Codegeist on Devpost: https://codegeist2026.devpost.com/
2. Create a free Atlassian developer site: https://go.atlassian.com/cloud-dev
   (gives you Jira + Confluence). Note your site URL, for example `kuldeep-dev.atlassian.net`.
3. On that site, turn on **Rovo** (Settings > Rovo / Atlassian Intelligence). If it
   asks, start the free Standard trial.
4. Create an API token at https://id.atlassian.com/manage/api-tokens

### Step 3. Log in to Forge

```
forge login
```
Enter your Atlassian email and the API token.

### Step 4. Put the code in place

1. Unzip `fieldfix.zip` into a folder, for example `Documents/fieldfix`.
2. In the terminal:
   ```
   cd Documents/fieldfix
   npm install
   forge register
   ```
   `forge register` asks for an app name (type `FieldFix`) and writes your real app
   ID into `manifest.yml`.
3. Check everything:
   ```
   forge lint
   ```

### Step 5. Deploy and install

```
forge deploy
forge install
```
For `forge install` choose **Jira**, enter your site URL, and accept the permissions.
Run `forge install` again and choose **Confluence** (same site) so reports can be published.

If you change permissions later, run `forge deploy` then `forge install --upgrade`.

### Step 6. Prepare Jira and Confluence

1. In Jira, create a project: **Team-managed > Kanban**, name `Facility Gaps`, key `FF`.
2. In Confluence, create a space: name `District Visit Reports`, key `DVR`.

### Step 6b. Load demo data and add the dashboard

1. Fill the dashboard with fictional data (22 gaps across 4 districts, some closed, some overdue):
   - Windows PowerShell:
     ```
     $env:ATLASSIAN_SITE="yoursite.atlassian.net"; $env:ATLASSIAN_EMAIL="you@mail.com"; $env:ATLASSIAN_TOKEN="your-api-token"
     node scripts/seed-demo.mjs
     ```
   - Mac/Linux:
     ```
     ATLASSIAN_SITE=yoursite.atlassian.net ATLASSIAN_EMAIL=you@mail.com ATLASSIAN_TOKEN=your-api-token node scripts/seed-demo.mjs
     ```
2. In Jira: **Dashboards > Create dashboard** ("State FRU Review") > **Add gadget** >
   search "FieldFix district scorecard" > Add.

### Step 7. Test it

1. Open Rovo chat (the Rovo button in Jira or Confluence), then **Agents > FieldFix**.
2. Paste the notes from `demo/sample-visit-notes.md` (or the Hinglish version in
   `demo/sample-visit-notes-hinglish.md`) and say: "Log these in project FF".
3. Confirm the table. Issues FF-1, FF-2 and so on appear in Jira.
4. Open one issue and check the **FieldFix gap card** panel.
5. Ask: "I'm visiting CHC Sitapur-B tomorrow, give me a brief" and "Which facilities keep repeating the same gaps?"
6. Ask: "Show overdue gaps in Sitapur", then "Add update to FF-1: anaesthetist rotation agreed from DH".
7. Ask: "Draft the Sitapur visit report", approve it, then "Publish it in space DVR".

To see logs while testing: `forge logs` (or `forge tunnel` for live reloading while you edit code).

### Step 8. GitHub repo

1. Create a public repo at github.com named `fieldfix`.
2. In the project folder:
   ```
   git init
   git add .
   git commit -m "FieldFix for Codegeist 2026"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/fieldfix.git
   git push -u origin main
   ```
3. Commit small improvements on different days. The judges like a repo with recent commits.

### Step 9. Installation link for judges

In the Atlassian developer console (developer.atlassian.com/console/myapps) open
FieldFix > **Distribution**, set sharing to enabled, and copy the installation link.
Paste it in the Devpost form with short install steps (create project FF, space DVR).

### Step 10. Demo video (under 5 minutes, public on YouTube)

Suggested script:

1. **0:00–0:40 Problem.** "I supervise FRUs across Uttar Pradesh. Gaps found on visits get
   written in reports and forgotten. Mothers pay the price when a C-section can't happen."
2. **0:40–2:30 Live demo.** Paste notes > agent table > confirm > issues created > gap card.
3. **2:30–3:30 Follow-up.** Overdue list, add an update.
4. **3:30–4:20 Report.** Draft and publish to Confluence.
5. **4:20–4:50 Impact.** Works for any supervisory health programme (state health missions,
   NGOs, hospital chains), with no new software for staff to learn.

### Step 11. Submit on Devpost (before the evening of 22 Dec IST)

- Category: **Apps for Specialized Industries**
- Bonus: **Best Agents – Rovo/Assignable agents**
- Links: GitHub repo, installation link, YouTube video
- Explain the Forge use: rovo:agent + 4 actions + jira:issuePanel (UI Kit), Jira REST
  and Confluence v2 REST via `@forge/api`.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `forge lint` says the app ID is invalid | Run `forge register` first |
| Agent doesn't appear in Rovo | Make sure Rovo is on for the site, then `forge deploy` and `forge install --upgrade` |
| Issue creation fails with 400 | The project must have the **Task** issue type. The app already retries without priority/due date |
| Report publish fails | Install the app on Confluence too, and check the space key |
| Anything else | Run `forge logs` and paste the error to Claude |

## Ideas if you have extra days

- Weekly scheduled trigger (`scheduledTrigger`) that comments on overdue Critical gaps
- Dashboard gadget (`jira:dashboardGadget`) showing gaps by district
- Publish to the Atlassian Marketplace for the Marketplace bonus prize
