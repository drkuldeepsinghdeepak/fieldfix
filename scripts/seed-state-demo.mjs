// FieldFix - state-programme demo data (FICTIONAL facilities, realistic gap patterns)
//
// Gap rates are modelled on aggregate patterns from a real state FRU programme
// (no real facility names or figures are used):
//   ~43% FRUs lack a complete obstetrician-anaesthetist pair
//   ~21% have a specialist on prolonged/study leave
//   ~45% have no operational blood storage unit; ~67% of operational BSUs have an expired licence
//   ~48% did no night C-section in 3 months; ~57% below the UP C-section norm
//   ~80% of gaps found earlier are still open at the next review
//
// Usage (Windows, from the fieldfix folder):
//   set ATLASSIAN_SITE=one-atlas-xueo.atlassian.net
//   set ATLASSIAN_EMAIL=you@gmail.com
//   set ATLASSIAN_TOKEN=your-api-token
//   set PROJECT_KEY=FG
//   set RESET=yes            (optional: first deletes ALL existing FieldFix issues in this project)
//   node scripts\seed-state-demo.mjs

const SITE = process.env.ATLASSIAN_SITE;
const EMAIL = process.env.ATLASSIAN_EMAIL;
const TOKEN = process.env.ATLASSIAN_TOKEN;
const PROJECT = process.env.PROJECT_KEY || 'FG';
const RESET = (process.env.RESET || '').toLowerCase() === 'yes';

if (!SITE || !EMAIL || !TOKEN) {
  console.error('Set ATLASSIAN_SITE, ATLASSIAN_EMAIL and ATLASSIAN_TOKEN first.');
  process.exit(1);
}

const auth = 'Basic ' + Buffer.from(`${EMAIL}:${TOKEN}`).toString('base64');
const base = `https://${SITE.replace(/^https?:\/\//, '').replace(/\/$/, '')}`;

async function call(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { Authorization: auth, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

// ---------- deterministic random (same data every run) ----------
let seed = 20261214;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const chance = (p) => rnd() < p;
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};
const PRI = { Critical: 'Highest', High: 'High', Medium: 'Medium', Low: 'Low' };
const adf = (lines) => ({
  type: 'doc', version: 1,
  content: lines.filter(Boolean).map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })),
});

// ---------- fictional facilities ----------
const DISTRICTS = ['Sitapur', 'Hardoi', 'Unnao', 'Raebareli', 'Lucknow', 'Barabanki'];
const FACILITIES = [];
for (const d of DISTRICTS) {
  FACILITIES.push({ district: d, name: `DH ${d}-A`, type: 'DH' });
  const chcCount = d === 'Sitapur' || d === 'Hardoi' ? 6 : 5;
  for (let i = 0; i < chcCount; i++) {
    FACILITIES.push({ district: d, name: `CHC ${d}-${String.fromCharCode(65 + i)}`, type: 'CHC' });
  }
}
FACILITIES.push({ district: 'Lucknow', name: 'MC Lucknow-A', type: 'MC' });
FACILITIES.push({ district: 'Lucknow', name: 'Combined Hospital Lucknow-A', type: 'DH' });

// ---------- gap templates ----------
// rate = chance a facility has this gap (CHC rates; DH/MC get lower HR/norm rates)
const GAPS = [
  { cat: 'HR', sev: 'Critical', rate: 0.43, dhRate: 0.12, owner: 'CMO office',
    summary: 'No complete obstetrician-anaesthetist pair; C-sections not possible round the clock',
    detail: 'Obstetrician (or EmOC-trained MO) and anaesthetist (or LSAS-trained MO) must both be posted for 24x7 CEmONC.' },
  { cat: 'HR', sev: 'High', rate: 0.21, dhRate: 0.15, owner: 'CMS',
    summary: 'Specialist on prolonged leave, no cover arranged',
    detail: 'Rotation or deputation needed until the specialist returns.' },
  { cat: 'Blood', sev: 'Critical', rate: 0.45, dhRate: 0.05, owner: 'CMO office',
    summary: 'No operational blood storage unit',
    detail: 'FRU cannot manage PPH or transfuse without a functional, licensed BSU.' },
  { cat: 'Blood', sev: 'High', rate: 0.37, dhRate: 0.30, owner: 'Blood bank officer',
    summary: 'BSU licence expired, renewal file pending',
    detail: 'Renewal file to be sent to the drug licensing authority.' },
  { cat: 'Performance', sev: 'High', rate: 0.48, dhRate: 0.08, owner: 'MOIC',
    summary: 'No night-time C-section in the last 3 months',
    detail: 'Check on-call roster, OT readiness and anaesthesia cover at night.' },
  { cat: 'Performance', sev: 'Medium', rate: 0.57, dhRate: 0.10, owner: 'MOIC',
    summary: 'C-section volume below UP norm (more than 10 per month for CHC-FRU)',
    detail: 'Review referral-out pattern and service availability.' },
  { cat: 'Equipment', sev: 'Medium', rate: 0.22, dhRate: 0.25, owner: 'Biomedical engineer',
    summary: pick(['OT table not functional', 'Autoclave not functional', 'Anaesthesia workstation needs repair']),
    detail: 'Raise complaint with biomedical maintenance and track repair.' },
  { cat: 'Data', sev: 'Low', rate: 0.18, dhRate: 0.18, owner: 'Data entry operator',
    summary: 'Labour room and OT registers not matching HMIS',
    detail: 'Reconcile registers before monthly HMIS upload.' },
];
const SEV_DUE = { Critical: 3, High: 7, Medium: 30, Low: 60 };

