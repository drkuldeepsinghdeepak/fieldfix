# FieldFix: from field-visit notes to closed gaps

**Codegeist 2026 · Apps for Specialized Industries (public health) · Best Agents (Rovo)**

Programme managers who supervise hospitals find the same gaps visit after visit:
no anaesthetist, an expired blood storage licence, a broken OT table. The findings
sit in a Word report or a WhatsApp message, and nobody tracks whether they were
fixed. FieldFix turns visit notes into owned, time-bound Jira actions, chases what
is overdue, and publishes the district report in Confluence, all from one
conversation with a Rovo agent.

Demo video: https://youtu.be/5BDKHafMUIU

## What it does

| Piece | Forge module | What it does |
| --- | --- | --- |
| FieldFix agent | `rovo:agent` | Reads typed, pasted or spoken visit notes (English, Hindi, Hinglish), extracts gaps, sets severity, owner and due date, and asks you to confirm |
| Log facility gap | `action` (CREATE) | Creates one Jira issue per gap with district, facility, category and severity labels |
| List open gaps | `action` (GET) | Lists open, overdue or closed gaps across all projects, filtered by district, facility or severity |
| Add gap update | `action` (UPDATE) | Adds a progress comment to a gap |
| Facility gap history | `action` (GET) | Finds repeat findings: the same problem coming back visit after visit |
| Publish visit report | `action` (CREATE) | Publishes the approved report as a Confluence page and returns a one-click link |
| Gap card | `jira:issuePanel` (UI Kit) | Severity, due status, overdue warning and an **Ask FieldFix** button on every issue |
| District scorecard | `jira:dashboardGadget` (UI Kit charts) | Stat tiles, status-by-district chart, closure %, repeat findings, and an **Ask FieldFix for a summary** button |
| Daily escalation | `scheduledTrigger` | Every day, comments on Critical gaps past due (and High gaps 7+ days late) and tags them `ff-escalated` |

What makes it different:

- **Reads Hindi, Hinglish and WhatsApp-style notes** and writes clean English actions
- **Knows the domain**: FRU functionality criteria, GOI and state C-section norms, NHM roles and abbreviations
- **No duplicates**: an open gap gets an update instead of a new issue; a closed gap that comes back is logged as a **REPEAT** with higher severity
- **Pre-visit brief**: "I'm visiting CHC Sitapur-B tomorrow" returns a checklist of what to verify
- **Works on the Rovo mobile app**, so notes can be dictated in the field

## Architecture

```
Rovo chat / mobile ──> FieldFix agent (rovo:agent + prompt)
                          │  actions (src/index.js)
                          ├── Jira REST v3  (issues, labels, comments, JQL search)
                          └── Confluence REST v2 (report pages)
Jira issue view ──> Gap card (jira:issuePanel) ──┐
Jira dashboard  ──> Scorecard (dashboardGadget) ─┴─ resolver ── Jira REST v3
Daily ──> scheduledTrigger ── escalateOverdue ── Jira comments + ff-escalated label
```

All calls run inside Atlassian through `@forge/api`. FieldFix has no external
servers and no egress. See [PRIVACY.md](PRIVACY.md).

## Install and try it

1. Open the installation link from the Devpost page and install FieldFix on a
   site with **Rovo** enabled, for both **Jira** and **Confluence**.
2. Create a Jira project (any key, Task issue type) and a Confluence space for reports.
3. Optional demo data: 116 gaps across 40 **fictional** facilities in 6 districts.
   ```
   set ATLASSIAN_SITE=yoursite.atlassian.net
   set ATLASSIAN_EMAIL=you@mail.com
   set ATLASSIAN_TOKEN=your-api-token
   set PROJECT_KEY=YOURKEY
   node scripts\seed-state-demo.mjs
   ```
4. Jira **Dashboards > Create dashboard > Add gadget >** "FieldFix district scorecard".
5. Open Rovo chat **> Agents > FieldFix** and try:
   - Paste `demo/sample-visit-notes.md` (or the Hinglish version) and say "Log these in project YOURKEY"
   - "Show overdue gaps in Sitapur"
   - "I'm visiting CHC Sitapur-B tomorrow, give me a brief"
   - "Which facilities keep repeating the same gaps?"
   - "Draft the Hardoi visit report", approve it, then "Publish it in space YOURSPACE"

## Build from source

```
npm install -g @forge/cli
npm install
forge register      # writes your own app id into manifest.yml
forge deploy
forge install       # choose Jira, then run again for Confluence
```

## Data and privacy

- Demo data uses fictional facility names. Gap rates are modelled on aggregate
  patterns from a state FRU programme; no real facility names or figures are included.
- No patient data is stored. The agent is told to strip names and personal health details from notes.
