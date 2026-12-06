import { useEffect, useState } from 'react';
import { ExternalLink, Pencil, Rocket, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { AskPayload } from '../../lib/protocol';
import { MetaFeedPreview } from './MetaFeedPreview';
import { SAFETY_FOOTER, cardDailyBudget, cardDestination, ctaLabelOf, safeHttpUrl, formatMinimumField, formatMinimumSource, formatPlanEvidenceParts, planGrounding, planLaunchOf, primaryActionLabel, customerFacingText, targetingLabel } from './launch-card-model';
import type { IncomingEvent } from '../../lib/transport';
import { formatCurrency } from '../../lib/utils/format';
import { cn } from '../../lib/utils/cn';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Callout } from '../ui/feedback';
import { RichText } from '../registry/basic';

const THINKING_STEPS = [
  'Scanning your landing page & pricing...',
  'Extracting your strongest hook & audience...',
  'Crafting native Meta & Reddit creatives...',
  'Finalizing launch preview...',
];

interface LaunchPreviewCardProps {
  goalTitle: string;
  event?: IncomingEvent;
  ask: AskPayload | undefined;
  status?: { state: string; detail?: string; message?: string } | null;
  assistantReply?: string | null;
  launchError?: string | null;
  onReply?: (text: string) => Promise<void>;
  onPlanAsync?: () => Promise<void>;
  isPublishing?: boolean;
  isInstantManaged?: boolean;
  dailyBudget?: number;
  currency?: string;
  landingPageUrl?: string;
  hasConnectedPlatform: boolean;
  canSwitchMode?: boolean;
  onConnectPlatform?: (provider: 'meta' | 'reddit') => void;
  onLaunch: (edited?: { headline?: string; body?: string; imageUrl?: string }) => Promise<void>;
  onSwitchToControlled: () => void;
  submitting?: boolean;
  /** 1-Click Auto: the plan card's one click launches (create + activate within the shown caps). */
  oneClick?: boolean;
}

/** Renders the destination URL and clickable CTA link for ad previews when an http(s) URL is present. */
function DestinationCtaBar({ destination, ctaLabel, className = 'mt-3' }: { destination: string; ctaLabel: string; className?: string }) {
  const href = safeHttpUrl(destination);
  return (
    <div className={`${className} flex items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2 text-[11px] text-slate-500`}>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="min-w-0 truncate text-[#2563EB] hover:underline">{destination}</a>
      ) : (
        <span className="min-w-0 truncate">{destination}</span>
      )}
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          aria-label={`${ctaLabel} (${destination})`}
          className="shrink-0 rounded bg-[#2563EB] px-2 py-0.5 font-semibold text-white hover:bg-[#1D4ED8]"
        >
          {ctaLabel}
        </a>
      ) : (
        <span className="shrink-0 rounded bg-[#2563EB] px-2 py-0.5 font-semibold text-white">
          {ctaLabel}
        </span>
      )}
    </div>
  );
}

/** Platform-specific copy the brain wrote for the other platforms in the plan (read-only here). */
function variantsOf(draft: Record<string, unknown>): Array<{ platform: 'meta' | 'reddit'; headline: string; body: string }> {
  if (!Array.isArray(draft.variants)) return [];
  const out: Array<{ platform: 'meta' | 'reddit'; headline: string; body: string }> = [];
  for (const v of draft.variants) {
    if (!v || typeof v !== 'object') continue;
    const r = v as Record<string, unknown>;
    if ((r.platform === 'meta' || r.platform === 'reddit') && typeof r.headline === 'string' && typeof r.body === 'string') {
      out.push({ platform: r.platform, headline: r.headline, body: r.body });
    }
  }
  return out;
}

