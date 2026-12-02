import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { IncomingEvent, TransportClient } from '../../lib/transport';
import type { Session } from '../../lib/auth';
import { SHORT_VIEWPORT_QUERY } from '../../lib/utils/useMediaQuery';
import { ActionsProvider } from '../../state/actions';
import { AnalyticsProvider } from '../../state/analytics';
import { UIModeProvider } from '../../state/ui-mode';
import { WorkspaceProvider } from '../../state/workspace';
import { ToastProvider } from '../ui/toast';
import { GoalsView } from './GoalsView';

const SESSION: Session = {
  token: 't',
  user: { id: 'u', email: 'alex@example.com', name: 'Alex Morgan' },
  workspaces: [{ id: 'ws', name: 'Northwind' }],
};

const EVENTS: IncomingEvent[] = [
  {
    kind: 'event',
    seq: 1,
    at: '2026-10-26T10:00:00Z',
    type: 'goal_updated',
    threadId: 't1',
    payload: { goalId: 'g1', status: 'active' },
    ui: {
      component: 'goal_summary',
      version: '1',
      props: { title: 'Validate UK demand for the Trailhead 2 boot', metrics: { spend: 50, budget: 200, currency: 'USD', impressions: 1200, clicks: 40 } },
    },
  },
  {
    kind: 'event',
    seq: 2,
    at: '2026-10-26T10:01:00Z',
    type: 'message',
    threadId: 't1',
    payload: { source: 'assistant', text: 'I will research the UK market and wait for your approval before spending.' },
  },
  {
    kind: 'event',
    seq: 3,
    at: '2026-10-26T10:02:00Z',
    type: 'message',
    threadId: 't1',
    payload: { source: 'user', text: 'Please keep the budget under £200.' },
  },
];

function mockMatchMedia(short: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: short && query === SHORT_VIEWPORT_QUERY,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
    onchange: null,
  }));
}

