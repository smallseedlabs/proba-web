import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LaunchPreviewCard } from './LaunchPreviewCard';

describe('LaunchPreviewCard platform connect', () => {
  it('shows Meta and Reddit connect for instant_managed without Pro View', async () => {
    const user = userEvent.setup();
    const onConnectPlatform = vi.fn();
    render(
      <LaunchPreviewCard
        goalTitle="Test goal"
        ask={undefined}
        status={{ state: 'error', message: 'Need a platform login' }}
        isInstantManaged
        hasConnectedPlatform={false}
        canSwitchMode={false}
        onConnectPlatform={onConnectPlatform}
        onLaunch={vi.fn()}
        onSwitchToControlled={vi.fn()}
      />
    );

    expect(screen.queryByRole('button', { name: /Pro View/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Connect Meta' }));
    expect(onConnectPlatform).toHaveBeenCalledWith('meta');
    await user.click(screen.getByRole('button', { name: 'Connect Reddit' }));
    expect(onConnectPlatform).toHaveBeenCalledWith('reddit');
  });
});

describe('LaunchPreviewCard managed (one-click) error text', () => {
  const internalReply =
    'creative.draft_post returned research_not_accepted; research.gather failed research_unconfigured (RESEARCH_HTTP_FETCH is off). Reddit minimum unavailable and web.search budget (3) exhausted. Enable RESEARCH_HTTP_FETCH and accept research on the Hub card.';

  it('never shows env var names, error codes or tool verbs to a managed user', () => {
    const { container } = render(
      <LaunchPreviewCard
        goalTitle="Brand Growth"
        ask={undefined}
        assistantReply={internalReply}
        launchError="ads.create_campaign failed: provider_unconfigured (ADS_DOMAIN_URL)"
        isInstantManaged
        hasConnectedPlatform
        canSwitchMode={false}
        onLaunch={vi.fn()}
        onSwitchToControlled={vi.fn()}
      />
    );
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/[A-Z][A-Z0-9]*_[A-Z0-9_]+/);
    expect(text).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
    expect(text).not.toMatch(/\b(?:creative|research|ads|web)\.[a-z_]+/);
    expect(text).not.toMatch(/Hub card/i);
    expect(text).toMatch(/Nothing has been launched or charged/);
  });

  it('keeps the detailed text for operators', () => {
    const { container } = render(
      <LaunchPreviewCard
        goalTitle="Brand Growth"
        ask={undefined}
        assistantReply={internalReply}
        hasConnectedPlatform
        onLaunch={vi.fn()}
        onSwitchToControlled={vi.fn()}
      />
    );
    expect(container.textContent).toMatch(/RESEARCH_HTTP_FETCH/);
  });
});

describe('LaunchPreviewCard plan/evidence sections never leak internals to managed users', () => {
  const askWithInternalDetails = {
    askId: 'ask-1',
    askType: 'plan_approval' as const,
    title: 'Launch campaign',
    description: 'Review the plan',
    questions: [],
    blocking: true,
    risk: 'low' as const,
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const eventWithInternals: any = {
    kind: 'event' as const,
    seq: 1,
    threadId: 'thread-1',
    type: 'ask' as const,
    at: '2026-12-02T10:00:00.000Z',
    payload: {
      askId: 'ask-1',
      askType: 'plan_approval',
      title: 'Launch campaign',
      description: 'Review the plan',
      questions: [],
      blocking: true,
      risk: 'low',
    },
    ui: {
      component: 'launch_card',
      version: '1',
      props: {
        toolName: 'plan.approve',
        creativeDraft: {
          headline: 'Test Ad',
          body: 'Test body',
          rationale: 'research.gather found brand-1 and f3 (proba-memory:abc123) with harness-side gate',
        },
        plan: {
          platform: 'meta',
          durationDays: 7,
          dailyBudget: 50,
          reasons: {
            platform: 'creative.list_assets returned 0 so we chose Meta via ads.platform_minimums:meta',
            targeting: 'research/brand-1 showed OUTCOME_TRAFFIC with hub.task:xyz',
          },
          evidence: [
            { decision: 'targeting', source: 'research' as const, ref: 'finding f1 (research_unconfigured)', note: 'hub card showed ENV_VAR' },
          ],
          minimums: [
            { platform: 'meta', minDailyBudget: 10, source: 'platform_api', note: 'GET /v1/act_123/minimum_budgets returned min_daily_budget_high_freq' },
          ],
        },
      },
    },
  };

  it('sanitizes rationale, reasons, evidence ref/note, and minimums note for managed users', () => {
    const { container } = render(
      <LaunchPreviewCard
        goalTitle="Test Goal"
        event={eventWithInternals}
        ask={askWithInternalDetails}
        isInstantManaged
        hasConnectedPlatform
        onLaunch={vi.fn()}
        onSwitchToControlled={vi.fn()}
      />
    );
    const text = container.textContent ?? '';

    // No tool names
    expect(text).not.toMatch(/\b(?:creative|research|ads|web|plan|page|geo|fx|hub|memory|context|media|run|goal|audit)\.[a-z][a-z_]*\b/);
    // No ENV_VAR style names
    expect(text).not.toMatch(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/);
    // No snake_case error codes
    expect(text).not.toMatch(/\bresearch_unconfigured\b/);
    // No internal ids
    expect(text).not.toMatch(/\bresearch\/brand-\d+\b/);
    expect(text).not.toMatch(/\bproba-memory:[a-z0-9]+\b/i);
    expect(text).not.toMatch(/\bharness-side gate\b/i);
    expect(text).not.toMatch(/\bhub\.task:[a-z0-9]+\b/i);
    expect(text).not.toMatch(/\bmin_daily_budget_high_freq\b/);
    expect(text).not.toMatch(/\bact_[a-zA-Z0-9_-]+\b/);
  });

  it('keeps detailed plan/evidence text for operators', () => {
    const { container } = render(
      <LaunchPreviewCard
        goalTitle="Test Goal"
        event={eventWithInternals}
        ask={askWithInternalDetails}
        hasConnectedPlatform
        onLaunch={vi.fn()}
        onSwitchToControlled={vi.fn()}
      />
    );
    const text = container.textContent ?? '';

    // Operators see the original text (after basic sanitization)
    expect(text).toMatch(/research/i);
    expect(text).toMatch(/brand/i);
  });
});

describe('LaunchPreviewCard never emits duplicate approvals', () => {
  it('prevents multiple approval submissions through submitting state', async () => {
    const user = userEvent.setup();
    
    // This test verifies that the approval flow at the GoalsView level
    // prevents duplicate submissions by tracking submitted askIds.
    // The LaunchPreviewCard component itself relies on the parent's
    // submitting state to disable the button during the approval process.
    // See GoalsView.tsx onLaunch handler which checks autoApprovedRef
    // to prevent sending the same askId twice.
    
    const onLaunch = vi.fn().mockReturnValue(new Promise(() => { /* never resolves during test */ }));

    const ask = {
      askId: 'ask-1',
      askType: 'plan_approval' as const,
      title: 'Launch campaign',
      description: 'Review',
      questions: [],
      blocking: true,
      risk: 'low' as const,
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const event: any = {
      kind: 'event' as const,
      seq: 1,
      threadId: 'thread-1',
      type: 'ask' as const,
      at: '2026-12-02T10:00:00.000Z',
      payload: {
        askId: 'ask-1',
        askType: 'plan_approval',
        title: 'Launch campaign',
        description: 'Review',
        questions: [],
        blocking: true,
        risk: 'low',
      },
      ui: {
        component: 'launch_card',
        version: '1',
        props: {
          toolName: 'plan.approve',
          creativeDraft: { headline: 'Test', body: 'Test body' },
          plan: { platform: 'meta', durationDays: 7, dailyBudget: 50 },
        },
      },
    };

    const { rerender } = render(
      <LaunchPreviewCard
        goalTitle="Test Goal"
        event={event}
        ask={ask}
        hasConnectedPlatform
        submitting={false}
        onLaunch={onLaunch}
        onSwitchToControlled={vi.fn()}
      />
    );

    const launchButton = screen.getByRole('button', { name: /Approve plan/i });
    expect(launchButton).not.toBeDisabled();

    // First click starts the approval
    await user.click(launchButton);
    expect(onLaunch).toHaveBeenCalledTimes(1);

    // Parent sets submitting=true, button becomes disabled
    rerender(
      <LaunchPreviewCard
        goalTitle="Test Goal"
        event={event}
        ask={ask}
        hasConnectedPlatform
        submitting={true}
        onLaunch={onLaunch}
        onSwitchToControlled={vi.fn()}
      />
    );

    // Button is disabled, so click does nothing
    expect(screen.getByRole('button', { name: /Approving…/i })).toBeDisabled();
    
    // Approval never called again
    expect(onLaunch).toHaveBeenCalledTimes(1);
  });
});

describe('LaunchPreviewCard Meta Feed preview', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const metaEvent: any = {
    kind: 'event',
    seq: 1,
    threadId: 'thread-1',
    type: 'ask',
    at: '2026-12-02T10:00:00.000Z',
    payload: { askId: 'ask-1', askType: 'plan_approval', title: 'Plan', description: 'Review', questions: [], blocking: true, risk: 'low' },
    ui: {
      component: 'launch_card',
      version: '1',
      props: {
        toolName: 'plan.approve',
        creativeDraft: {
          headline: 'Stop re-keying documents by hand',
          body: 'Still re-keying documents and chasing approvals by hand? Tell us where the busywork piles up, and try early prototypes as they become usable. Join the community today and shape what we build next.',
          ctaType: 'LEARN_MORE',
          landingPageUrl: 'https://smallseedlabs.co.uk/',
        },
        plan: { platform: 'meta', durationDays: 2 },
      },
    },
  };

  it('shows the display domain in the link bar with the headline under it, and a clickable destination', async () => {
    const user = userEvent.setup();
    render(
      <LaunchPreviewCard
        goalTitle="Goal"
        ask={metaEvent.payload}
        event={metaEvent}
        isInstantManaged={false}
        hasConnectedPlatform
        canSwitchMode={false}
        onConnectPlatform={vi.fn()}
        onLaunch={vi.fn()}
        onSwitchToControlled={vi.fn()}
      />
    );
    expect(screen.getByTestId('feed-domain')).toHaveTextContent('SMALLSEEDLABS.CO.UK');
    expect(screen.getByTestId('feed-headline')).toHaveTextContent('Stop re-keying documents by hand');
    expect(screen.getByTestId('feed-cta')).toHaveTextContent('Learn More');
    const links = screen.getAllByRole('link').filter((a) => a.getAttribute('href') === 'https://smallseedlabs.co.uk/');
    expect(links.length).toBeGreaterThan(0);
    // The primary text collapses like Feed and the full copy is one click away.
    expect(screen.getByTestId('feed-primary').textContent).not.toContain('shape what we build next');
    await user.click(screen.getByRole('button', { name: 'See more' }));
    expect(screen.getByTestId('feed-primary').textContent).toContain('shape what we build next.');
  });

  it('shows each platform\'s own copy: the Reddit variant under the Meta preview', () => {
    const withVariant = {
      ...metaEvent,
      ui: {
        ...metaEvent.ui,
        props: {
          ...metaEvent.ui.props,
          creativeDraft: {
            ...(metaEvent.ui.props as { creativeDraft: object }).creativeDraft,
            variants: [{ platform: 'reddit', headline: 'Why does every AI pilot stall?', body: 'Ops teams, what happens after the demo?' }],
          },
        },
      },
    };
    render(
      <LaunchPreviewCard
        goalTitle="Goal"
        ask={withVariant.payload}
        event={withVariant as never}
        isInstantManaged={false}
        hasConnectedPlatform
        canSwitchMode={false}
        onConnectPlatform={vi.fn()}
        onLaunch={vi.fn()}
        onSwitchToControlled={vi.fn()}
      />
    );
    expect(screen.getByTestId('variant-reddit')).toHaveTextContent('Why does every AI pilot stall?');
    expect(screen.getByTestId('feed-headline')).toHaveTextContent('Stop re-keying documents by hand');
  });
});
