import { describe, expect, it } from 'vitest';
import { platformStatusLabels, summarizePlatformLaunch } from './platform-status-model';

const delivery = (state: string, configured: string | null = null) => ({
  state, label: state, summary: '', causes: [], campaignConfiguredStatus: configured, campaignEffectiveStatus: null,
  adGroupEffectiveStatus: null, adEffectiveStatus: null, rejectionReason: null, postUrl: null, previewUrl: null,
});
const status = (campaigns: unknown[]) => ({ now: { campaigns } }) as never;

describe('platform status is shown apart from the goal state', () => {
  it('a campaign created PAUSED reads "Meta: Paused", whatever the goal state', () => {
    expect(platformStatusLabels(status([{ probaCampaignId: 'a', platform: 'meta', delivery: delivery('paused', 'PAUSED') }]))).toEqual([
      { key: 'a-0', text: 'Meta: Paused', tone: 'neutral' },
    ]);
  });
  it('only a delivering campaign reads Active; no delivery read is not Active', () => {
    expect(platformStatusLabels(status([{ probaCampaignId: 'a', platform: 'meta', delivery: delivery('delivering') }]))[0]!.text).toBe('Meta: Active');
    expect(platformStatusLabels(status([{ probaCampaignId: 'b', platform: 'reddit', delivery: null }]))[0]!.text).toBe('Reddit: Status unknown');
    expect(platformStatusLabels(null)).toEqual([]);
  });
});

describe('summarizePlatformLaunch', () => {
  it('surfaces planned platforms that were Not submitted or Refused and rebalance details', () => {
    const summary = summarizePlatformLaunch({
      goal: { id: 'g1', title: 'Launch', status: 'active' },
      plan: {
        cells: [
          { platform: 'meta', dailyBudget: 10, lifetimeBudget: 70 },
          { platform: 'reddit', dailyBudget: 10, lifetimeBudget: 70 },
        ],
        reasons: {
          reddit: 'Reddit ad account billing is not ready.',
          rebalance: 'Reddit was not submitted; £10/day was reallocated to Meta.',
        },
      },
      now: {
        state: 'running',
        pendingProposals: 0,
        campaigns: [
          {
            probaCampaignId: 'c_meta',
            platform: 'meta',
            providerCampaignId: 'meta_123',
            currentDailyBudget: 20,
            currency: 'GBP',
            reviewEnabled: true,
            lastReviewedAt: null,
            delivery: delivery('delivering'),
          },
        ],
      },
      next: null,
      spend: { spent: 0, dailyCap: 20, totalCap: 140, currency: 'GBP' },
      progress: { metric: 'clicks', target: 100, actual: 0, checkpointsDone: [] },
      decisions: [],
    } as never);

    expect(summary.rebalanced).toBe(true);
    expect(summary.rebalanceReason).toBe('Reddit was not submitted; £10/day was reallocated to Meta.');
    expect(summary.outcomes).toHaveLength(2);
    expect(summary.outcomes[0]).toMatchObject({ platform: 'meta', status: 'active', dailyBudget: 20 });
    expect(summary.outcomes[1]).toMatchObject({
      platform: 'reddit',
      status: 'not_submitted',
      statusLabel: 'Not submitted',
      reason: 'Reddit ad account billing is not ready.',
    });
  });

  it('marks campaigns without providerCampaignId as Not submitted instead of Active', () => {
    const summary = summarizePlatformLaunch({
      goal: { id: 'g1', title: 'Launch', status: 'active' },
      plan: null,
      now: {
        state: 'running',
        pendingProposals: 0,
        campaigns: [
          {
            probaCampaignId: 'c_reddit',
            platform: 'reddit',
            providerCampaignId: null,
            currentDailyBudget: 0,
            currency: 'USD',
            reviewEnabled: false,
            lastReviewedAt: null,
            delivery: null,
          },
        ],
      },
      next: null,
      spend: { spent: 0, dailyCap: 20, totalCap: 140, currency: 'USD' },
      progress: { metric: 'clicks', target: 100, actual: 0, checkpointsDone: [] },
      decisions: [],
    } as never);

    expect(summary.outcomes[0]).toMatchObject({
      platform: 'reddit',
      status: 'not_submitted',
      statusLabel: 'Not submitted',
    });
  });
});