// ---------- build the list ----------
const ISSUES = [];
for (const f of FACILITIES) {
  for (const g of GAPS) {
    const rate = f.type === 'CHC' ? g.rate : g.dhRate;
    if (!chance(rate)) continue;
    // skip "expired licence" if the facility has no BSU at all
    if (g.summary.startsWith('BSU licence') && ISSUES.some((x) => x.f === f && x.g.summary.startsWith('No operational blood'))) continue;

    const summary = g.cat === 'Equipment' ? pick(['OT table not functional', 'Autoclave not functional', 'Anaesthesia workstation needs repair']) : g.summary;
    // status mix: ~35% closed; of open ones, most are past due (persistence)
    const closed = chance(0.35);
    const loggedDaysAgo = Math.floor(rnd() * 60) + 5;
    const due = -loggedDaysAgo + SEV_DUE[g.sev];
    const repeat = !closed && chance(0.25); // came back after being closed before

    if (repeat) {
      // an older, closed occurrence of the same problem
      ISSUES.push({ f, g, summary, closed: true, due: due - 40, older: true });
    }
    ISSUES.push({ f, g, summary: repeat ? `REPEAT: ${summary}` : summary, closed, due, repeat });
  }
}

// ---------- reset ----------
async function resetProject() {
  const jql = `project = ${PROJECT} AND labels = fieldfix`;
  let deleted = 0;
  for (;;) {
    const r = await call('GET', `/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&fields=summary&maxResults=100`);
    const list = r.issues || [];
    if (!list.length) break;
    for (const i of list) {
      await call('DELETE', `/rest/api/3/issue/${i.key}?deleteSubtasks=true`);
      deleted++;
    }
  }
  console.log(`Reset: deleted ${deleted} existing FieldFix issue(s).`);
}

async function closeIssue(key) {
  const { transitions } = await call('GET', `/rest/api/3/issue/${key}/transitions`);
  const done = transitions.find((t) => t.to?.statusCategory?.key === 'done');
  if (done) await call('POST', `/rest/api/3/issue/${key}/transitions`, { transition: { id: done.id } });
}

// ---------- run ----------
if ((process.env.DRY || '').toLowerCase() === 'yes') {
  const open = ISSUES.filter((i) => !i.closed);
  const overdue = open.filter((i) => i.due < 0);
  console.log({ facilities: FACILITIES.length, issues: ISSUES.length, open: open.length,
    overdue: overdue.length, critical_open: open.filter((i) => i.g.sev === 'Critical').length,
    repeats: ISSUES.filter((i) => i.repeat).length });
  for (const d of DISTRICTS) console.log(d, ISSUES.filter((i) => i.f.district === d).length);
  process.exit(0);
}
if (RESET) await resetProject();
console.log(`Creating ${ISSUES.length} fictional gaps across ${FACILITIES.length} facilities in ${DISTRICTS.length} districts...`);

let n = 0;
for (const it of ISSUES) {
  const { f, g } = it;
  const fields = {
    project: { key: PROJECT },
    issuetype: { name: 'Task' },
    summary: `[${f.name}] ${it.summary}`.slice(0, 250),
    description: adf([
      `District: ${f.district}`, `Facility: ${f.name} (${f.type})`,
      `Category: ${g.cat}   Severity: ${g.sev}`, `Responsible: ${g.owner}`,
      g.detail,
      it.repeat ? 'REPEAT FINDING: this problem was found and closed before, and has come back.' : '',
      'Demo data (fictional facility).',
    ]),
    labels: ['fieldfix', `ff-district-${slug(f.district)}`, `ff-facility-${slug(f.name)}`,
      `ff-cat-${slug(g.cat)}`, `ff-sev-${slug(g.sev)}`],
    priority: { name: PRI[g.sev] },
    duedate: day(it.due),
  };
  let created;
  try {
    created = await call('POST', '/rest/api/3/issue', { fields });
  } catch {
    delete fields.priority; delete fields.duedate;
    created = await call('POST', '/rest/api/3/issue', { fields });
  }
  if (!it.closed && chance(0.4)) {
    await call('POST', `/rest/api/3/issue/${created.key}/comment`, {
      body: adf([`FieldFix update: followed up with ${g.owner}; action pending.`]),
    });
  }
  if (it.closed) await closeIssue(created.key);
  n++;
  console.log(`${created.key}  ${it.closed ? 'DONE ' : 'OPEN '} ${fields.summary}`);
}
console.log(`Demo data ready: ${n} issues.`);
