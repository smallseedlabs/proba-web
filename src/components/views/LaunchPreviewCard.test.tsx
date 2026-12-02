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
