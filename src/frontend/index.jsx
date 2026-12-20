import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, Heading, Inline, Lozenge, Spinner, Stack, Text, SectionMessage,
} from '@forge/react';
import { invoke, rovo } from '@forge/bridge';

const askFieldFix = (prompt) =>
  rovo.open({ type: 'forge', agentKey: 'fieldfix-agent', agentName: 'FieldFix', prompt }).catch(() => {});

const sevAppearance = {
  critical: 'removed',
  high: 'moved',
  medium: 'inprogress',
  low: 'default',
};

const Row = ({ label, children }) => (
  <Inline space="space.100" alignBlock="center">
    <Text weight="bold">{label}:</Text>
    {children}
  </Inline>
);

const App = () => {
  const [card, setCard] = useState(null);

  useEffect(() => {
    invoke('getGapCard').then(setCard).catch(() => setCard({ isGap: false }));
  }, []);

  if (!card) return <Spinner label="Loading gap card" />;

  if (!card.isGap) {
    return (
      <Text>
        This issue was not logged by FieldFix. Open Ask Rovo and choose the FieldFix
        agent to log gaps from your visit notes.
      </Text>
    );
  }

  const done = card.statusCategory === 'done';
  const overdue = !done && card.daysOverdue > 0;

  return (
    <Stack space="space.150">
      <Heading size="small">{card.facility || 'Facility'} · {card.district}</Heading>
      {overdue && (
        <SectionMessage appearance="error" title={`Overdue by ${card.daysOverdue} day(s)`}>
          <Text>Follow up with the responsible person and add an update.</Text>
        </SectionMessage>
      )}
      <Box>
        <Stack space="space.075">
          <Row label="Severity">
            <Lozenge appearance={sevAppearance[(card.severity || '').toLowerCase()] || 'default'} isBold>
              {card.severity || 'n/a'}
            </Lozenge>
          </Row>
          <Row label="Category"><Text>{card.category || 'n/a'}</Text></Row>
          <Row label="Status">
            <Lozenge appearance={done ? 'success' : 'inprogress'}>{card.status}</Lozenge>
          </Row>
          <Row label="Due"><Text>{card.dueDate || 'not set'}</Text></Row>
          <Row label="Updates logged"><Text>{String(card.updates)}</Text></Row>
        </Stack>
      </Box>
      <Inline space="space.100">
        <Button
          appearance="primary"
          onClick={() =>
            askFieldFix(
              `Give me the history of ${card.issueKey} at ${card.facility}, any repeat findings there, and the best next action.`
            )
          }
        >
          Ask FieldFix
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
