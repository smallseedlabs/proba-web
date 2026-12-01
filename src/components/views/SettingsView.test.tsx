import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ActionsClient } from '../../lib/actions/client';
import type { Session, Workspace } from '../../lib/auth';
import { ActionsProvider } from '../../state/actions';
import { WorkspaceProvider } from '../../state/workspace';
import { DemoTransport } from '../../lib/demo';
import { ToastProvider } from '../ui/toast';
import { SettingsView } from './SettingsView';

const session: Session = {
  user: { id: 'u1', name: 'Alex Morgan', email: 'alex@acme.test', role: 'Admin' },
  workspaces: [{ id: 'ws-1', name: 'Acme Growth' }],
  token: 'tok-1',
  expiresAt: '2026-12-01T00:00:00Z',
};

const workspace: Workspace = { id: 'ws-1', name: 'Acme Growth' };

function renderSettings(client: ActionsClient | null) {
  return render(
    <ToastProvider>
      <WorkspaceProvider transport={new DemoTransport({ workspaceId: 'ws-1', latency: 0 })} onSessionExpired={vi.fn()}>
        <ActionsProvider client={client}>
          <SettingsView session={session} workspace={workspace} onSignOut={vi.fn()} />
        </ActionsProvider>
      </WorkspaceProvider>
    </ToastProvider>
  );
}

describe('SettingsView', () => {
  it('renders Billing & Spend Limits from GET /v1/billing/summary', async () => {
    const client = {
      getBillingSummary: vi.fn(async () => ({
        plan: 'Growth',
        currency: 'USD',
        monthlySpendCap: 5000,
        dailySpendCap: 250,
        monthToDateSpend: 1420.75,
      })),
    } as unknown as ActionsClient;

    renderSettings(client);

    expect(await screen.findByText('Growth')).toBeInTheDocument();
    expect(screen.getByText('$5,000')).toBeInTheDocument();
    expect(screen.getByText('$250')).toBeInTheDocument();
    expect(screen.getByText('$1,420.75')).toBeInTheDocument();
  });

  it('fails gracefully when billing summary is unavailable', async () => {
    const client = {
      getBillingSummary: vi.fn(async () => {
        throw new Error('503 unavailable');
      }),
    } as unknown as ActionsClient;

    renderSettings(client);

    expect(await screen.findByText('Billing and spend summary is currently unavailable.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
