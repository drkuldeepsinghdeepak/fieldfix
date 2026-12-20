import api, { route } from '@forge/api';
import Resolver from '@forge/resolver';

// ---------- helpers ----------

const slug = (s) =>
  String(s || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

const PRIORITY = { critical: 'Highest', high: 'High', medium: 'Medium', low: 'Low' };

// Atlassian Document Format paragraph list
const adf = (lines) => ({
  type: 'doc',
  version: 1,
  content: lines
    .filter((l) => l !== undefined && l !== null && String(l).trim() !== '')
    .map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: String(l) }] })),
});

const daysOverdue = (due) => {
  if (!due) return null;
  const ms = Date.now() - new Date(`${due}T23:59:59`).getTime();
  return ms > 0 ? Math.ceil(ms / 86400000) : 0;
};

const ABBR = new Set(['chc','phc','dh','dwh','mc','sh','fru','hr','ot','bsu','moic','cms','cmo',
  'hmis','sncu','nbsu','lsas','emoc','cemonc','icu','anm','asha']);

// "chc-mahmudabad" -> "CHC Mahmudabad", "hr" -> "HR"
const pretty = (s) =>
  String(s || '')
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((w) => (ABBR.has(w.toLowerCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');

const labelValue = (labels, prefix) => {
  const l = (labels || []).find((x) => x.startsWith(prefix));
  return l ? pretty(l.slice(prefix.length)) : '';
};

async function jira(method, path, body) {
  const res = await api.asApp().requestJira(path, {
    method,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

// ---------- Rovo actions ----------

export async function logFacilityGap(payload) {
  const {
    projectKey, district, facility, gapSummary, details = '',
    category = 'Other', severity = 'Medium', owner = '', dueDate = '',
  } = payload;

  const labels = [
    'fieldfix',
    `ff-district-${slug(district)}`,
    `ff-facility-${slug(facility)}`,
    `ff-cat-${slug(category)}`,
    `ff-sev-${slug(severity)}`,
  ];

  const description = adf([
    `District: ${district}`,
    `Facility: ${facility}`,
    `Category: ${category}   Severity: ${severity}`,
    owner ? `Responsible: ${owner}` : '',
    dueDate ? `Target date: ${dueDate}` : '',
    details,
    'Logged by FieldFix (Rovo agent).',
  ]);

  const base = {
    project: { key: projectKey },
    issuetype: { name: 'Task' },
    summary: `[${facility}] ${gapSummary}`.slice(0, 250),
    description,
    labels,
  };

  // Try with priority + due date; some project screens don't allow these, so fall back.
  const full = { ...base };
  const p = PRIORITY[String(severity).toLowerCase()];
  if (p) full.priority = { name: p };
  if (/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) full.duedate = dueDate;

  let r = await jira('POST', route`/rest/api/3/issue`, { fields: full });
  if (!r.ok && r.status === 400) {
    r = await jira('POST', route`/rest/api/3/issue`, { fields: base });
  }
  if (!r.ok) {
    return { success: false, error: `Jira returned ${r.status}`, detail: r.data };
  }
  return { success: true, issueKey: r.data.key, summary: base.summary };
}

export async function listOpenGaps(payload) {
  const { projectKey = '', district = '', overdueOnly = false, includeClosed = false } = payload;
  const safeKey = String(projectKey || '').replace(/[^A-Za-z0-9_]/g, '');
  let jql = safeKey ? `project = ${safeKey} AND labels = fieldfix` : 'labels = fieldfix';
  if (!includeClosed) jql += ' AND statusCategory != Done';
  if (district) jql += ` AND labels = "ff-district-${slug(district)}"`;
  if (overdueOnly) jql += ' AND duedate < now()';
  jql += ' ORDER BY priority DESC, duedate ASC';

  const fields = 'summary,status,priority,duedate,labels,assignee,resolutiondate,created';
  const r = await jira(
    'GET',
    route`/rest/api/3/search/jql?jql=${jql}&fields=${fields}&maxResults=100`
  );
  if (!r.ok) return { success: false, error: `Jira returned ${r.status}`, detail: r.data };

  const gaps = (r.data.issues || []).map((i) => {
    const f = i.fields || {};
    return {
      key: i.key,
      summary: f.summary,
      status: f.status?.name,
      priority: f.priority?.name,
      dueDate: f.duedate || null,
      closed: isDone(f),
      closedOn: (f.resolutiondate || '').slice(0, 10) || null,
      loggedOn: (f.created || '').slice(0, 10),
      daysOverdue: isDone(f) ? 0 : daysOverdue(f.duedate),
      district: labelValue(f.labels, 'ff-district-'),
      facility: labelValue(f.labels, 'ff-facility-'),
      category: labelValue(f.labels, 'ff-cat-'),
    };
  });
  return { success: true, count: gaps.length, gaps };
}

export async function addGapUpdate(payload) {
  const { issueKey, update } = payload;
  const r = await jira('POST', route`/rest/api/3/issue/${issueKey}/comment`, {
    body: adf([`FieldFix update: ${update}`]),
  });
  if (!r.ok) return { success: false, error: `Jira returned ${r.status}`, detail: r.data };
  return { success: true, issueKey };
}

// Very small markdown -> Confluence storage format converter
const esc = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

function toStorage(md) {
  const out = [];
  let inList = false;
  for (const raw of String(md).split('\n')) {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${inline(bullet[1])}</li>`);
      continue;
    }
    if (inList) { out.push('</ul>'); inList = false; }
    if (/^###\s+/.test(line)) out.push(`<h3>${inline(line.replace(/^###\s+/, ''))}</h3>`);
    else if (/^##\s+/.test(line)) out.push(`<h2>${inline(line.replace(/^##\s+/, ''))}</h2>`);
    else if (/^#\s+/.test(line)) out.push(`<h1>${inline(line.replace(/^#\s+/, ''))}</h1>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (inList) out.push('</ul>');
  return out.join('');
}

export async function publishVisitReport(payload) {
  const { spaceKey, title, reportBody } = payload;

  const sp = await api.asApp().requestConfluence(
    route`/wiki/api/v2/spaces?keys=${spaceKey}`,
    { headers: { Accept: 'application/json' } }
  );
  const spData = await sp.json();
  const spaceId = spData?.results?.[0]?.id;
  if (!spaceId) return { success: false, error: `Space ${spaceKey} not found or no access` };

  const res = await api.asApp().requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spaceId,
      status: 'current',
      title,
      body: { representation: 'storage', value: toStorage(reportBody) },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { success: false, error: `Confluence returned ${res.status}`, detail: data };
  const webui = data?._links?.webui || '';
  const baseUrl = data?._links?.base || '';
  const link = webui.startsWith('http') ? webui : baseUrl ? `${baseUrl}${webui}` : webui;
  return { success: true, pageId: data.id, title: data.title, link };
}

// ---------- Shared: fetch all FieldFix issues (paginated) ----------

async function fetchGaps(jql, fields, cap = 1000) {
  const all = [];
  let token;
  do {
    const path = token
      ? route`/rest/api/3/search/jql?jql=${jql}&fields=${fields}&maxResults=100&nextPageToken=${token}`
      : route`/rest/api/3/search/jql?jql=${jql}&fields=${fields}&maxResults=100`;
    const r = await jira('GET', path);
    if (!r.ok) throw new Error(`Jira returned ${r.status}`);
    all.push(...(r.data.issues || []));
    token = r.data.nextPageToken;
  } while (token && all.length < cap);
  return all;
}

const isDone = (f) => f.status?.statusCategory?.key === 'done';

// ---------- Rovo action: facility history (repeat findings) ----------

export async function facilityHistory(payload) {
  const { facility } = payload;
  const jql = `labels = fieldfix AND labels = "ff-facility-${slug(facility)}" ORDER BY created DESC`;
  try {
    const issues = await fetchGaps(jql, 'summary,status,labels,created,resolutiondate,duedate,priority', 300);
    const byCat = {};
    const items = issues.map((i) => {
      const f = i.fields || {};
      const cat = labelValue(f.labels, 'ff-cat-') || 'Other';
      byCat[cat] = (byCat[cat] || 0) + 1;
      return {
        key: i.key,
        summary: f.summary,
        category: cat,
        status: f.status?.name,
        loggedOn: (f.created || '').slice(0, 10),
        closedOn: (f.resolutiondate || '').slice(0, 10) || null,
        daysOverdue: isDone(f) ? 0 : daysOverdue(f.duedate),
      };
    });
    const repeatCategories = Object.entries(byCat)
      .filter(([, n]) => n > 1)
      .map(([category, times]) => ({ category, times }));
    return {
      success: true,
      facility,
      totalGaps: items.length,
      openGaps: items.filter((x) => !x.closedOn).length,
      repeatCategories,
      gaps: items,
    };
  } catch (e) {
    return { success: false, error: String(e.message || e) };
  }
}

// ---------- Scheduled trigger: daily escalation of overdue serious gaps ----------

export async function escalateOverdue() {
  const jql =
    'labels = fieldfix AND statusCategory != Done AND labels not in (ff-escalated) AND ' +
    '((labels = ff-sev-critical AND duedate < now()) OR (labels = ff-sev-high AND duedate < -7d))';
  let issues = [];
  try {
    issues = await fetchGaps(jql, 'summary,duedate,labels', 200);
  } catch (e) {
    console.error('Escalation search failed', e);
    return;
  }
  for (const i of issues) {
    const f = i.fields || {};
    const d = daysOverdue(f.duedate);
    const sev = labelValue(f.labels, 'ff-sev-') || 'serious';
    await jira('POST', route`/rest/api/3/issue/${i.key}/comment`, {
      body: adf([
        `FieldFix escalation: this ${sev} gap is ${d} day(s) past its target date.`,
        'Please update progress or agree a revised date with the district team.',
      ]),
    });
    await jira('PUT', route`/rest/api/3/issue/${i.key}`, {
      update: { labels: [{ add: 'ff-escalated' }] },
    });
  }
  console.log(`FieldFix escalated ${issues.length} issue(s)`);
}

// ---------- Issue panel + dashboard gadget resolver ----------

const resolver = new Resolver();

resolver.define('getScorecard', async () => {
  const issues = await fetchGaps(
    'labels = fieldfix ORDER BY created DESC',
    'labels,status,duedate,created,resolutiondate',
    1000
  );
  const districts = {};
  const repeatKey = {};
  let open = 0, overdue = 0, critical = 0, closed = 0;
  const closeDays = [];

  for (const i of issues) {
    const f = i.fields || {};
    const dist = labelValue(f.labels, 'ff-district-') || 'Unknown';
    const fac = labelValue(f.labels, 'ff-facility-');
    const cat = labelValue(f.labels, 'ff-cat-');
    const sev = labelValue(f.labels, 'ff-sev-');
    const d = (districts[dist] ||= { district: dist, open: 0, overdue: 0, critical: 0, closed: 0, facilities: new Set(), repeats: 0 });
    d.facilities.add(fac);
    const rk = `${dist}|${fac}|${cat}`;
    repeatKey[rk] = (repeatKey[rk] || 0) + 1;

    if (isDone(f)) {
      d.closed++; closed++;
      if (f.resolutiondate && f.created) {
        closeDays.push((new Date(f.resolutiondate) - new Date(f.created)) / 86400000);
      }
    } else {
      d.open++; open++;
      if (sev.toLowerCase() === 'critical') { d.critical++; critical++; }
      if (daysOverdue(f.duedate) > 0) { d.overdue++; overdue++; }
    }
  }
  for (const [rk, n] of Object.entries(repeatKey)) {
    if (n > 1) districts[rk.split('|')[0]].repeats += n - 1;
  }
  closeDays.sort((a, b) => a - b);
  const mid = closeDays.length ? closeDays[Math.floor(closeDays.length / 2)] : null;
  const median = mid !== null && mid >= 1 ? Math.round(mid) : null;

  const rows = Object.values(districts)
    .map((d) => ({
      district: d.district,
      facilities: d.facilities.size,
      open: d.open,
      critical: d.critical,
      overdue: d.overdue,
      closed: d.closed,
      repeats: d.repeats,
      closurePct: d.open + d.closed ? Math.round((100 * d.closed) / (d.open + d.closed)) : 0,
    }))
    .sort((a, b) => b.overdue - a.overdue || b.critical - a.critical);

  return {
    totals: { total: issues.length, open, overdue, critical, closed, medianDaysToClose: median },
    rows,
  };
});

resolver.define('getGapCard', async ({ context }) => {
  const key = context?.extension?.issue?.key;
  if (!key) return { isGap: false };
  const r = await jira(
    'GET',
    route`/rest/api/3/issue/${key}?fields=labels,priority,duedate,status,comment`
  );
  if (!r.ok) return { isGap: false, error: r.status };
  const f = r.data.fields || {};
  if (!(f.labels || []).includes('fieldfix')) return { isGap: false };
  return {
    isGap: true,
    issueKey: key,
    district: labelValue(f.labels, 'ff-district-'),
    facility: labelValue(f.labels, 'ff-facility-'),
    category: labelValue(f.labels, 'ff-cat-'),
    severity: labelValue(f.labels, 'ff-sev-'),
    priority: f.priority?.name || '',
    status: f.status?.name || '',
    statusCategory: f.status?.statusCategory?.key || '',
    dueDate: f.duedate || '',
    daysOverdue: daysOverdue(f.duedate),
    updates: f.comment?.total || 0,
  };
});

export const panelHandler = resolver.getDefinitions();