export function LaunchPreviewCard({
  goalTitle,
  event,
  ask,
  status = null,
  assistantReply = null,
  launchError = null,
  onReply,
  onPlanAsync,
  isPublishing = false,
  isInstantManaged = false,
  dailyBudget = 20,
  currency = 'USD',
  landingPageUrl,
  hasConnectedPlatform,
  canSwitchMode = true,
  onConnectPlatform,
  onLaunch,
  onSwitchToControlled,
  submitting = false,
  oneClick = false,
}: LaunchPreviewCardProps) {
  const uiProps = (event?.ui?.props ?? {}) as Record<string, unknown>;
  const draft = (uiProps.creativeDraft ?? uiProps.draft ?? uiProps.creative ?? uiProps) as Record<string, unknown>;
  const plan = (uiProps.plan ?? {}) as Record<string, unknown>;
  const targeting = (uiProps.targeting ?? {}) as Record<string, unknown>;
  const costImpact = (uiProps.costImpact ?? {}) as Record<string, unknown>;
  const planLaunch = planLaunchOf(uiProps);
  const oneClickLaunch = oneClick && planLaunch !== null && uiProps.toolName !== 'ads.create_campaign';

  const initialHeadline = typeof draft.headline === 'string' ? draft.headline : (ask?.title || goalTitle);
  const initialBody =
    typeof draft.body === 'string'
      ? draft.body
      : ask?.description || 'Proba prepared your campaign copy and audience targeting based on your website.';
  const initialImage =
    typeof draft.imageUrl === 'string'
      ? draft.imageUrl
      : typeof draft.mediaUrl === 'string'
        ? draft.mediaUrl
        : '';

  const [editing, setEditing] = useState(false);
  const [headline, setHeadline] = useState(initialHeadline);
  const [body, setBody] = useState(initialBody);
  const [imageUrl, setImageUrl] = useState(initialImage);
  const [imgFailed, setImgFailed] = useState(false);
  const [thinkingStep, setThinkingStep] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [asyncBusy, setAsyncBusy] = useState(false);
  const [asyncQueued, setAsyncQueued] = useState(false);
  const [asyncError, setAsyncError] = useState<string | null>(null);

  useEffect(() => {
    setHeadline(initialHeadline);
    setBody(initialBody);
    setImageUrl(initialImage);
    setImgFailed(false);
  }, [initialHeadline, initialBody, initialImage]);

  useEffect(() => {
    if (ask || status?.state === 'error' || launchError) {
      setElapsedSec(0);
      return;
    }
    const start = Date.now();
    const stepTimer = window.setInterval(() => {
      setThinkingStep((s) => Math.min(s + 1, THINKING_STEPS.length - 1));
    }, 3500);
    const secTimer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => {
      window.clearInterval(stepTimer);
      window.clearInterval(secTimer);
    };
  }, [ask, status?.state, launchError]);

  if (!ask) {
    const liveMessage = status?.message || status?.detail;
    if (status?.state === 'error' || assistantReply?.startsWith('Error:') || launchError) {
      const errorText =
        launchError ||
        (assistantReply?.startsWith('Error:') ? assistantReply.replace(/^Error:\s*/, '') : undefined) ||
        liveMessage ||
        'The agent encountered an error while preparing this campaign.';
      return (
        <div className="rounded-2xl border border-red-200 bg-white p-6 text-[#09090B] shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-caption font-semibold text-red-700">
              Action Needed
            </span>
            <div className="flex items-center gap-3">
              <a href="#/goals" className="text-caption font-semibold text-[#2563EB] hover:underline">
                Try again
              </a>
              {canSwitchMode && (
                <button
                  type="button"
                  onClick={onSwitchToControlled}
                  className="inline-flex items-center gap-1 text-caption font-medium text-slate-500 hover:text-[#09090B]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Pro View
                </button>
              )}
            </div>
          </div>
          <h2 className="mt-3 text-xl font-bold text-[#09090B]">{goalTitle}</h2>
          <Callout tone="danger" role="alert" className="mt-3">
            <span className="font-semibold">Launch failed:</span> {customerFacingText(errorText, { managed: isInstantManaged })}
          </Callout>
          {onConnectPlatform && !hasConnectedPlatform && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onConnectPlatform('meta')}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-caption font-semibold text-[#09090B] hover:bg-slate-50"
              >
                Connect Meta
              </button>
              <button
                type="button"
                onClick={() => onConnectPlatform('reddit')}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-caption font-semibold text-[#09090B] hover:bg-slate-50"
              >
                Connect Reddit
              </button>
            </div>
          )}
        </div>
      );
    }
    if (!isPublishing && assistantReply) {
      return (
        <div className="rounded-2xl border border-amber-200 bg-white p-6 text-[#09090B] shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-caption font-semibold text-amber-800">
              Agent Needs Details
            </span>
            <div className="flex items-center gap-3">
              <a href="#/goals" className="text-caption font-semibold text-[#2563EB] hover:underline">
                Try another URL
              </a>
              {canSwitchMode && (
                <button
                  type="button"
                  onClick={onSwitchToControlled}
                  className="inline-flex items-center gap-1 text-caption font-medium text-slate-500 hover:text-[#09090B]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Pro View
                </button>
              )}
            </div>
          </div>
          <h2 className="text-xl font-bold text-[#09090B]">{goalTitle}</h2>
          <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 text-body text-slate-700 leading-relaxed">
            <RichText text={customerFacingText(assistantReply, { managed: isInstantManaged })} className="text-slate-700" />
          </div>
          {onReply && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const trimmed = replyText.trim();
                if (!trimmed || replyBusy) return;
                setReplyBusy(true);
                try {
                  await onReply(trimmed);
                  setReplyText('');
                } finally {
                  setReplyBusy(false);
                }
              }}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Describe your product/Reel or paste a landing page URL…"
                className="h-11 flex-1 rounded-xl border border-[#CBD5E1] bg-white px-3.5 text-body text-[#09090B] focus:border-[#2563EB] focus:outline-none"
              />
              <button
                type="submit"
                disabled={replyBusy || !replyText.trim()}
                className="h-11 rounded-xl bg-[#2563EB] px-5 text-body font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {replyBusy ? 'Sending…' : 'Send & Continue'}
              </button>
            </form>
          )}
          {onPlanAsync && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="text-caption text-slate-600">
                {asyncQueued
                  ? 'Queued for background planning — Proba is finishing research and will post your Launch Card here automatically.'
                  : 'Need Proba to keep researching & planning in the background without waiting here?'}
              </div>
              <button
                type="button"
                disabled={asyncBusy || asyncQueued}
                onClick={async () => {
                  setAsyncBusy(true);
                  setAsyncError(null);
                  try {
                    await onPlanAsync();
                    setAsyncQueued(true);
                  } catch (err) {
                    setAsyncError(err instanceof Error ? err.message : 'Failed to queue background planning');
                  } finally {
                    setAsyncBusy(false);
                  }
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-caption font-semibold text-[#09090B] hover:bg-slate-100 disabled:opacity-50"
              >
                {asyncQueued ? 'Queued in Background' : asyncBusy ? 'Queueing…' : 'Process in Background (Consent)'}
              </button>
              {asyncError && <div className="w-full text-caption text-red-600">{asyncError}</div>}
            </div>
          )}
        </div>
      );
    }
    if (status?.state === 'error') {
      return (
        <div className="rounded-2xl border border-red-200 bg-white p-6 text-[#09090B] shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-caption font-semibold text-red-700">
              Action Needed
            </span>
            {canSwitchMode && (
              <button
                type="button"
                onClick={onSwitchToControlled}
                className="inline-flex items-center gap-1 text-caption font-medium text-slate-500 hover:text-[#09090B]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Pro View
              </button>
            )}
          </div>
          <h2 className="mt-3 text-xl font-bold text-[#09090B]">{goalTitle}</h2>
          <div className="mt-2 rounded-xl border border-red-100 bg-red-50/70 p-3.5 text-body text-red-800">
            <RichText text={liveMessage || 'The agent encountered an error while preparing this campaign.'} className="text-red-800" />
          </div>
          {onConnectPlatform && !hasConnectedPlatform && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onConnectPlatform('meta')}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-caption font-semibold text-[#09090B] hover:bg-slate-50"
              >
                Connect Meta
              </button>
              <button
                type="button"
                onClick={() => onConnectPlatform('reddit')}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-caption font-semibold text-[#09090B] hover:bg-slate-50"
              >
                Connect Reddit
              </button>
            </div>
          )}
        </div>
      );
    }

    if (isPublishing) {
      return (
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 text-[#09090B] shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-caption font-semibold text-emerald-700">
              <Rocket className="h-3.5 w-3.5 animate-pulse" />
              Publishing Campaign
            </span>
            <span className="font-mono text-[11px] text-slate-500">{elapsedSec}s</span>
          </div>
          <h2 className="mt-3 text-xl font-bold text-[#09090B]">{goalTitle}</h2>
          <p className="mt-1.5 text-body text-slate-600">
            {liveMessage || 'Creating your campaign and ad set on connected ad platforms…'}
          </p>
        </div>
      );
    }

    return (
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 text-[#09090B] shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1 text-caption font-semibold text-[#09090B]">
                <Sparkles className="h-3.5 w-3.5 animate-pulse text-[#10B981]" />
                Building Campaign
              </span>
              <span className="font-mono text-[11px] text-slate-500">{elapsedSec}s</span>
            </div>
            {canSwitchMode && (
              <button
                type="button"
                onClick={onSwitchToControlled}
                className="inline-flex items-center gap-1 text-caption font-medium text-slate-500 hover:text-[#09090B]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Pro View
              </button>
            )}
          </div>
          <h2 className="mt-4 text-lg font-bold text-[#09090B]">{goalTitle}</h2>
          {liveMessage && (
            <p className="mt-1 text-caption font-medium text-slate-600">{liveMessage}</p>
          )}
          <div className="mt-4 space-y-2">
            {THINKING_STEPS.map((label, idx) => (
              <div
                key={label}
                className={cn(
                  'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-caption transition-all',
                  idx === thinkingStep
                    ? 'border-[#18181B] bg-[#FAFAFA] font-semibold text-[#09090B]'
                    : idx < thinkingStep
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                      : 'border-[#E5E7EB] bg-white text-slate-400'
                )}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full',
                      idx === thinkingStep ? 'animate-pulse bg-[#18181B]' : idx < thinkingStep ? 'bg-[#10B981]' : 'bg-slate-300'
                    )}
                  />
                  <span>{label}</span>
                </div>
                {idx === thinkingStep && (
                  <span className="font-mono text-[10px] font-medium text-slate-500">Active</span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-3">
            <span className="text-caption font-semibold uppercase tracking-wide text-slate-500">
              Live Ad Draft Preview
            </span>
            <span className="font-mono text-[11px] text-slate-400">Meta · Reddit</span>
          </div>
          <div className="my-4 space-y-3 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-5">
            <div className="h-36 w-full animate-pulse rounded-lg bg-slate-200/70" />
            <div className="h-5 w-2/3 animate-pulse rounded bg-slate-200/80" />
            <div className="h-3.5 w-full animate-pulse rounded bg-slate-200/60" />
            <div className="h-3.5 w-4/5 animate-pulse rounded bg-slate-200/60" />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Total budget: {formatCurrency(dailyBudget, currency)}</span>
            <span>Preparing preview…</span>
          </div>
        </div>
      </div>
    );
  }

  const uiArgs =
    uiProps.args && typeof uiProps.args === 'object' && !Array.isArray(uiProps.args)
      ? (uiProps.args as Record<string, unknown>)
      : {};
  const platform =
    typeof plan.platform === 'string'
      ? plan.platform
      : typeof uiProps.platform === 'string'
        ? uiProps.platform
        : typeof uiArgs.platform === 'string'
          ? uiArgs.platform
          : Array.isArray(targeting.platforms) && typeof targeting.platforms[0] === 'string'
            ? String(targeting.platforms[0]).toLowerCase()
            : /\bmeta\b/i.test(ask.description ?? '')
              ? 'meta'
              : 'reddit';

  const singlePlatformLabel = platform === 'meta' ? 'Meta Feed' : platform === 'reddit' ? 'Reddit Ads' : platform.toUpperCase();
  const platformLabel =
    planLaunch && planLaunch.cells.length > 1 ? planLaunch.cells.map((c) => (c.platform === 'meta' ? 'Meta' : 'Reddit')).join(' + ') : singlePlatformLabel;
  const budgetValue = planLaunch?.dailyBudget ?? cardDailyBudget(costImpact, uiProps, plan, dailyBudget);
  const budgetCurrency =
    planLaunch?.currency ??
    (typeof costImpact.currency === 'string'
      ? costImpact.currency
      : typeof uiProps.currency === 'string'
        ? uiProps.currency
        : currency);
  const lifetimeCap = planLaunch?.lifetimeBudget ?? (typeof uiProps.lifetimeBudget === 'number' ? uiProps.lifetimeBudget : undefined);
  const goalTotalBudget =
    planLaunch?.goalTotalBudget ??
    (typeof uiProps.goalTotalBudget === 'number' && Number.isFinite(uiProps.goalTotalBudget) && uiProps.goalTotalBudget > 0
      ? uiProps.goalTotalBudget
      : planLaunch?.cappedBelowGoal && typeof dailyBudget === 'number' && typeof lifetimeCap === 'number' && dailyBudget > lifetimeCap
        ? dailyBudget
        : undefined);
  const endDate = typeof uiProps.endDate === 'string' ? uiProps.endDate : planLaunch?.endDate;

  const destination = cardDestination(uiProps, draft, landingPageUrl);

  const audienceSummary = targetingLabel(targeting);
  const grounding = planGrounding(plan);
  const rationale = typeof draft.rationale === 'string' && draft.rationale.trim() ? draft.rationale.trim() : null;
  const planReasons =
    plan.reasons && typeof plan.reasons === 'object' && !Array.isArray(plan.reasons)
      ? Object.entries(plan.reasons as Record<string, unknown>)
          .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
          // Platform choice (which connected platforms, and why any were left out) always shows first.
          .sort(([a], [b]) => Number(/^(platforms?|rollout)$/.test(b)) - Number(/^(platforms?|rollout)$/.test(a)))
          .slice(0, 4)
          .map(([k, v]) => ({ key: k, reason: String(v) }))
      : [];

  return (
    <div className="rounded-2xl border border-[#2563EB]/40 bg-white p-6 text-[#0B0D12] shadow-md ring-4 ring-[#2563EB]/10">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="success" dot>
              Agent Decision Ready
            </Badge>
            <Badge tone="neutral">{platformLabel}</Badge>
            <Badge tone={hasConnectedPlatform ? 'success' : isInstantManaged ? 'neutral' : 'warning'}>
              {hasConnectedPlatform
                ? 'Account: Your Account'
                : isInstantManaged
                  ? 'Account: Proba Managed'
                  : 'Account: Connect to Publish'}
            </Badge>
          </div>
          <h2 className="mt-2 text-xl font-bold text-[#0B0D12]">{goalTitle}</h2>
        </div>
        {canSwitchMode && (
          <button
            type="button"
            onClick={onSwitchToControlled}
            className="inline-flex items-center gap-1.5 text-caption font-medium text-slate-500 hover:text-[#0B0D12]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Pro View
          </button>
        )}
      </div>

      {launchError && (
        <Callout tone="danger" role="alert" className="mt-4">
          <span className="font-semibold">Launch failed:</span> {customerFacingText(launchError, { managed: isInstantManaged })}{' '}
          <span className="text-slate-700">Proba is fixing this in the background by rebalancing your plan.</span>
        </Callout>
      )}
      {typeof uiProps.rebalanceSummary === 'string' && uiProps.rebalanceSummary.trim() && (
        <Callout tone="info" className="mt-4">
          <span className="font-semibold">What changed:</span>{' '}
          {customerFacingText(uiProps.rebalanceSummary, { managed: isInstantManaged })}
        </Callout>
      )}
      {uiProps.rebalancePermission === true && (
        <Callout tone="warning" className="mt-4">
          <span className="font-semibold">Permission required:</span>{' '}
          {typeof uiProps.description === 'string'
            ? customerFacingText(uiProps.description, { managed: isInstantManaged })
            : 'Multiple launch adjustments failed. Approve to let Proba run a background rebalance.'}
        </Callout>
      )}

      <div className="mt-5 grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F5F7FA] p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Ad Preview ({platformLabel})
          </div>
          {platform === 'meta' ? (
            <MetaFeedPreview
              headline={headline}
              body={body}
              destination={destination}
              ctaLabel={ctaLabelOf(draft, uiProps)}
              imageUrl={imageUrl && !imgFailed ? imageUrl : undefined}
              onImageError={() => setImgFailed(true)}
              visualBrief={typeof draft.visualBrief === 'string' ? draft.visualBrief : undefined}
            />
          ) : (
            <>
              {imageUrl && !imgFailed && (
                <div className="mt-2.5 overflow-hidden rounded-lg border border-[#E2E8F0] bg-white">
                  <img src={safeHttpUrl(imageUrl)} alt={headline} onError={() => setImgFailed(true)} className="h-44 w-full object-cover" />
                </div>
              )}
              <p className="mt-3 text-body font-semibold text-[#0B0D12]">{headline}</p>
              <p className="mt-1 whitespace-pre-wrap text-caption text-slate-600">{body}</p>
              {destination && (
                <DestinationCtaBar destination={destination} ctaLabel={ctaLabelOf(draft, uiProps)} className="mt-3" />
              )}
            </>
          )}
          {variantsOf(draft).map((v) => (
            <div key={v.platform} className="mt-4 border-t border-[#E2E8F0] pt-3" data-testid={`variant-${v.platform}`}>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Ad Preview ({v.platform === 'meta' ? 'Meta' : 'Reddit'}, its own copy)
              </div>
              <p className="mt-2 text-body font-semibold text-[#0B0D12]">{v.headline}</p>
              <p className="mt-1 whitespace-pre-wrap text-caption text-slate-600">{v.body}</p>
              {destination && <DestinationCtaBar destination={destination} ctaLabel={ctaLabelOf(draft, uiProps)} className="mt-2" />}
            </div>
          ))}
        </div>

        <div className="flex flex-col justify-between space-y-4">
          <dl className="space-y-3 text-body">
            <div>
              <dt className="text-caption text-slate-500">Platform &amp; Audience</dt>
              <dd className="font-semibold text-[#0B0D12]">
                {platformLabel}
                {audienceSummary ? ` · ${audienceSummary}` : ' · No targeting set (platform default, broad)'}
              </dd>
            </div>
            <div>
              <dt className="text-caption text-slate-500">Budget</dt>
              <dd className="font-mono text-lg font-bold tabular-nums text-[#0B0D12]">
                {typeof lifetimeCap === 'number'
                  ? `Total budget ${formatCurrency(lifetimeCap, budgetCurrency)}${
                      typeof (planLaunch?.runDays ?? plan.durationDays) === 'number'
                        ? ` · ${planLaunch?.runDays ?? plan.durationDays} days`
                        : ''
                    }${
                      typeof endDate === 'string'
                        ? ` · ends ${new Date(endDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
                        : ''
                    }`
                  : `${formatCurrency(budgetValue, budgetCurrency)} / day`}
              </dd>
              {typeof lifetimeCap === 'number' && typeof goalTotalBudget === 'number' && goalTotalBudget > lifetimeCap && (
                <p className="mt-1 text-caption text-slate-600">
                  {formatCurrency(lifetimeCap, budgetCurrency)} planned of {formatCurrency(goalTotalBudget, budgetCurrency)} goal budget
                </p>
              )}
            </div>
            {planLaunch && planLaunch.cells.length > 1 && (
              <div>
                <dt className="text-caption text-slate-500">
                  Campaigns{planLaunch.rollout === 'staged' ? ' · staged rollout' : ''}
                </dt>
                {planLaunch.cells.map((c) => (
                  <dd key={c.platform} className="font-mono text-caption tabular-nums text-[#0B0D12]">
                    {c.platform === 'meta' ? 'Meta' : 'Reddit'}: {formatCurrency(c.dailyBudget, budgetCurrency)}/day · {formatCurrency(c.lifetimeBudget, budgetCurrency)} total
                    {c.stage === 2 ? ' · later, if the first stage earns it' : ' · now'}
                  </dd>
                ))}
              </div>
            )}
            {oneClickLaunch && (
              <p className="text-caption text-slate-600">
                {planLaunch && planLaunch.cells.length > 1
                  ? planLaunch.rollout === 'staged'
                    ? 'One click approves this plan and launches the first stage now within these caps. The later stage launches only if the optimiser expands it on the first results, at exactly the amount shown. If a platform rejects its campaign, the others keep running. Nothing else is approved.'
                    : `One click approves this plan, creates these ${planLaunch.cells.length} campaigns and activates them within these caps. If a platform rejects its campaign, the others keep running. Nothing else is approved.`
                  : 'One click approves this plan, creates the campaign and activates it within these caps. Nothing else is approved.'}
              </p>
            )}
            {uiProps.createsPaused === true && (
              <p className="text-caption text-slate-600">Created paused on the platform: nothing delivers or spends until you activate it.</p>
            )}
            {destination && (
              <div>
                <dt className="text-caption text-slate-500">Destination URL</dt>
                <dd className="text-caption">
                  <a href={safeHttpUrl(destination) ?? undefined} target="_blank" rel="noreferrer" className="inline-flex max-w-full min-w-0 items-center gap-1 text-[#2563EB] hover:underline">
                    <span className="truncate">{destination}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </dd>
              </div>
            )}
            {(rationale || planReasons.length > 0) && (
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-caption">
                <dt className="font-semibold text-[#0B0D12]">Why Proba chose this</dt>
                {rationale && (
                  <dd className="mt-1 text-slate-600 break-words">
                    <RichText text={customerFacingText(rationale, { managed: isInstantManaged })} className="text-caption text-slate-600" />
                  </dd>
                )}
                {planReasons.length > 0 && (
                  <ul className="mt-1.5 space-y-1 text-[12px] text-slate-600 break-words">
                    {planReasons.map((r) => (
                      <li key={r.key}>
                        <span className="font-semibold capitalize text-[#0B0D12]">{r.key.replace(/_/g, ' ')}:</span>{' '}
                        {customerFacingText(r.reason, { managed: isInstantManaged })}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {(grounding.confidence || grounding.evidence.length > 0) && (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-3 text-caption">
                <dt className="flex flex-wrap items-center gap-2 font-semibold text-[#0B0D12]">
                  Evidence behind this plan
                  {grounding.confidence && grounding.confidence !== 'low' && (
                    <Badge tone={grounding.confidence === 'high' ? 'success' : 'neutral'}>
                      {grounding.confidence === 'high' ? 'Strong evidence' : 'Moderate evidence'}
                    </Badge>
                  )}
                </dt>
                {grounding.evidence.length === 0 ? (
                  <dd className="mt-1 text-slate-600">No past examples or research matched this goal yet, so this is a first test.</dd>
                ) : (
                  <ul className="mt-1.5 space-y-1 text-[12px] text-slate-600 break-words">
                    {grounding.evidence.map((e, i) => {
                      const { sourceLabel, refText, noteText } = formatPlanEvidenceParts(e, { managed: isInstantManaged });
                      return (
                        <li key={`${e.ref}-${i}`}>
                          <span className="font-semibold capitalize text-[#0B0D12]">{e.decision.replace(/_/g, ' ')}:</span>{' '}
                          {sourceLabel}
                          {refText ? ` ${refText}` : ''}
                          {noteText ? ` (${noteText})` : ''}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
            {Array.isArray((plan as { minimums?: unknown }).minimums) &&
              ((plan as { minimums: Array<{ platform?: string; source?: string; minDailyBudget?: number; field?: string; note?: string }> }).minimums.length > 0) && (
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-3 text-caption">
                  <dt className="font-semibold text-[#0B0D12]">Platform minimums</dt>
                  <ul className="mt-1.5 space-y-1 text-[12px] text-slate-600 break-words">
                    {(plan as { minimums: Array<{ platform?: string; source?: string; minDailyBudget?: number; field?: string; note?: string }> }).minimums.map((m, i) => {
                      const sourceLabel = formatMinimumSource(m.source, m.platform);
                      const fieldLabel = formatMinimumField(m.field);
                      const metaParts = [sourceLabel, fieldLabel].filter(Boolean);
                      const cleanNote = m.note ? customerFacingText(m.note, { managed: isInstantManaged }) : '';
                      return (
                        <li key={`${m.platform ?? 'plat'}-${i}`}>
                          <span className="font-semibold capitalize text-[#0B0D12]">{m.platform ?? 'platform'}:</span>{' '}
                          {typeof m.minDailyBudget === 'number' ? `${formatCurrency(m.minDailyBudget, budgetCurrency)}/day` : 'unavailable'}
                          {metaParts.length > 0 ? ` (${metaParts.join(' · ')})` : ''}
                          {cleanNote ? ` — ${cleanNote}` : ''}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            <div className="flex items-start gap-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-caption text-[#166534]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#65A30D]" />
              <span>{SAFETY_FOOTER}</span>
            </div>
          </dl>

          {!hasConnectedPlatform && onConnectPlatform && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p className="text-caption font-semibold text-amber-900">
                {isInstantManaged ? 'Connect Meta or Reddit to log in your platform accounts' : 'Connect an ad platform to publish'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => onConnectPlatform('meta')}>
                  Connect Meta
                </Button>
                <Button size="sm" variant="outline" onClick={() => onConnectPlatform('reddit')}>
                  Connect Reddit
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {editing && (
        <div className="mt-5 space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F5F7FA] p-4">
          <div className="text-caption font-semibold text-[#0B0D12]">Edit ad details</div>
          <div className="space-y-1">
            <label className="text-caption text-slate-600">Headline</label>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-body text-[#0B0D12]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-caption text-slate-600">Body copy</label>
            <textarea
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-body text-[#0B0D12]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-caption text-slate-600">Image URL (optional)</label>
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-body text-[#0B0D12]"
            />
          </div>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
        {ask.askType !== 'plan_approval' ? (
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-caption font-semibold text-[#0B0D12] hover:bg-slate-50"
          >
            <Pencil className="h-3.5 w-3.5" />
            {editing ? 'Done editing' : 'Edit details'}
          </button>
        ) : <span />}

        <button
          type="button"
          disabled={submitting || (!hasConnectedPlatform && !isInstantManaged)}
          onClick={async () => {
            const hasEdits = headline !== initialHeadline || body !== initialBody || imageUrl !== initialImage;
            await onLaunch(hasEdits ? { headline, body, imageUrl: imageUrl || undefined } : undefined);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-6 py-2.5 text-body font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8] disabled:opacity-50"
        >
          <Rocket className="h-4 w-4" />
          {primaryActionLabel(
            ask,
            uiProps,
            typeof lifetimeCap === 'number' ? `${formatCurrency(lifetimeCap, budgetCurrency)} total` : formatCurrency(budgetValue, budgetCurrency),
            submitting,
            oneClick
          )}
        </button>
      </div>
    </div>
  );
}