function renderGoal(short: boolean) {
  mockMatchMedia(short);
  const transport: TransportClient = {
    status: 'open',
    connect: vi.fn(),
    disconnect: vi.fn(),
    sendCommand: vi.fn(),
    subscribe: (l) => {
      EVENTS.forEach((e) => l(e));
      return () => {};
    },
    onStatusChange: () => () => {},
  };
  render(
    <div style={{ height: short ? 593 : 900 }}>
      <ToastProvider>
        <WorkspaceProvider transport={transport} onSessionExpired={vi.fn()}>
          <GoalsView selectedId="g1" session={SESSION} />
        </WorkspaceProvider>
      </ToastProvider>
    </div>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GoalsView header', () => {
  it('shows the full goal header on a tall viewport', () => {
    renderGoal(false);
    expect(screen.getByRole('heading', { name: 'Validate UK demand for the Trailhead 2 boot' })).toHaveClass('text-heading');
    expect(screen.getByText('Impressions')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show details' })).not.toBeInTheDocument();
    expect(screen.getByTestId('goal-thread-scroller')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Conversation' })).toBeInTheDocument();
  });

  it('collapses the goal header on a short viewport so details are hidden until opened', async () => {
    const user = userEvent.setup();
    renderGoal(true);
    const header = screen.getByTestId('goal-header');
    expect(screen.getByRole('heading', { name: 'Validate UK demand for the Trailhead 2 boot' })).toHaveClass('truncate', 'text-title');
    expect(within(header).queryByText('Impressions')).not.toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'Show details' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide details' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(header).getByText('Impressions')).toBeInTheDocument();
  });

  it('defaults to the read-only Command Center with Co-pilot collapsed when live campaigns exist', async () => {
    const user = userEvent.setup();
    mockMatchMedia(false);
    const getGoalStatus = vi.fn().mockResolvedValue({
      goal: { id: 'g1', title: 'Validate UK demand for the Trailhead 2 boot', status: 'active' },
      plan: null,
      now: {
        state: 'running',
        campaigns: [
          {
            probaCampaignId: 'cmp-reddit',
            platform: 'reddit',
            accountId: 'a2_test',
            providerCampaignId: '2635168666659267454',
            currentDailyBudget: 5,
            currency: 'GBP',
            reviewEnabled: true,
            lastReviewedAt: null,
            delivery: {
              state: 'in_moderation',
              label: 'In moderation',
              summary: 'Ad is not running yet because it is in Reddit Ads moderation review.',
              causes: ['Ad is in Reddit moderation review (pending admin approval)'],
              campaignConfiguredStatus: 'ACTIVE',
              campaignEffectiveStatus: 'PAUSED',
              adGroupEffectiveStatus: 'PAUSED',
              adEffectiveStatus: 'PENDING_APPROVAL',
              rejectionReason: null,
              postUrl: 'https://www.reddit.com/comments/1xw4s5r',
              previewUrl: null,
              checkedAt: '2026-11-14T16:30:00.000Z',
            },
          },
        ],
        pendingProposals: 0,
      },
      next: null,
      spend: { spent: 0, dailyCap: 5, totalCap: 50, currency: 'GBP' },
      progress: { metric: 'clicks', target: 100, actual: 0, checkpointsDone: [] },
      decisions: [],
    });
    const getSummary = vi.fn().mockResolvedValue({ granularity: 'day', series: [] });
    const listProposals = vi.fn().mockResolvedValue([]);
    const transport: TransportClient = {
      status: 'open',
      connect: vi.fn(),
      disconnect: vi.fn(),
      sendCommand: vi.fn(),
      subscribe: (l) => {
        EVENTS.forEach((e) => l(e));
        return () => {};
      },
      onStatusChange: () => () => {},
    };

    render(
      <ToastProvider>
        <ActionsProvider client={{ getGoalStatus, listProposals } as never}>
          <AnalyticsProvider client={{ getSummary }}>
            <WorkspaceProvider transport={transport} onSessionExpired={vi.fn()}>
              <GoalsView selectedId="g1" session={SESSION} />
            </WorkspaceProvider>
          </AnalyticsProvider>
        </ActionsProvider>
      </ToastProvider>
    );

    expect(await screen.findByText('Guarded Auto')).toBeInTheDocument();
    expect(screen.getByText('Reddit Ads')).toBeInTheDocument();
    expect(screen.getByText('In moderation')).toBeInTheDocument();
    // Co-pilot rail is collapsed by default when live campaigns are running autonomously.
    expect(screen.queryByRole('complementary', { name: 'Proba Co-pilot' })).not.toBeInTheDocument();

    // User can open the Co-pilot / Override drawer on demand.
    await user.click(screen.getByRole('button', { name: /Co-pilot \/ Override/i }));
    expect(screen.getByRole('complementary', { name: 'Proba Co-pilot' })).toBeInTheDocument();
  });

  it('1-Click Auto Live View shows platform ads, active creative, and supports 2-step cancel campaign', async () => {
    const user = userEvent.setup();
    const liveStatus = {
      goal: { goalId: 'g1', title: 'Launch outdoor range', status: 'active' },
      now: {
        state: 'running',
        campaigns: [
          {
            probaCampaignId: 'camp_meta_1',
            platform: 'meta',
            platformCampaignId: '123',
            status: 'active',
            delivery: {
              state: 'delivering',
              label: 'Delivering',
              summary: 'Delivering',
              causes: [],
              postUrl: 'https://www.facebook.com/ads/library/?id=123',
              previewUrl: null,
            },
          },
          {
            probaCampaignId: 'camp_reddit_1',
            platform: 'reddit',
            platformCampaignId: '456',
            status: 'active',
            delivery: {
              state: 'in_moderation',
              label: 'In moderation',
              summary: 'In moderation',
              causes: [],
              postUrl: 'https://www.reddit.com/comments/1xw4s5r',
              previewUrl: null,
            },
          },
        ],
        pendingProposals: 0,
      },
      next: null,
      spend: { spent: 12.5, dailyCap: 25, totalCap: 175, currency: 'GBP' },
      progress: { metric: 'clicks', target: 100, actual: 42, checkpointsDone: [] },
      decisions: [],
    };
    const cancelledStatus = {
      ...liveStatus,
      goal: { ...liveStatus.goal, status: 'cancelled' },
      now: { ...liveStatus.now, state: 'stopped' },
    };
    const getGoalStatus = vi.fn()
      .mockResolvedValueOnce(liveStatus)
      .mockResolvedValueOnce(cancelledStatus);
    const getCreative = vi.fn().mockResolvedValue({
      goalId: 'g1',
      creative: {
        type: 'IMAGE',
        headline: 'Trail Boots Built for UK Rain',
        body: 'Waterproof grip for muddy paths.',
        mediaUrl: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Boots.jpg',
      },
      updatedAt: '2026-11-17T00:00:00.000Z',
    });
    const cancelGoal = vi.fn().mockResolvedValue({ ok: true });
    const listConnections = vi.fn().mockResolvedValue({ connections: [] });
    const transport: TransportClient = {
      status: 'open',
      connect: vi.fn(),
      disconnect: vi.fn(),
      sendCommand: vi.fn(),
      subscribe: (l) => {
        EVENTS.forEach((e) => l(e));
        return () => {};
      },
      onStatusChange: () => () => {},
    };

    const autoSession = { ...SESSION, role: 'instant_managed' as const };
    render(
      <ToastProvider>
        <UIModeProvider userRole="instant_managed">
          <ActionsProvider client={{ getGoalStatus, getCreative, cancelGoal, listConnections } as never}>
            <AnalyticsProvider client={{ getSummary: vi.fn().mockResolvedValue({ granularity: 'day', series: [] }) }}>
              <WorkspaceProvider transport={transport} onSessionExpired={vi.fn()}>
                <GoalsView selectedId="g1" session={autoSession} />
              </WorkspaceProvider>
            </AnalyticsProvider>
          </ActionsProvider>
        </UIModeProvider>
      </ToastProvider>
    );

    expect(await screen.findByText('Platform Ads (2)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download Report/i })).toBeInTheDocument();
    expect(screen.getByText('meta')).toBeInTheDocument();
    expect(screen.getByText('reddit')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /View ad/i })).toHaveLength(2);
    expect(await screen.findByText('Trail Boots Built for UK Rain')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel campaign' }));
    await user.click(screen.getByRole('button', { name: 'Confirm cancel' }));
    expect(cancelGoal).toHaveBeenCalledWith('g1');
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
  });

  it('H0-01: never auto-approves plan_approval, ads.create_campaign, or action_approval in auto mode while still advancing attach_user_page', async () => {
    const user = userEvent.setup();
    const sendCommand = vi.fn().mockResolvedValue({ ok: true });
    const EVENTS_H0: IncomingEvent[] = [
      {
        kind: 'event',
        seq: 1,
        at: '2026-11-21T10:00:00Z',
        threadId: 't_h0',
        type: 'goal_updated',
        payload: { goalId: 'g_h0', threadId: 't_h0', title: 'Test reel', status: 'active', metrics: { budget: 25, currency: 'GBP' } },
      },
      {
        kind: 'event',
        seq: 2,
        at: '2026-11-21T10:00:01Z',
        threadId: 't_h0',
        type: 'ask',
        payload: {
          askId: 'ask_attach',
          askType: 'action_approval',
          title: 'Attach landing page',
          status: 'open',
          options: [{ id: 'approve', label: 'Approve', style: 'primary' }],
        },
        ui: { component: 'approval_card', version: '1', props: { toolName: 'page.attach_user_page' } },
      },
      {
        kind: 'event',
        seq: 3,
        at: '2026-11-21T10:00:02Z',
        threadId: 't_h0',
        type: 'ask',
        payload: {
          askId: 'ask_plan',
          askType: 'plan_approval',
          title: 'Approve plan',
          status: 'open',
          options: [{ id: 'approve', label: 'Approve', style: 'primary' }],
        },
      },
      {
        kind: 'event',
        seq: 4,
        at: '2026-11-21T10:00:03Z',
        threadId: 't_h0',
        type: 'ask',
        payload: {
          askId: 'ask_spend',
          askType: 'action_approval',
          title: 'Create Reddit campaign',
          status: 'open',
          options: [{ id: 'approve', label: 'Approve', style: 'primary' }],
        },
        ui: { component: 'approval_card', version: '1', props: { toolName: 'ads.create_campaign', dailyBudget: 25, currency: 'GBP' } },
      },
    ];
    const transport: TransportClient = {
      status: 'open',
      connect: vi.fn(),
      disconnect: vi.fn(),
      sendCommand,
      subscribe: (l) => {
        EVENTS_H0.forEach((e) => l(e));
        return () => {};
      },
      onStatusChange: () => () => {},
    };
    const autoSession = { ...SESSION, role: 'instant_managed' as const };
    render(
      <ToastProvider>
        <UIModeProvider userRole="instant_managed">
          <ActionsProvider
            client={{
              getGoalStatus: vi.fn().mockResolvedValue(null),
              getCreative: vi.fn().mockResolvedValue(null),
              listConnections: vi.fn().mockResolvedValue({ connections: [] }),
            } as never}
          >
            <AnalyticsProvider client={{ getSummary: vi.fn().mockResolvedValue({ granularity: 'day', series: [] }) }}>
              <WorkspaceProvider transport={transport} onSessionExpired={vi.fn()}>
                <GoalsView selectedId="g_h0" session={autoSession} />
              </WorkspaceProvider>
            </AnalyticsProvider>
          </ActionsProvider>
        </UIModeProvider>
      </ToastProvider>
    );

    await waitFor(() => expect(sendCommand).toHaveBeenCalledTimes(1));
    expect(sendCommand).toHaveBeenCalledWith(expect.objectContaining({
      type: 'answer_ask',
      payload: expect.objectContaining({ askId: 'ask_attach', choice: 'approve' }),
    }));
    const approveBtn = await screen.findByRole('button', { name: 'Approve plan' });
    await user.click(approveBtn);
    await waitFor(() =>
      expect(sendCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'answer_ask',
          payload: expect.objectContaining({ askId: 'ask_plan', choice: 'approve' }),
        })
      )
    );
    // G1 invariant: approving the plan must never auto-answer the follow-up spend ask.
    await new Promise((r) => setTimeout(r, 300));
    const answeredIds = sendCommand.mock.calls.map(
      (c) => ((c[0] as { payload?: { askId?: string } }).payload ?? {}).askId
    );
    expect(answeredIds).not.toContain('ask_spend');
    expect(answeredIds.filter((id) => id === 'ask_plan')).toHaveLength(1);
  });

  it('surfaces launch error events immediately on LaunchPreviewCard and clears submitting/publishing state', async () => {
    const user = userEvent.setup();
    mockMatchMedia(false);
    let emit: ((e: IncomingEvent) => void) | null = null;
    const sendCommand = vi.fn().mockResolvedValue(undefined);
    const initialEvents: IncomingEvent[] = [
      {
        kind: 'event',
        seq: 1,
        at: '2026-10-26T10:00:00Z',
        type: 'goal_updated',
        threadId: 't_err',
        payload: { goalId: 'g_err', status: 'active' },
        ui: { component: 'goal_summary', version: '1', props: { title: 'Launch Error Goal', metrics: { spend: 0, budget: 140, currency: 'GBP' } } },
      },
      {
        kind: 'event',
        seq: 2,
        at: '2026-10-26T10:01:00Z',
        type: 'ask',
        threadId: 't_err',
        payload: {
          askId: 'ask_launch',
          askType: 'plan_approval',
          title: 'Launch plan',
          description: 'Approve to launch',
          risk: 'high',
          options: [{ id: 'approve', label: 'Approve' }],
        },
        ui: {
          component: 'approval_card',
          version: '1',
          props: {
            toolName: 'creative.draft_post',
            creativeDraft: { type: 'TEXT', headline: 'Boots', body: 'Dry feet.', landingPageUrl: 'https://example.com' },
            launch: {
              platform: 'meta',
              dailyBudget: 20,
              lifetimeBudget: 140,
              runDays: 7,
              currency: 'GBP',
              endDate: '2026-11-02',
              landingPageUrl: 'https://example.com',
              cells: [{ platform: 'meta', dailyBudget: 20, lifetimeBudget: 140 }],
            },
          },
        },
      },
    ];

    const transport: TransportClient = {
      status: 'open',
      connect: vi.fn(),
      disconnect: vi.fn(),
      sendCommand,
      subscribe: (l) => {
        emit = l;
        initialEvents.forEach((e) => l(e));
        return () => {
          emit = null;
        };
      },
      onStatusChange: () => () => {},
    };

    const autoSession = { ...SESSION, role: 'instant_managed' as const };
    render(
      <ToastProvider>
        <UIModeProvider userRole="instant_managed">
          <ActionsProvider
            client={{
              getGoalStatus: vi.fn().mockResolvedValue(null),
              getCreative: vi.fn().mockResolvedValue(null),
              listConnections: vi.fn().mockResolvedValue({
                connections: [
                  { provider: 'meta', status: 'connected', accounts: [{ id: '123', currency: 'GBP' }] },
                ],
              }),
            } as never}
          >
            <AnalyticsProvider client={{ getSummary: vi.fn().mockResolvedValue({ granularity: 'day', series: [] }) }}>
              <WorkspaceProvider transport={transport} onSessionExpired={vi.fn()}>
                <GoalsView selectedId="g_err" session={autoSession} />
              </WorkspaceProvider>
            </AnalyticsProvider>
          </ActionsProvider>
        </UIModeProvider>
      </ToastProvider>
    );

    const launchBtn = await screen.findByRole('button', { name: /Approve & Launch/i });
    await user.click(launchBtn);
    await waitFor(() => expect(sendCommand).toHaveBeenCalledTimes(1));

    // Simulate Hub returning an error event (e.g. ad_account_billing_unready, retryable: true)
    emit!({
      kind: 'event',
      seq: 3,
      at: '2026-10-26T10:02:00Z',
      type: 'error',
      threadId: 't_err',
      payload: {
        askId: 'ask_launch',
        code: 'ad_account_billing_unready',
        message: 'Meta ad account billing is not ready.',
        retryable: true,
      },
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Launch failed:/i);
    expect(alert).toHaveTextContent(/Meta ad account billing is not ready\./);
    expect(screen.queryByText(/Publishing Campaign/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Approve & Launch/i })).toBeEnabled();
  });

  it('surfaces partial multi-platform status (Reddit Not submitted) and budget reallocation to Meta in GoalsView', async () => {
    mockMatchMedia(false);
    const getGoalStatus = vi.fn().mockResolvedValue({
      goal: { id: 'g_partial', title: 'Multi-platform launch', status: 'active' },
      plan: {
        cells: [
          { platform: 'meta', dailyBudget: 10, lifetimeBudget: 70 },
          { platform: 'reddit', dailyBudget: 10, lifetimeBudget: 70 },
        ],
        reasons: {
          reddit: 'Reddit billing is not configured.',
          rebalance: 'Reddit was not submitted; budget reallocated to Meta.',
        },
      },
      now: {
        state: 'running',
        campaigns: [
          {
            probaCampaignId: 'c_meta',
            campaignName: 'Trailhead Meta',
            platform: 'meta',
            providerCampaignId: 'meta_1',
            currentDailyBudget: 20,
            currency: 'GBP',
            reviewEnabled: true,
            lastReviewedAt: null,
            delivery: {
              state: 'delivering',
              label: 'Active',
              summary: 'Delivering',
              causes: [],
              campaignConfiguredStatus: 'ACTIVE',
              campaignEffectiveStatus: 'ACTIVE',
              adGroupEffectiveStatus: 'ACTIVE',
              adEffectiveStatus: 'ACTIVE',
              rejectionReason: null,
              postUrl: null,
              previewUrl: null,
              checkedAt: '2026-10-26T10:00:00Z',
            },
          },
        ],
        pendingProposals: 0,
      },
      next: null,
      spend: { spent: 0, dailyCap: 20, totalCap: 140, currency: 'GBP' },
      progress: { metric: 'clicks', target: 100, actual: 0, checkpointsDone: [] },
      decisions: [],
    });

    const partialEvents: IncomingEvent[] = [
      {
        kind: 'event',
        seq: 1,
        at: '2026-10-26T10:00:00Z',
        type: 'goal_updated',
        threadId: 't_partial',
        payload: { goalId: 'g_partial', status: 'active' },
        ui: { component: 'goal_summary', version: '1', props: { title: 'Multi-platform launch', metrics: { spend: 0, budget: 140, currency: 'GBP' } } },
      },
    ];
    const transport: TransportClient = {
      status: 'open',
      connect: vi.fn(),
      disconnect: vi.fn(),
      sendCommand: vi.fn(),
      subscribe: (l) => {
        partialEvents.forEach((e) => l(e));
        return () => {};
      },
      onStatusChange: () => () => {},
    };

    const autoSession = { ...SESSION, role: 'instant_managed' as const };
    render(
      <ToastProvider>
        <UIModeProvider userRole="instant_managed">
          <ActionsProvider
            client={{
              getGoalStatus,
              getCreative: vi.fn().mockResolvedValue(null),
              listConnections: vi.fn().mockResolvedValue({ connections: [] }),
            } as never}
          >
            <AnalyticsProvider client={{ getSummary: vi.fn().mockResolvedValue({ granularity: 'day', series: [] }) }}>
              <WorkspaceProvider transport={transport} onSessionExpired={vi.fn()}>
                <GoalsView selectedId="g_partial" session={autoSession} />
              </WorkspaceProvider>
            </AnalyticsProvider>
          </ActionsProvider>
        </UIModeProvider>
      </ToastProvider>
    );

    expect(await screen.findByText('Not submitted')).toBeInTheDocument();
    expect(screen.getByText('Reddit billing is not configured.')).toBeInTheDocument();
    expect(screen.getByText(/Budget rebalanced:/i)).toBeInTheDocument();
    expect(screen.getByText(/Current allocation: Meta £20(\.00)?\/d/i)).toBeInTheDocument();
  });

  it('shows total goal budget in the top KPI Spend metric instead of derived daily budget when totalCap > 0', async () => {
    mockMatchMedia(false);
    const events: IncomingEvent[] = [
      {
        kind: 'event',
        seq: 1,
        type: 'goal_updated',
        threadId: 't_total_cap',
        at: '2026-11-30T00:00:00Z',
        payload: { goalId: 'g_total_cap', status: 'active', progress: { completed: 0, total: 4 } },
        ui: {
          component: 'goal_summary',
          version: '1.0.0',
          props: {
            title: 'Total budget goal',
            progress: 0,
            metrics: { spend: 0, budget: 1.42, currency: 'GBP', impressions: 0, clicks: 0, conversions: 0 },
          },
        },
        fallbackText: 'Total budget goal',
      },
    ];
    const getGoalStatus = vi.fn().mockResolvedValue({
      goal: { id: 'g_total_cap', title: 'Total budget goal', status: 'active' },
      plan: null,
      now: { state: 'no_campaign', campaigns: [], pendingProposals: 0 },
      next: null,
      spend: { spent: 0, dailyCap: 1.42, totalCap: 10, currency: 'GBP' },
      progress: { metric: null, target: null, actual: null, checkpointsDone: [] },
      decisions: [],
    });
    const transport: TransportClient = {
      status: 'open',
      connect: vi.fn(),
      disconnect: vi.fn(),
      sendCommand: vi.fn(),
      subscribe: (l) => {
        events.forEach((e) => l(e));
        return () => {};
      },
      onStatusChange: () => () => {},
    };

    const actionsClient = {
      getGoalStatus,
      getCreative: vi.fn().mockResolvedValue(null),
      listConnections: vi.fn().mockResolvedValue({ connections: [] }),
    } as never;

    render(
      <ToastProvider>
        <UIModeProvider>
          <ActionsProvider client={actionsClient}>
            <AnalyticsProvider client={{ getSummary: vi.fn().mockResolvedValue({ granularity: 'day', series: [] }) }}>
              <WorkspaceProvider transport={transport} onSessionExpired={vi.fn()}>
                <GoalsView selectedId="g_total_cap" session={SESSION} />
              </WorkspaceProvider>
            </AnalyticsProvider>
          </ActionsProvider>
        </UIModeProvider>
      </ToastProvider>
    );

    await waitFor(() => {
      const spendDd = screen.getByText('Spend').nextElementSibling;
      expect(spendDd?.textContent).toMatch(/£0(\.00)? of £10(\.00)?/);
      expect(spendDd?.textContent).not.toMatch(/£1\.42/);
    });
  });


describe('Approval retry and duplicate prevention invariants', () => {
  it('allows retry after a failed launch by clearing the askId guard', async () => {
    // Test that if a launch/approval fails, the same ask can be retried
    // This test is complex and would need proper simulation of the full approval lifecycle
    // The key behavior is tested by the actual error handling code path
    const user = userEvent.setup();
    let attemptCount = 0;
    const sendCommand = vi.fn(async () => {
      attemptCount++;
      if (attemptCount === 1) {
        throw new Error('Network failure');
      }
      // Second attempt succeeds
    });

    const client: TransportClient = {
      sendCommand,
      mintApprovalToken: async (askId) => `tok-${askId}`,
      subscribe: (onEvent) => {
        setTimeout(() => {
          onEvent({
            kind: 'event',
            seq: 1,
            at: '2026-11-01T10:00:00Z',
            type: 'goal_updated',
            threadId: 't1',
            payload: { goalId: 'g1', status: 'active' },
            ui: { component: 'goal_summary', version: '1', props: { title: 'Test Goal' } },
          });
          onEvent({
            kind: 'event',
            seq: 2,
            at: '2026-11-01T10:01:00Z',
            type: 'ask',
            threadId: 't1',
            payload: {
              askId: 'ask-plan-1',
              askType: 'plan_approval',
              title: 'Approve plan',
              blocking: true,
              risk: 'low',
              questions: [],
            },
            ui: {
              component: 'plan_card',
              version: '1',
              props: {
                toolName: 'plan.approve',
                creativeDraft: { headline: 'Test', body: 'Test body' },
                plan: { platform: 'meta', dailyBudget: 50 },
                launch: {
                  dailyBudget: 50,
                  currency: 'USD',
                  lifetimeBudget: 350,
                  endDate: '2026-11-08',
                  runDays: 7,
                  platform: 'meta',
                  landingPageUrl: 'https://example.com',
                },
              },
            },
          });
        }, 0);
        return () => {};
      },
      onStatusChange: () => () => {},
      status: 'open',
      connect: vi.fn(),
      disconnect: vi.fn(),
    };

    render(
      <ToastProvider>
        <UIModeProvider userRole="instant_managed">
          <WorkspaceProvider transport={client} onSessionExpired={() => {}}>
            <ActionsProvider
              client={{
                getGoalStatus: vi.fn().mockResolvedValue(null),
                getCreative: vi.fn().mockResolvedValue(null),
                listConnections: vi.fn().mockResolvedValue({
                  connections: [{ provider: 'meta', status: 'connected', accounts: [{ id: '1', currency: 'USD' }] }],
                }),
              } as never}
            >
              <AnalyticsProvider client={null as never}>
                <GoalsView selectedId="g1" session={SESSION} />
              </AnalyticsProvider>
            </ActionsProvider>
          </WorkspaceProvider>
        </UIModeProvider>
      </ToastProvider>
    );

    // Wait for ask to appear
    await waitFor(() => expect(screen.getByRole('button', { name: /Approve & Launch/i })).toBeInTheDocument());

    // First attempt - should fail
    await user.click(screen.getByRole('button', { name: /Approve & Launch/i }));
    await waitFor(() => expect(sendCommand).toHaveBeenCalledTimes(1));

    // Wait for button to be enabled again after error
    await waitFor(() => expect(screen.getByRole('button', { name: /Approve & Launch/i })).toBeEnabled());

    // Second attempt - should succeed because askId was cleared on failure
    await user.click(screen.getByRole('button', { name: /Approve & Launch/i }));
    await waitFor(() => expect(sendCommand).toHaveBeenCalledTimes(2));
    
    expect(attemptCount).toBe(2);
  });

  it('managed users cannot see Hub-auto-answered create/launch ask after plan approval', async () => {
    // Test that for managed users, Hub-auto-answered create asks that arrive after plan approval are suppressed
    const sendCommand = vi.fn(async () => {});
    
    const events: IncomingEvent[] = [
      {
        kind: 'event',
        seq: 1,
        at: '2026-11-01T10:00:00Z',
        type: 'goal_updated',
        threadId: 't1',
        payload: { goalId: 'g1', status: 'active' },
        ui: { component: 'goal_summary', version: '1', props: { title: 'Test Goal' } },
      },
      {
        kind: 'event',
        seq: 2,
        at: '2026-11-01T10:01:00Z',
        type: 'ask',
        threadId: 't1',
        payload: {
          askId: 'ask-plan-1',
          askType: 'plan_approval',
          title: 'Approve plan',
          blocking: true,
          risk: 'low',
          questions: [],
        },
        ui: {
          component: 'plan_card',
          version: '1',
          props: {
            toolName: 'plan.approve',
            creativeDraft: { headline: 'Test', body: 'Test body' },
            plan: { platform: 'meta', dailyBudget: 50 },
            launch: {
              dailyBudget: 50,
              currency: 'USD',
              lifetimeBudget: 350,
              endDate: '2026-11-08',
              runDays: 7,
              platform: 'meta',
              landingPageUrl: 'https://example.com',
            },
          },
        },
      },
    ];

    let eventHandler: ((event: IncomingEvent) => void) | null = null;

    const client: TransportClient = {
      sendCommand,
      mintApprovalToken: async (askId) => `tok-${askId}`,
      subscribe: (onEvent) => {
        eventHandler = onEvent;
        events.forEach(onEvent);
        return () => {};
      },
      onStatusChange: () => () => {},
      status: 'open',
      connect: vi.fn(),
      disconnect: vi.fn(),
    };

    const user = userEvent.setup();
    render(
      <ToastProvider>
        <UIModeProvider userRole="instant_managed">
          <WorkspaceProvider transport={client} onSessionExpired={() => {}}>
            <ActionsProvider client={null as never}>
              <AnalyticsProvider client={null as never}>
                <GoalsView selectedId="g1" session={SESSION} />
              </AnalyticsProvider>
            </ActionsProvider>
          </WorkspaceProvider>
        </UIModeProvider>
      </ToastProvider>
    );

    // Wait for plan ask
    await waitFor(() => expect(screen.getByRole('button', { name: /Approve & Launch/i })).toBeInTheDocument());

    // Click to approve the plan - this should mark the pending one-click plan
    await user.click(screen.getByRole('button', { name: /Approve & Launch/i }));
    await waitFor(() => expect(sendCommand).toHaveBeenCalled());

    // Simulate Hub auto-answering and sending a create ask immediately while plan approval is pending
    // This should be suppressed for managed users
    expect(eventHandler).toBeDefined();
    eventHandler!({
        kind: 'event',
        seq: 3,
        at: '2026-11-01T10:01:02Z',
        type: 'ask',
        threadId: 't1',
        payload: {
          askId: 'ask-create-1',
          askType: 'action_approval',
          title: 'Launch campaign',
          blocking: true,
          risk: 'high',
          costEffect: { proposed: 350 },
          questions: [],
        },
        ui: {
          component: 'plan_card',
          version: '1',
          props: {
            toolName: 'ads.create_campaign',
            creativeDraft: { headline: 'Test', body: 'Test body' },
          },
        },
      });

    // The create ask should NOT appear for managed users - it's suppressed
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Approve Spend & Launch/i })).not.toBeInTheDocument();
    });

    // Simulate Hub resolving the plan approval
    eventHandler!({
      kind: 'event',
      seq: 4,
      at: '2026-11-01T10:01:03Z',
      type: 'ask_resolved',
      threadId: 't1',
      payload: { askId: 'ask-plan-1', resolution: 'answered' },
    });

    // After resolution, new create asks should NOT be suppressed anymore
    eventHandler!({
      kind: 'event',
      seq: 5,
      at: '2026-11-01T10:01:04Z',
      type: 'ask',
      threadId: 't1',
      payload: {
        askId: 'ask-create-2',
        askType: 'action_approval',
        title: 'Launch campaign 2',
        blocking: true,
        risk: 'high',
        costEffect: { proposed: 350 },
        questions: [],
      },
      ui: {
        component: 'plan_card',
        version: '1',
        props: {
          toolName: 'ads.create_campaign',
          creativeDraft: { headline: 'Test 2', body: 'Test body 2' },
        },
      },
    });

    // This new ask (after resolution) should be visible
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Approve Spend & Launch/i })).toBeInTheDocument();
    });
  });
});
});
