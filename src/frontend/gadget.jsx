import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, DynamicTable, EmptyState, Heading, Inline, Lozenge, ProgressBar,
  Spinner, Stack, StackBarChart, Text, xcss,
} from '@forge/react';
import { invoke, rovo } from '@forge/bridge';

const tile = xcss({
  backgroundColor: 'color.background.neutral',
  borderRadius: 'border.radius',
  padding: 'space.150',
  minWidth: '120px',
});

const Stat = ({ label, value, appearance }) => (
  <Box xcss={tile}>
    <Stack space="space.050">
      <Text size="small">{label}</Text>
      {appearance ? (
        <Lozenge appearance={appearance} isBold>{String(value)}</Lozenge>
      ) : (
        <Heading size="medium">{String(value)}</Heading>
      )}
    </Stack>
  </Box>
);

const title = (s) => s;

const App = () => {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    invoke('getScorecard').then(setData).catch((e) => setErr(String(e)));
  }, []);

  if (err) return <Text>Could not load the scorecard: {err}</Text>;
  if (!data) return <Spinner label="Loading district scorecard" />;
  if (!data.totals.total) {
    return (
      <EmptyState
        header="No facility gaps yet"
        description="Ask the FieldFix agent in Rovo to log gaps from your visit notes."
      />
    );
  }

  const t = data.totals;
  const closure = t.total ? t.closed / t.total : 0;

  const chart = data.rows.flatMap((r) => [
    { district: title(r.district), state: 'Overdue', count: r.overdue },
    { district: title(r.district), state: 'Open (on time)', count: r.open - r.overdue },
    { district: title(r.district), state: 'Closed', count: r.closed },
  ]);

  const head = {
    cells: [
      { key: 'district', content: 'District', isSortable: true },
      { key: 'facilities', content: 'Facilities', isSortable: true },
      { key: 'critical', content: 'Critical open', isSortable: true },
      { key: 'overdue', content: 'Overdue', isSortable: true },
      { key: 'repeats', content: 'Repeat findings', isSortable: true },
      { key: 'closurePct', content: 'Closure %', isSortable: true },
    ],
  };

  const rows = data.rows.map((r) => ({
    key: r.district,
    cells: [
      { key: r.district, content: title(r.district) },
      { key: r.facilities, content: String(r.facilities) },
      {
        key: r.critical,
        content: r.critical ? <Lozenge appearance="removed" isBold>{String(r.critical)}</Lozenge> : '0',
      },
      {
        key: r.overdue,
        content: r.overdue ? <Lozenge appearance="moved">{String(r.overdue)}</Lozenge> : '0',
      },
      { key: r.repeats, content: String(r.repeats) },
      { key: r.closurePct, content: `${r.closurePct}%` },
    ],
  }));

  return (
    <Stack space="space.200">
      <Inline space="space.150" shouldWrap>
        <Stat label="Gaps logged" value={t.total} />
        <Stat label="Open" value={t.open} />
        <Stat label="Critical open" value={t.critical} appearance={t.critical ? 'removed' : 'success'} />
        <Stat label="Overdue" value={t.overdue} appearance={t.overdue ? 'moved' : 'success'} />
        <Stat label="Median days to close" value={t.medianDaysToClose ?? 'n/a'} />
      </Inline>
      <Stack space="space.050">
        <Text weight="bold">Overall closure: {Math.round(closure * 100)}%</Text>
        <ProgressBar value={closure} appearance={closure >= 0.7 ? 'success' : 'default'} />
      </Stack>
      <StackBarChart
        title="Gap status by district"
        data={chart}
        xAccessor="district"
        yAccessor="count"
        colorAccessor="state"
        height={280}
      />
      <DynamicTable head={head} rows={rows} rowsPerPage={10} />
      <Inline>
        <Button
          onClick={() =>
            rovo
              .open({
                type: 'forge',
                agentKey: 'fieldfix-agent',
                agentName: 'FieldFix',
                prompt:
                  'Give me a state-level summary of all FieldFix facility gaps (all projects, all districts): which districts need attention first, critical and overdue items, and repeat findings.',
              })
              .catch(() => {})
          }
        >
          Ask FieldFix for a summary
        </Button>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
