import { describe, expect, it } from 'vitest';
import { platformStatusLabels } from './platform-status-model';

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
