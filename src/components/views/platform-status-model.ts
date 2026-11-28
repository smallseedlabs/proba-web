import type { GoalStatus as HubGoalStatus } from '../../lib/actions/client';
import type { Tone } from '../ui/badge';

const PLATFORM: Record<string, string> = { meta: 'Meta', reddit: 'Reddit', google: 'Google', microsoft: 'Microsoft' };
const STATE: Record<string, { label: string; tone: Tone }> = {
  delivering: { label: 'Active', tone: 'success' },
  paused: { label: 'Paused', tone: 'neutral' },
  in_moderation: { label: 'In review', tone: 'warning' },
  rejected: { label: 'Rejected', tone: 'danger' },
  not_delivering: { label: 'Not delivering', tone: 'warning' },
  unknown: { label: 'Status unknown', tone: 'neutral' },
};

export interface PlatformStatusLabel {
  key: string;
  text: string;
  tone: Tone;
}

/**
 * What the ad platform itself reports for each campaign ("Meta: Paused"), kept apart from Proba's own
 * goal state: a goal can be active in Proba while its campaign is created PAUSED on the platform.
 */
export function platformStatusLabels(status: HubGoalStatus | null | undefined): PlatformStatusLabel[] {
  if (!status) return [];
  return status.now.campaigns.map((c, i) => {
    const platform = PLATFORM[c.platform] ?? c.platform;
    const configured = c.delivery?.campaignConfiguredStatus?.toUpperCase();
    const state = c.delivery ? STATE[c.delivery.state] ?? STATE.unknown : configured === 'PAUSED' ? STATE.paused : STATE.unknown;
    return { key: `${c.probaCampaignId}-${i}`, text: `${platform}: ${state.label}`, tone: state.tone };
  });
}
