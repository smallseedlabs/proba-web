import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MagicPromptCanvas } from './MagicPromptCanvas';

vi.mock('../../state/workspace', () => ({
  useWorkspace: () => ({ createGoal: vi.fn() }),
}));

describe('MagicPromptCanvas platform connect', () => {
  it('shows Meta and Reddit connect for instant_managed without the Your Accounts rail', async () => {
    const user = userEvent.setup();
    const onConnectPlatform = vi.fn();
    render(
      <MagicPromptCanvas
        hasConnectedPlatform={false}
        userRole="instant_managed"
        onConnectPlatform={onConnectPlatform}
      />
    );

    expect(screen.queryByRole('button', { name: 'Your Accounts' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Proba Managed' })).not.toBeInTheDocument();
    expect(screen.getByText('Using Proba Managed Account')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect yours' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Connect Meta/ }));
    expect(onConnectPlatform).toHaveBeenCalledWith('meta');
    await user.click(screen.getByRole('button', { name: /Connect Reddit/ }));
    expect(onConnectPlatform).toHaveBeenCalledWith('reddit');
  });

  it('keeps the Your Accounts rail for non-managed roles', () => {
    render(
      <MagicPromptCanvas
        hasConnectedPlatform={false}
        userRole="instant_byo"
        onConnectPlatform={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: 'Your Accounts' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Proba Managed' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Connect Meta/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Connect Reddit/ })).toBeInTheDocument();
  });
});
