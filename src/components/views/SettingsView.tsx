import { useEffect, useState, type ReactNode } from 'react';
import { CircleCheck, LogOut } from 'lucide-react';
import type { BillingSummary } from '../../lib/actions/client';
import type { Session, Workspace } from '../../lib/auth';
import { formatCurrency } from '../../lib/utils/format';
import { useActionsClient } from '../../state/actions';
import { useWorkspace } from '../../state/workspace';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardBody, CardHeader } from '../ui/card';
import { Spinner } from '../ui/feedback';
import { Page, PageHeader } from './common';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[200px_1fr] sm:gap-4">
      <dt className="text-body text-muted-foreground">{label}</dt>
      <dd className="text-body font-medium text-foreground">{children}</dd>
    </div>
  );
}

const GUARDRAILS = [
  { title: 'Plan approval', body: 'Every new plan needs approval from your team before anything launches.' },
  { title: 'Spend approval', body: 'Any change to budgets or bids is proposed to you first and only applied once approved.' },
  { title: 'Spend caps', body: 'Campaign and daily caps are enforced on every action and can never be exceeded automatically.' },
  { title: 'Audit trail', body: 'Every plan, decision and change is recorded in Activity.' },
  { title: 'Pause and emergency stop', body: 'Pause all activity or stop every campaign at any time from the top bar.' },
];

function BillingSummaryCard() {
  const client = useActionsClient();
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>(
    client?.getBillingSummary ? 'loading' : 'unavailable'
  );

  useEffect(() => {
    if (!client?.getBillingSummary) {
      setStatus('unavailable');
      return;
    }
    const controller = new AbortController();
    setStatus('loading');
    void (async () => {
      try {
        const data = await client.getBillingSummary!(controller.signal);
        if (!controller.signal.aborted) {
          setSummary(data);
          setStatus('ready');
        }
      } catch (err) {
        if ((err as { name?: string }).name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setStatus('unavailable');
        }
      }
    })();
    return () => controller.abort();
  }, [client]);

  const currency = summary?.currency ?? 'USD';
  const plan = summary?.plan ?? summary?.workspacePlan ?? summary?.planName ?? summary?.tier ?? null;
  const monthlyCap = summary?.monthlySpendCap ?? summary?.monthlyCap ?? summary?.monthly_spend_cap ?? null;
  const dailyCap = summary?.dailySpendCap ?? summary?.dailyCap ?? summary?.daily_spend_cap ?? null;
  const mtdSpend = summary?.monthToDateSpend ?? summary?.mtdSpend ?? summary?.month_to_date_spend ?? null;

  return (
    <Card>
      <CardHeader
        titleAs="h2"
        title="Billing & Spend Limits"
        description="Your workspace plan, active spend caps, and month-to-date spend."
      />
      <CardBody>
        {status === 'loading' && <Spinner label="Loading billing summary" />}
        {status === 'unavailable' && (
          <p className="text-body text-muted-foreground">Billing and spend summary is currently unavailable.</p>
        )}
        {status === 'ready' && summary && (
          <dl className="divide-y">
            <Row label="Workspace Plan">{plan ?? '—'}</Row>
            <Row label="Monthly Spend Cap">{monthlyCap !== null ? formatCurrency(monthlyCap, currency) : 'No cap set'}</Row>
            <Row label="Daily Spend Cap">{dailyCap !== null ? formatCurrency(dailyCap, currency) : 'No cap set'}</Row>
            <Row label="Month-to-Date Spend">{mtdSpend !== null ? formatCurrency(mtdSpend, currency) : '—'}</Row>
          </dl>
        )}
      </CardBody>
    </Card>
  );
}

export function SettingsView({ session, workspace, onSignOut }: { session: Session; workspace: Workspace; onSignOut: () => void }) {
  const { state } = useWorkspace();
  const connection =
    state.connection === 'open' ? 'Connected' : state.connection === 'reconnecting' ? 'Reconnecting' : state.connection === 'connecting' ? 'Connecting' : 'Disconnected';

  return (
    <Page className="max-w-4xl">
      <PageHeader title="Settings" description="Your account, workspace and the controls that govern what Proba can do." />
      <div className="mt-8 space-y-6">
        <Card>
          <CardHeader titleAs="h2" title="Account" description="Your profile is managed by your organisation." />
          <CardBody>
            <dl className="divide-y">
              <Row label="Name">{session.user.name}</Row>
              <Row label="Email">{session.user.email}</Row>
              {session.user.role && <Row label="Role">{session.user.role}</Row>}
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader titleAs="h2" title="Workspace" />
          <CardBody>
            <dl className="divide-y">
              <Row label="Name">{workspace.name}</Row>
              <Row label="Workspaces you can access">{session.workspaces.length}</Row>
              <Row label="Connection">
                <Badge tone={state.connection === 'open' ? 'success' : 'warning'} dot>
                  {connection}
                </Badge>
              </Row>
            </dl>
          </CardBody>
        </Card>

        <BillingSummaryCard />

        <Card>
          <CardHeader titleAs="h2" title="Guardrails" description="These controls are enforced by Proba on every action and cannot be overridden by the AI." />
          <CardBody>
            <ul className="divide-y">
              {GUARDRAILS.map((g) => (
                <li key={g.title} className="flex gap-3 py-3">
                  <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <div>
                    <p className="text-body font-medium text-foreground">{g.title}</p>
                    <p className="text-body text-muted-foreground">{g.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            titleAs="h2"
            title="Session"
            description="Signing out ends your session on this device."
            actions={
              <Button variant="outline" onClick={onSignOut}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </Button>
            }
            className="border-b-0"
          />
        </Card>
      </div>
    </Page>
  );
}
