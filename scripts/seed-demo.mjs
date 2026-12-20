// Seeds realistic, fictional demo data so the dashboard and agent look alive in the demo video.
// Usage (from the project folder):
//   set the three variables, then:  node scripts/seed-demo.mjs
//   ATLASSIAN_SITE=yoursite.atlassian.net  ATLASSIAN_EMAIL=you@mail.com  ATLASSIAN_TOKEN=xxxx
//   Optional: PROJECT_KEY (default FF)

const SITE = process.env.ATLASSIAN_SITE;
const EMAIL = process.env.ATLASSIAN_EMAIL;
const TOKEN = process.env.ATLASSIAN_TOKEN;
const PROJECT = process.env.PROJECT_KEY || 'FF';

if (!SITE || !EMAIL || !TOKEN) {
  console.error('Set ATLASSIAN_SITE, ATLASSIAN_EMAIL and ATLASSIAN_TOKEN first.');
  process.exit(1);
}

const auth = 'Basic ' + Buffer.from(`${EMAIL}:${TOKEN}`).toString('base64');
const base = `https://${SITE.replace(/^https?:\/\//, '')}`;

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

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};
const PRI = { Critical: 'Highest', High: 'High', Medium: 'Medium', Low: 'Low' };

// [district, facility, category, severity, summary, owner, dueOffsetDays, done]
const GAPS = [
  ['Sitapur', 'CHC Mahmudabad', 'HR', 'Critical', 'C-sections stopped: anaesthetist on long leave, no backup', 'CMS', -4, false],
  ['Sitapur', 'CHC Mahmudabad', 'Blood', 'Critical', 'BSU licence expired, renewal file not sent', 'Blood bank officer', -2, false],
  ['Sitapur', 'CHC Mahmudabad', 'HR', 'High', 'Anaesthetist rotation not followed last month', 'CMS', -40, true],
  ['Sitapur', 'CHC Mahmudabad', 'Data', 'Medium', 'November labour room HMIS data not uploaded', 'Data entry operator', 10, false],
  ['Sitapur', 'District Hospital Sitapur', 'Equipment', 'High', 'Second OT table not working for 3 weeks', 'Biomedical engineer', -9, false],
  ['Sitapur', 'District Hospital Sitapur', 'Equipment', 'Medium', 'Newborn corner radiant warmer not working', 'Matron', -30, true],
  ['Sitapur', 'CHC Laharpur', 'HR', 'High', 'No OT technician posted', 'CMO office', 3, false],
  ['Sitapur', 'CHC Laharpur', 'Infrastructure', 'Low', 'Emergency obstetric care signage missing at gate', 'MOIC', 40, false],
  ['Hardoi', 'District Hospital Hardoi', 'Blood', 'High', 'Blood bank O negative stock nil for 5 days', 'Blood bank officer', -1, false],
  ['Hardoi', 'District Hospital Hardoi', 'Drugs', 'Medium', 'Misoprostol stock-out in labour room', 'Pharmacist', -12, true],
  ['Hardoi', 'CHC Sandila', 'HR', 'Critical', 'No gynaecologist on night duty roster', 'CMS', 2, false],
  ['Hardoi', 'CHC Sandila', 'Equipment', 'Medium', 'Autoclave not functional, sterilisation outsourced', 'MOIC', -20, true],
  ['Hardoi', 'CHC Sandila', 'Equipment', 'Medium', 'Autoclave breakdown again', 'MOIC', 15, false],
  ['Barabanki', 'District Hospital Barabanki', 'Infrastructure', 'Medium', 'OT air-conditioning not working', 'PWD engineer', -6, false],
  ['Barabanki', 'District Hospital Barabanki', 'Data', 'Low', 'C-section register not matching HMIS', 'Hospital manager', -25, true],
  ['Barabanki', 'CHC Ramnagar', 'Blood', 'High', 'BSU refrigerator temperature log not maintained', 'Lab technician', -15, true],
  ['Barabanki', 'CHC Ramnagar', 'HR', 'High', 'LSAS-trained MO transferred, no replacement', 'CMO office', -3, false],
  ['Lakhimpur Kheri', 'District Women Hospital Kheri', 'HR', 'Critical', 'Only one anaesthetist covering 24x7', 'CMS', 5, false],
  ['Lakhimpur Kheri', 'District Women Hospital Kheri', 'Drugs', 'Medium', 'Oxytocin cold chain not maintained', 'Pharmacist', -35, true],
  ['Lakhimpur Kheri', 'CHC Gola', 'Infrastructure', 'High', 'Labour room water supply irregular', 'MOIC', -18, true],
  ['Lakhimpur Kheri', 'CHC Gola', 'Infrastructure', 'High', 'Labour room water supply failing again', 'MOIC', -2, false],
  ['Lakhimpur Kheri', 'CHC Gola', 'Equipment', 'Low', 'Shadowless lamp bulb fused', 'MOIC', -45, true],
];

const adf = (lines) => ({
  type: 'doc', version: 1,
  content: lines.filter(Boolean).map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })),
});

async function closeIssue(key) {
  const { transitions } = await call('GET', `/rest/api/3/issue/${key}/transitions`);
  const done = transitions.find((t) => t.to?.statusCategory?.key === 'done');
  if (done) await call('POST', `/rest/api/3/issue/${key}/transitions`, { transition: { id: done.id } });
}

for (const [district, facility, category, severity, summary, owner, due, done] of GAPS) {
  const fields = {
    project: { key: PROJECT },
    issuetype: { name: 'Task' },
    summary: `[${facility}] ${summary}`,
    description: adf([
      `District: ${district}`, `Facility: ${facility}`,
      `Category: ${category}   Severity: ${severity}`, `Responsible: ${owner}`,
      'Demo data (fictional).',
    ]),
    labels: ['fieldfix', `ff-district-${slug(district)}`, `ff-facility-${slug(facility)}`,
      `ff-cat-${slug(category)}`, `ff-sev-${slug(severity)}`],
    priority: { name: PRI[severity] },
    duedate: day(due),
  };
  let created;
  try {
    created = await call('POST', '/rest/api/3/issue', { fields });
  } catch {
    delete fields.priority; delete fields.duedate;
    created = await call('POST', '/rest/api/3/issue', { fields });
  }
  if (done) await closeIssue(created.key);
  console.log(`${created.key}  ${done ? 'DONE ' : 'OPEN '} ${fields.summary}`);
}
console.log('Demo data ready.');
