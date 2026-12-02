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
