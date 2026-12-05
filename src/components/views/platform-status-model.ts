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

export interface PlatformOutcome {
  platform: string;
  displayName: string;
  status: 'active' | 'paused' | 'in_moderation' | 'refused' | 'not_submitted' | 'not_delivering' | 'unknown';
  statusLabel: string;
  tone: Tone;
  reason?: string;
  dailyBudget?: number | null;
  currency?: string | null;
}

export interface PartialLaunchSummary {
  outcomes: PlatformOutcome[];
  rebalanced: boolean;
  rebalanceReason?: string;
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

function plannedPlatformsFromPlan(plan: Record<string, unknown> | null | undefined): string[] {
  if (!plan || typeof plan !== 'object') return [];
  const out: string[] = [];
  const add = (p: unknown) => {
    if (typeof p !== 'string' || !p.trim()) return;
    const norm = p.trim().toLowerCase();
    if (!out.includes(norm)) out.push(norm);
  };
  if (Array.isArray(plan.cells)) {
    for (const c of plan.cells) {
      if ((c as { stage?: unknown } | null)?.stage === 2) continue;
      add((c as { platform?: unknown } | null)?.platform);
    }
  }
  const launch = plan.launch as { cells?: unknown } | undefined;
  if (Array.isArray(launch?.cells)) {
    for (const c of launch.cells) {
      if ((c as { stage?: unknown } | null)?.stage === 2) continue;
      add((c as { platform?: unknown } | null)?.platform);
    }
  }
  if (Array.isArray(plan.platforms)) {
    for (const p of plan.platforms) add(p);
  }
  return out;
}

/**
 * Summarizes per-platform launch & rebalance status from GoalStatus, surfacing platforms that
 * were planned but Not submitted / Refused alongside active allocations and rebalance reasons.
 */
export function summarizePlatformLaunch(goalStatus: HubGoalStatus | null | undefined): PartialLaunchSummary {
  if (!goalStatus) return { outcomes: [], rebalanced: false };

  const plan = (goalStatus.plan ?? {}) as Record<string, unknown>;
  const reasons = (plan.reasons && typeof plan.reasons === 'object' && !Array.isArray(plan.reasons)
    ? plan.reasons
    : {}) as Record<string, unknown>;

  const outcomes: PlatformOutcome[] = [];
  const seenPlatforms = new Set<string>();

  for (const c of goalStatus.now.campaigns) {
    const key = c.platform.toLowerCase();
    seenPlatforms.add(key);
    const displayName = PLATFORM[key] ?? c.platform;
    const delivery = c.delivery;

    let status: PlatformOutcome['status'] = 'unknown';
    let statusLabel = 'Status unknown';
    let tone: Tone = 'neutral';

    if (!c.providerCampaignId && (!delivery || delivery.state === 'unknown')) {
      status = 'not_submitted';
      statusLabel = 'Not submitted';
      tone = 'warning';
    } else if (delivery?.state === 'rejected') {
      status = 'refused';
      statusLabel = delivery.label || 'Refused';
      tone = 'danger';
    } else if (delivery?.state === 'not_delivering') {
      status = 'not_delivering';
      statusLabel = delivery.label || 'Not delivering';
      tone = 'warning';
    } else if (delivery?.state === 'delivering') {
      status = 'active';
      statusLabel = delivery.label || 'Active';
      tone = 'success';
    } else if (delivery?.state === 'paused') {
      status = 'paused';
      statusLabel = delivery.label || 'Paused';
      tone = 'neutral';
    } else if (delivery?.state === 'in_moderation') {
      status = 'in_moderation';
      statusLabel = delivery.label || 'In review';
      tone = 'warning';
    } else if (c.providerCampaignId) {
      status = 'unknown';
      statusLabel = delivery?.label || 'Status unknown';
      tone = 'neutral';
    }

    const reason =
      str(delivery?.rejectionReason) ??
      (Array.isArray(delivery?.causes) ? str(delivery.causes[0]) : undefined) ??
      (status === 'refused' || status === 'not_delivering' || status === 'not_submitted'
        ? str(delivery?.summary) ?? str(reasons[key])
        : undefined);

    outcomes.push({
      platform: key,
      displayName,
      status,
      statusLabel,
      tone,
      ...(reason ? { reason } : {}),
      dailyBudget: c.currentDailyBudget,
      currency: c.currency,
    });
  }

  for (const planned of plannedPlatformsFromPlan(plan)) {
    if (seenPlatforms.has(planned)) continue;
    const displayName = PLATFORM[planned] ?? planned;
    const decisionMatch = goalStatus.decisions.find((d) => {
      const text = `${d.kind} ${d.decision ?? ''} ${d.summary ?? ''} ${d.whyNowOrNotYet ?? ''}`.toLowerCase();
      return text.includes(planned);
    });
    const reason =
      str(reasons[planned]) ??
      str(decisionMatch?.summary) ??
      str(decisionMatch?.whyNowOrNotYet) ??
      str(reasons.platforms);
    const isRefused = /\b(refus|reject|declin|block)/i.test(reason ?? '');
    outcomes.push({
      platform: planned,
      displayName,
      status: isRefused ? 'refused' : 'not_submitted',
      statusLabel: isRefused ? 'Refused' : 'Not submitted',
      tone: isRefused ? 'danger' : 'warning',
      ...(reason ? { reason } : {}),
      dailyBudget: null,
      currency: goalStatus.spend.currency,
    });
  }

  const rebalanceDecision = goalStatus.decisions.find((d) =>
    /\b(rebalanc|reallocat)/i.test(`${d.kind} ${d.decision ?? ''} ${d.summary ?? ''} ${d.whyNowOrNotYet ?? ''}`)
  );
  const planRebalance = plan.rebalance as { reason?: unknown } | undefined;
  const hasPartialOrRefused = outcomes.some((o) => o.status === 'not_submitted' || o.status === 'refused');
  const rebalanced = Boolean(hasPartialOrRefused || rebalanceDecision || str(reasons.rebalance) || str(planRebalance?.reason));

  const rebalanceReason =
    str(reasons.rebalance) ??
    str(planRebalance?.reason) ??
    str(rebalanceDecision?.summary) ??
    str(rebalanceDecision?.whyNowOrNotYet) ??
    (hasPartialOrRefused
      ? outcomes.find((o) => (o.status === 'not_submitted' || o.status === 'refused') && o.reason)?.reason ??
        str(reasons.platforms)
      : undefined);

  return {
    outcomes,
    rebalanced,
    ...(rebalanceReason ? { rebalanceReason } : {}),
  };
}
