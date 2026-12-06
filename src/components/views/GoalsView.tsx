import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChartColumn, ChevronDown, Download, MessageSquare, PanelRightClose, Plus, ShieldCheck, Target, X } from 'lucide-react';
import type { CreativeRecord, GoalStatus as HubGoalStatus } from '../../lib/actions/client';
import type { Session } from '../../lib/auth';
import { aggregateGoalMetrics, downloadGoalReport } from '../../lib/report/download-goal-report';
import { routeHref } from '../../lib/router';
import { cn } from '../../lib/utils/cn';
import { SHORT_VIEWPORT_QUERY, useMediaQuery } from '../../lib/utils/useMediaQuery';
import { formatCurrency, formatNumber, formatRelativeTime } from '../../lib/utils/format';
import { askPayload, selectLatestStatus, selectLatestThreadError, type GoalView } from '../../state/selectors';
import { buildResearchAnswerPayload, researchAnswerCommand } from '../../lib/research';
import { useActionsClient } from '../../state/actions';
import { useGoals, useOpenAsks } from '../../state/hooks';
import { useUIMode } from '../../state/ui-mode';
import { useWorkspace } from '../../state/workspace';
import { GoalStatusBadge } from '../registry/cards';
import { StatusBannerComponent } from '../registry/basic';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Callout, EmptyState, Skeleton } from '../ui/feedback';
import { AnalyticsCharts } from './AnalyticsCharts';
import { DecisionInbox } from './DecisionInbox';
import { Composer, ThreadView } from './Thread';
import { NewGoalDialog } from './NewGoalDialog';
import { GoalStatusPanel } from './GoalStatusPanel';
import { GeoVisibilityPanel } from './GeoVisibilityPanel';
import { goalLandingPageUrlFromAsks, customerFacingText, oneClickBinding, planLaunchOf, sanitizeCustomerText } from './launch-card-model';
import { LaunchPreviewCard } from './LaunchPreviewCard';
import { MagicPromptCanvas } from './MagicPromptCanvas';
import { summarizePlatformLaunch } from './platform-status-model';

function GoalListItem({ goal, selected, pending }: { goal: GoalView; selected: boolean; pending: number }) {
  return (
    <a
      href={routeHref({ section: 'goals', id: goal.goalId })}
      aria-current={selected ? 'true' : undefined}
      className={cn(
        'block rounded-lg border px-4 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected ? 'border-primary/50 bg-primary-subtle/70 shadow-card' : 'border-transparent hover:border-border hover:bg-surface'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="line-clamp-2 text-body font-semibold text-foreground">{goal.title}</p>
        {pending > 0 && (
          <Badge tone="warning" className="shrink-0">
            {pending} pending
          </Badge>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <GoalStatusBadge status={goal.status} />
        <span className="text-caption text-muted-foreground">Updated {formatRelativeTime(goal.updatedAt)}</span>
      </div>
      {goal.progressPercent !== undefined && (
        <div className="mt-3 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, goal.progressPercent)}%` }} />
          </div>
          <span className="text-caption font-medium tabular-nums text-muted-foreground">
            <span className="sr-only">Progress </span>
            {goal.progressPercent}%
          </span>
        </div>
      )}
    </a>
  );
}

function GoalStats({ goal, totalBudget }: { goal: GoalView; totalBudget?: number | null }) {
  const m = goal.metrics;
  const stats: Array<[string, string]> = [];
  if (m) {
    const budgetCap = typeof totalBudget === 'number' && totalBudget > 0 ? totalBudget : m.budget;
    stats.push(['Spend', budgetCap ? `${formatCurrency(m.spend, m.currency)} of ${formatCurrency(budgetCap, m.currency)}` : formatCurrency(m.spend, m.currency)]);
    stats.push(['Impressions', formatNumber(m.impressions ?? 0, { compact: true })]);
    stats.push(['Clicks', formatNumber(m.clicks ?? 0)]);
    stats.push(['Conversions', formatNumber(m.conversions ?? 0)]);
  }
  if (goal.progressPercent !== undefined) stats.unshift(['Progress', `${goal.progressPercent}%`]);
  return (
    <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 xl:grid-cols-5">
      {stats.map(([label, value]) => (
        <div key={label}>
          <dt className="text-caption text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 text-body font-semibold tabular-nums text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}


function GoalHeader({
  goal,
  totalBudget,
  status,
  compact,
  hasLiveCampaigns,
  copilotOpen,
  openAskCount,
  onToggleCopilot,
}: {
  goal: GoalView;
  totalBudget?: number | null;
  status: ReturnType<typeof selectLatestStatus>;
  compact: boolean;
  hasLiveCampaigns: boolean;
  copilotOpen: boolean;
  openAskCount: number;
  onToggleCopilot: () => void;
}) {
  const [expanded, setExpanded] = useState(!compact);
  useEffect(() => {
    setExpanded(!compact);
  }, [compact]);

  const detailsOpen = !compact || expanded;
  const canViewPerformance = Boolean(goal.metrics && (goal.metrics.spend > 0 || goal.status === 'active'));

  return (
    <div data-testid="goal-header" className={cn('border-b bg-surface px-4 md:px-6', detailsOpen ? 'py-5' : 'py-2.5')}>
      <a href={routeHref({ section: 'goals' })} className="mb-2 inline-flex items-center gap-1 text-body font-medium text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All goals
      </a>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className={cn('flex flex-wrap items-center gap-2', detailsOpen ? 'mb-1.5' : 'mb-0.5')}>
            <GoalStatusBadge status={goal.status} />
            {hasLiveCampaigns && (
              <Badge tone="primary" className="gap-1">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Guarded Auto
              </Badge>
            )}
          </div>
          <h2 className={cn('text-foreground', detailsOpen ? 'text-heading' : 'truncate text-title')}>{goal.title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {compact && (
            <Button type="button" size="sm" variant="outline" aria-expanded={detailsOpen} onClick={() => setExpanded((open) => !open)}>
              {detailsOpen ? 'Hide details' : 'Show details'}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant={copilotOpen ? 'secondary' : 'outline'}
            aria-expanded={copilotOpen}
            onClick={onToggleCopilot}
          >
            {copilotOpen ? (
              <PanelRightClose className="h-4 w-4" aria-hidden="true" />
            ) : (
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
            )}
            {copilotOpen ? 'Hide Co-pilot' : 'Co-pilot / Override'}
            {!copilotOpen && openAskCount > 0 && (
              <Badge tone="warning" className="ml-1">
                {openAskCount}
              </Badge>
            )}
          </Button>
          {canViewPerformance && (
            <a
              href={routeHref({ section: 'campaigns', id: goal.goalId })}
              className="inline-flex h-9 items-center gap-2 rounded-md border border-input/60 bg-surface px-4 text-body font-medium text-foreground shadow-sm hover:bg-muted"
            >
              <ChartColumn className="h-4 w-4" aria-hidden="true" />
              View performance
            </a>
          )}
        </div>
      </div>
      {detailsOpen && <GoalStats goal={goal} totalBudget={totalBudget} />}
      {detailsOpen && status && (
        <div className="mt-4">
          <StatusBannerComponent
            ui={{
              component: 'status_banner',
              version: '1.0.0',
              props: {
                status: status.state,
                message: status.message,
                progress: status.progress && status.progress.total > 0 ? Math.round((status.progress.current / status.progress.total) * 100) : undefined,
              },
            }}
            fallbackText={status.message ?? ''}
          />
        </div>
      )}
    </div>
  );
}

export function GoalsView({ selectedId, session }: { selectedId?: string; session: Session }) {
  const workspace = useWorkspace();
  const { state, respond, sendMessage, markAlreadyAnswered } = workspace;
  const { mode, setMode, userRole, canSwitchMode } = useUIMode();
  const actionsClient = useActionsClient();
  const goals = useGoals();
  const openAsks = useOpenAsks();
  const [creating, setCreating] = useState(false);
  const [goalsDrawerOpen, setGoalsDrawerOpen] = useState(false);
  const [goalStatus, setGoalStatus] = useState<HubGoalStatus | null>(null);
  const [goalCreative, setGoalCreative] = useState<CreativeRecord | null>(null);
  const [confirmCancelAuto, setConfirmCancelAuto] = useState(false);
  const [autoActionBusy, setAutoActionBusy] = useState(false);
  const [autoActionError, setAutoActionError] = useState<string | null>(null);
  const [creativeImgFailed, setCreativeImgFailed] = useState(false);
  const [copilotOverride, setCopilotOverride] = useState<boolean | null>(null);
  const [hasConnectedPlatform, setHasConnectedPlatform] = useState(false);
  const [platformConnections, setPlatformConnections] = useState<{ meta?: string; reddit?: string }>({});
  const [accountCurrency, setAccountCurrency] = useState('GBP');
  const [launchingAuto, setLaunchingAuto] = useState(false);
  const autoApprovedRef = useRef<Set<string>>(new Set());
  const launchedGoalIdsRef = useRef<Set<string>>(
    (() => {
      try {
        const raw = typeof window !== 'undefined' ? window.sessionStorage.getItem('proba.launchedGoalIds') : null;
        return new Set(raw ? (JSON.parse(raw) as string[]) : []);
      } catch {
        return new Set<string>();
      }
    })()
  );
  const awaitingNewGoalRef = useRef<Set<string> | null>(null);
  const shortViewport = useMediaQuery(SHORT_VIEWPORT_QUERY);
  const selected = selectedId ? goals.find((g) => g.goalId === selectedId) : undefined;
  const pendingByThread = useMemo(() => {
    const counts = new Map<string, number>();
    openAsks.forEach((a) => a.threadId && counts.set(a.threadId, (counts.get(a.threadId) ?? 0) + 1));
    return counts;
  }, [openAsks]);
  const status = selected ? selectLatestStatus(state.events, selected.threadId) : null;
  const active = goals.filter((g) => g.status === 'active').length;

  useEffect(() => {
    setCopilotOverride(null);
    setGoalsDrawerOpen(false);
  }, [selected?.goalId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGoalsDrawerOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setGoalsDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    setConfirmCancelAuto(false);
    setAutoActionError(null);
    setCreativeImgFailed(false);
    if (!actionsClient || !selected?.goalId) {
      setGoalStatus(null);
      setGoalCreative(null);
      return;
    }
    const controller = new AbortController();
    actionsClient
      .getGoalStatus(selected.goalId, controller.signal)
      .then((s) => {
        if (!controller.signal.aborted) setGoalStatus(s);
      })
      .catch(() => {
        if (!controller.signal.aborted) setGoalStatus(null);
      });
    if (typeof actionsClient.getCreative === 'function') {
      actionsClient
        .getCreative(selected.goalId, controller.signal)
        .then((c) => {
          if (!controller.signal.aborted) setGoalCreative(c);
        })
        .catch(() => {
          if (!controller.signal.aborted) setGoalCreative(null);
        });
    } else {
      setGoalCreative(null);
    }
    return () => controller.abort();
  }, [actionsClient, selected?.goalId, state.events.length]);

  const hasLiveCampaigns = (goalStatus?.now.campaigns.length ?? 0) > 0;

  useEffect(() => {
    if (!hasLiveCampaigns || !actionsClient || !selected?.goalId) return;
    if (goalStatus?.goal.status === 'cancelled') return;
    const interval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void actionsClient
        .getGoalStatus(selected.goalId)
        .then((s) => setGoalStatus(s))
        .catch(() => {});
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [hasLiveCampaigns, actionsClient, selected?.goalId, goalStatus?.goal.status]);
  const openAskCount = selected?.threadId ? (pendingByThread.get(selected.threadId) ?? 0) : 0;
  const threadAsks = useMemo(
    () => (selected?.threadId ? openAsks.filter((a) => a.threadId === selected.threadId) : []),
    [openAsks, selected?.threadId]
  );

  // Check connected ad platforms for Auto Mode inline connect prompt
  useEffect(() => {
    if (!actionsClient || typeof actionsClient.listConnections !== 'function') return;
    const controller = new AbortController();
    actionsClient
      .listConnections(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const connected = res.connections.some((p) => p.status === 'connected');
        setHasConnectedPlatform(connected);
        const byProvider: { meta?: string; reddit?: string } = {};
        for (const c of res.connections) {
          if (c.provider === 'meta') byProvider.meta = c.status;
          if (c.provider === 'reddit') byProvider.reddit = c.status;
        }
        setPlatformConnections(byProvider);
        const connWithCurrency = res.connections.find((p) => p.status === 'connected' && p.accounts?.[0]?.currency);
        const detectedCurrency = connWithCurrency?.accounts?.[0]?.currency;
        if (detectedCurrency) setAccountCurrency(detectedCurrency);
      })
      .catch(() => {
        if (!controller.signal.aborted && userRole !== 'instant_managed') {
          setHasConnectedPlatform(false);
        }
      });
    return () => controller.abort();
  }, [actionsClient, userRole]);

  // Auto-navigate to the newly created goal when submitted from MagicPromptCanvas
  useEffect(() => {
    if (!awaitingNewGoalRef.current) return;
    const prevIds = awaitingNewGoalRef.current;
    const created = goals.find((g) => !prevIds.has(g.goalId));
    if (created) {
      awaitingNewGoalRef.current = null;
      window.location.hash = routeHref({ section: 'goals', id: created.goalId });
    }
  }, [goals]);

  // Track pending one-click plan approval askId, so we can hide the Hub-auto-answered create ask
  const pendingOneClickPlanRef = useRef<{ goalId: string; askId: string } | null>(null);

  // Clear pending plan approval when ask_resolved event arrives
  useEffect(() => {
    if (!pendingOneClickPlanRef.current) return;
    const { askId: pendingAskId } = pendingOneClickPlanRef.current;
    const resolved = state.events.find(
      (e) => e.type === 'ask_resolved' && (e.payload as { askId?: string }).askId === pendingAskId
    );
    if (resolved) {
      pendingOneClickPlanRef.current = null;
    }
  }, [state.events]);

  // In 1-Click Auto Mode, only auto-advance non-spend prerequisites (URL attach & research review).
  // plan_approval, ads.create_campaign, and action_approval always require an explicit user click (H0-01).
  // Defer briefly so SSE reconnect replay (ask followed by ask_resolved) settles before auto-answering.
  useEffect(() => {
    if (mode !== 'auto' || !selected) return;
    const timer = window.setTimeout(() => {
      for (const ev of threadAsks) {
        const ask = askPayload(ev);
        if (!ask || autoApprovedRef.current.has(ask.askId)) continue;
        const uiProps = (ev.ui?.props ?? {}) as Record<string, unknown>;
        const toolName = typeof uiProps.toolName === 'string' ? uiProps.toolName : '';

        // For managed users, suppress Hub-auto-answered create/launch asks that arrive while a one-click plan approval is pending
        if (userRole === 'instant_managed' && pendingOneClickPlanRef.current?.goalId === selected.goalId) {
          // If a create/launch ask appears while plan approval is in-progress, it's Hub-auto-answered
          if (ask.askType === 'action_approval' && toolName === 'ads.create_campaign') {
            autoApprovedRef.current.add(ask.askId);
            markAlreadyAnswered(ask.askId); // Mark so late error events are suppressed
            continue; // Don't show this ask to managed users
          }
        }

        if (!hasLiveCampaigns && ask.askType === 'research_review') {
          const built = buildResearchAnswerPayload(ask, 'approve');
          if (built.ok) {
            autoApprovedRef.current.add(ask.askId);
            void respond(ev, { id: 'approve', command: researchAnswerCommand(built.payload) });
          }
          continue;
        }
        const isAttachPage = toolName === 'page.attach_user_page' || /attach_user_page/i.test(ask.title);
        if (!hasLiveCampaigns && isAttachPage) {
          autoApprovedRef.current.add(ask.askId);
          void respond(ev, { id: 'approve' });
          continue;
        }
        // G1 invariant: plan_approval, creative drafts, ads.create_campaign and every other spend ask
        // are answered only by an explicit operator click on that ask. Nothing here may answer them.
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [mode, hasLiveCampaigns, selected, threadAsks, respond, userRole, markAlreadyAnswered]);

  // Fast status sync while a 1-click launch is publishing so Bento Command Center opens immediately without reload
  useEffect(() => {
    if (mode !== 'auto' || hasLiveCampaigns || !actionsClient || !selected?.goalId) return;
    if (!launchedGoalIdsRef.current.has(selected.goalId)) return;
    const timer = window.setInterval(() => {
      void actionsClient
        .getGoalStatus(selected.goalId)
        .then((s) => {
          if (s.now.campaigns.length > 0) setGoalStatus(s);
        })
        .catch(() => {});
    }, 1500);
    return () => window.clearInterval(timer);
  }, [mode, hasLiveCampaigns, actionsClient, selected?.goalId, state.events.length]);

  const launchEvent = useMemo(
    () =>
      threadAsks.find((ev) => {
        const a = askPayload(ev);
        if (!a) return false;
        const uiProps = (ev.ui?.props ?? {}) as Record<string, unknown>;
        const toolName = typeof uiProps.toolName === 'string' ? uiProps.toolName : '';
        const isAttachPage = toolName === 'page.attach_user_page' || /attach_user_page/i.test(a.title);
        return (
          a.askType === 'plan_approval' ||
          String(ev.ui?.component ?? '').includes('creative_draft') ||
          toolName === 'creative.draft_post' ||
          toolName === 'ads.create_campaign' ||
          (a.askType === 'action_approval' && !isAttachPage)
        );
      }),
    [threadAsks]
  );
  const launchAsk = launchEvent ? askPayload(launchEvent) ?? undefined : undefined;
  const latestAssistantMessage = useMemo(() => {
    if (!selected?.threadId) return null;
    for (let i = state.events.length - 1; i >= 0; i--) {
      const ev = state.events[i];
      if (ev.threadId !== selected.threadId) continue;
      if (ev.type === 'message') {
        const p = ev.payload as { source?: string; role?: string; text?: string } | undefined;
        const isUser = p?.source === 'user' || p?.role === 'user';
        if (isUser) return null;
        const text =
          (typeof p?.text === 'string' && p.text.trim()) ||
          (typeof ev.fallbackText === 'string' && ev.fallbackText.trim()) ||
          '';
        if (text) return text;
      } else if (ev.type === 'error') {
        const p = ev.payload as { message?: string } | undefined;
        const msg =
          (typeof p?.message === 'string' && p.message.trim()) ||
          (typeof ev.fallbackText === 'string' && ev.fallbackText.trim()) ||
          'Something went wrong.';
        return `Error: ${msg}`;
      }
    }
    return null;
  }, [state.events, selected?.threadId]);
  const latestError = useMemo(
    () => (selected?.threadId ? selectLatestThreadError(state.events, selected.threadId) : null),
    [state.events, selected?.threadId]
  );

  useEffect(() => {
    if (!latestError || !selected?.goalId) return;
    setLaunchingAuto(false);
    if (launchedGoalIdsRef.current.has(selected.goalId)) {
      launchedGoalIdsRef.current.delete(selected.goalId);
      try {
        window.sessionStorage.setItem('proba.launchedGoalIds', JSON.stringify([...launchedGoalIdsRef.current]));
      } catch {
        // ignore storage errors
      }
    }
  }, [latestError, selected?.goalId]);

  // AI-native default: in Auto Mode keep Co-pilot collapsed so LaunchPreviewCard / Command Center stays clean;
  // in Controlled Mode open Co-pilot when pre-launch or when asks are pending.
  const copilotOpen = copilotOverride ?? (mode === 'controlled' ? (!hasLiveCampaigns || openAskCount > 0) : false);
  const campaignIds = useMemo(
    () => (goalStatus ? goalStatus.now.campaigns.map((c) => c.probaCampaignId) : undefined),
    [goalStatus]
  );
  const platforms = useMemo(
    () => (goalStatus ? goalStatus.now.campaigns.map((c) => c.platform) : undefined),
    [goalStatus]
  );

  if (!state.hasLoaded) {
    return (
      <div className="flex h-full" aria-busy="true" aria-label="Loading goals">
        <div className="hidden w-80 shrink-0 space-y-3 border-r p-4 lg:block">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <div className="flex-1 space-y-4 p-8">
          <Skeleton className="h-8 w-1/2" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="mt-8 h-40 w-full" />
          <Skeleton className="h-24 w-3/4" />
        </div>
      </div>
    );
  }

  if (goals.length === 0) {
    if (mode === 'auto') {
      return (
        <div className="h-full overflow-y-auto px-4 py-6 md:px-6">
          <MagicPromptCanvas
            hasConnectedPlatform={hasConnectedPlatform}
            platformConnections={platformConnections}
            defaultCurrency={accountCurrency}
            userRole={userRole}
            goals={goals}
            onBeforeCreate={() => {
              awaitingNewGoalRef.current = new Set(goals.map((g) => g.goalId));
            }}
            onCreated={() => {
              if (!awaitingNewGoalRef.current) {
                awaitingNewGoalRef.current = new Set(goals.map((g) => g.goalId));
              }
            }}
            onConnectPlatform={
              actionsClient
                ? async (provider) => {
                    const r = await actionsClient.startConnection(provider);
                    window.location.assign(r.authorizeUrl);
                  }
                : undefined
            }
          />
        </div>
      );
    }
    const steps = [
      { title: 'Describe your goal', body: 'A product to launch, a market to test or an offer to validate.' },
      { title: 'Approve the plan', body: 'Proba proposes channels, creative and budget. Nothing runs until you approve.' },
      { title: 'Track the results', body: 'Follow spend against your cap, conversions and test winners live.' },
    ];
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="w-full max-w-3xl rounded-xl border bg-card shadow-card">
          <EmptyState
            icon={<Target className="h-6 w-6" />}
            title="Create your first goal"
            description="Tell Proba what you want to launch or test. It will research, propose a plan and wait for your approval before spending anything."
            action={
              <Button onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New goal
              </Button>
            }
          />
          <ol className="grid gap-px overflow-hidden rounded-b-xl border-t bg-border sm:grid-cols-3" aria-label="How Proba works">
            {steps.map((step, i) => (
              <li key={step.title} className="bg-surface-sunken/60 px-5 py-4">
                <p className="text-caption font-semibold uppercase tracking-wide text-primary">Step {i + 1}</p>
                <p className="mt-1 text-body font-semibold text-foreground">{step.title}</p>
                <p className="mt-0.5 text-body text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
        <NewGoalDialog open={creating} onClose={() => setCreating(false)} />
      </div>
    );
  }

  if (!selectedId) {
    if (mode === 'auto') {
      return (
        <div className="h-full overflow-y-auto px-4 py-6 md:px-6">
          <MagicPromptCanvas
            hasConnectedPlatform={hasConnectedPlatform}
            platformConnections={platformConnections}
            defaultCurrency={accountCurrency}
            userRole={userRole}
            goals={goals}
            onBeforeCreate={() => {
              awaitingNewGoalRef.current = new Set(goals.map((g) => g.goalId));
            }}
            onCreated={() => {
              if (!awaitingNewGoalRef.current) {
                awaitingNewGoalRef.current = new Set(goals.map((g) => g.goalId));
              }
            }}
            onConnectPlatform={
              actionsClient
                ? async (provider) => {
                    const r = await actionsClient.startConnection(provider);
                    window.location.assign(r.authorizeUrl);
                  }
                : undefined
            }
          />
        </div>
      );
    }
    return (
      <div className="h-full overflow-y-auto px-4 py-6 md:px-6">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 id="goals-list-heading" className="text-heading text-foreground">
                Goals
              </h1>
              <p className="text-body text-muted-foreground">
                {active} active · {goals.length} total · Pick a goal to open its Command Center or press ⌘K anytime.
              </p>
            </div>
            <Button onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New goal
            </Button>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {goals.map((goal) => (
              <li key={goal.goalId} className="rounded-xl border bg-surface shadow-card">
                <GoalListItem goal={goal} selected={false} pending={goal.threadId ? pendingByThread.get(goal.threadId) ?? 0 : 0} />
              </li>
            ))}
          </ul>
        </div>
        <NewGoalDialog open={creating} onClose={() => setCreating(false)} />
      </div>
    );
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {/* Compact Top Goal Switcher Bar — frees 320px for Analytics + Co-pilot */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-surface-sunken/40 px-4 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setGoalsDrawerOpen(true)}
            aria-expanded={goalsDrawerOpen}
            aria-controls="goals-switcher-drawer"
          >
            <Target className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span className="max-w-[220px] truncate">{selected ? selected.title : 'Select goal'}</span>
            <Badge tone="neutral" className="ml-0.5">{active} active / {goals.length}</Badge>
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          </Button>
          <Badge tone={hasConnectedPlatform ? 'success' : 'neutral'}>
            {hasConnectedPlatform ? 'Your Account' : 'Proba Managed'}
          </Badge>
          <span className="hidden text-[11px] text-muted-foreground sm:inline">⌘K</span>
        </div>
        {!(mode === 'auto' && hasLiveCampaigns) && (
          <Button
            size="sm"
            onClick={() => {
              if (mode === 'auto') {
                window.location.hash = routeHref({ section: 'goals' });
              } else {
                setCreating(true);
              }
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New goal
          </Button>
        )}
      </div>

      {goalsDrawerOpen && (
        <div className="fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
            aria-hidden="true"
            onClick={() => setGoalsDrawerOpen(false)}
          />
          <section
            id="goals-switcher-drawer"
            aria-labelledby="goals-list-heading"
            className="relative z-50 flex h-full w-80 max-w-[85vw] flex-col border-r bg-surface shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 border-b px-4 py-3.5">
              <div>
                <h1 id="goals-list-heading" className="text-title text-foreground">
                  Goals
                </h1>
                <p className="text-caption text-muted-foreground">
                  {active} active · {goals.length} total
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button size="sm" onClick={() => { setGoalsDrawerOpen(false); setCreating(true); }}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setGoalsDrawerOpen(false)} aria-label="Close goals drawer">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <ul className="flex-1 space-y-1.5 overflow-y-auto p-3">
              {goals.map((goal) => (
                <li key={goal.goalId} onClick={() => setGoalsDrawerOpen(false)}>
                  <GoalListItem goal={goal} selected={goal.goalId === selected?.goalId} pending={goal.threadId ? pendingByThread.get(goal.threadId) ?? 0 : 0} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      <section aria-label={selected ? `Goal: ${selected.title}` : 'Goal'} className="flex min-h-0 min-w-0 flex-1 flex-col">
        {selected ? (
          <>
            {mode === 'controlled' && (
              <GoalHeader
                goal={selected}
                totalBudget={goalStatus?.spend.totalCap}
                status={status}
                compact={shortViewport}
                hasLiveCampaigns={hasLiveCampaigns}
                copilotOpen={copilotOpen}
                openAskCount={openAskCount}
                onToggleCopilot={() => setCopilotOverride(!copilotOpen)}
              />
            )}
            <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
              <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-6 md:px-6">
                <div className={cn('mx-auto w-full min-w-0 space-y-5', mode === 'auto' ? 'max-w-[1600px]' : 'max-w-4xl')}>
                  {latestError &&
                    (mode === 'controlled' ||
                      (hasLiveCampaigns && !/no longer pending|already answered|approval.*expired/i.test(latestError.message))) && (
                    <Callout tone="danger" role="alert">
                      <span className="font-semibold">Launch failed:</span> {customerFacingText(latestError.message, { managed: userRole === 'instant_managed' })}
                    </Callout>
                  )}
                  {mode === 'auto' && !hasLiveCampaigns && (
                    <LaunchPreviewCard
                      goalTitle={selected.title}
                      event={launchEvent}
                      ask={launchAsk}
                      status={status}
                      assistantReply={latestAssistantMessage}
                      launchError={latestError?.message ?? null}
                      onReply={
                        selected.threadId
                          ? async (text) => {
                              await sendMessage(text, selected.threadId!);
                            }
                          : undefined
                      }
                      onPlanAsync={
                        selected.goalId && typeof actionsClient?.planGoalAsync === 'function'
                          ? async () => {
                              await actionsClient.planGoalAsync!(selected.goalId);
                            }
                          : undefined
                      }
                      landingPageUrl={goalLandingPageUrlFromAsks(threadAsks.map((ev) => askPayload(ev)))}
                      dailyBudget={selected.metrics?.budget ?? 25}
                      currency={selected.metrics?.currency ?? accountCurrency}
                      isPublishing={Boolean(
                        selected &&
                          launchedGoalIdsRef.current.has(selected.goalId) &&
                          !launchAsk &&
                          !latestError &&
                          status?.state !== 'error' &&
                          !latestAssistantMessage?.startsWith('Error:')
                      )}
                      isInstantManaged={userRole === 'instant_managed'}
                      hasConnectedPlatform={hasConnectedPlatform}
                      canSwitchMode={canSwitchMode}
                      submitting={launchingAuto}
                      oneClick
                      onConnectPlatform={
                        actionsClient
                          ? (provider) => {
                              void actionsClient.startConnection(provider).then((r) => {
                                window.location.assign(r.authorizeUrl);
                              });
                            }
                          : undefined
                      }
                      onSwitchToControlled={() => {
                        setMode('controlled');
                        setCopilotOverride(true);
                      }}
                      onLaunch={async (edited) => {
                        if (!launchEvent) return;
                        const askId = launchAsk?.askId;
                        // Never send the same approval twice: Hub auto-answers the follow-up,
                        // so a second click on the same askId hits an expired/already-answered approval.
                        if (askId && autoApprovedRef.current.has(askId)) return;
                        if (askId) {
                          autoApprovedRef.current.add(askId);
                        }
                        launchedGoalIdsRef.current.add(selected.goalId);
                        try {
                          window.sessionStorage.setItem('proba.launchedGoalIds', JSON.stringify([...launchedGoalIdsRef.current]));
                        } catch {
                          // ignore storage errors
                        }
                        
                        // Track one-click plan approval for managed users
                        const launchProps = (launchEvent.ui?.props ?? {}) as Record<string, unknown>;
                        const planLaunch = launchProps.toolName === 'ads.create_campaign' ? null : planLaunchOf(launchProps);
                        const isOneClickPlan = planLaunch !== null;
                        if (isOneClickPlan && userRole === 'instant_managed' && askId) {
                          pendingOneClickPlanRef.current = { goalId: selected.goalId, askId };
                        }
                        
                        setLaunchingAuto(true);
                        try {
                          const values = planLaunch ? { ...(edited ?? {}), oneClick: oneClickBinding(planLaunch) } : edited;
                          const success = await respond(launchEvent, {
                            id: 'approve',
                            ...(values ? { values } : {}),
                          });
                          // If respond failed (returned false), clear guards so retry is allowed
                          if (!success) {
                            if (askId) {
                              autoApprovedRef.current.delete(askId);
                            }
                            if (pendingOneClickPlanRef.current?.askId === askId) {
                              pendingOneClickPlanRef.current = null;
                            }
                          }
                          // Note: pending state for successful approvals is cleared by ask_resolved event handler
                        } catch (error) {
                          // Clear the askId guard and pending state on failure so retry is allowed
                          if (askId) {
                            autoApprovedRef.current.delete(askId);
                          }
                          if (pendingOneClickPlanRef.current?.askId === askId) {
                            pendingOneClickPlanRef.current = null;
                          }
                          throw error;
                        } finally {
                          setLaunchingAuto(false);
                        }
                      }}
                    />
                  )}
                  {mode === 'auto' && hasLiveCampaigns && goalStatus && (() => {
                    const isCancelled = goalStatus.goal.status === 'cancelled';
                    const hasPausedCells = goalStatus.now.campaigns.some((c) => c.providerCampaignId && c.delivery?.state === 'paused');
                    const hasActiveCells = goalStatus.now.campaigns.some((c) => c.providerCampaignId && c.delivery?.state !== 'paused');
                    const isPaused = goalStatus.goal.status === 'paused' || (hasPausedCells && !hasActiveCells);
                    const statusDot = isCancelled
                      ? 'bg-red-500'
                      : isPaused
                        ? 'bg-amber-500'
                        : 'bg-[#84CC16]';
                    const statusText = isCancelled
                      ? 'Cancelled'
                      : isPaused
                        ? 'Paused (Ready to Activate)'
                        : goalStatus.now.state === 'running'
                          ? 'Live & Optimizing'
                          : 'Active';
                    const creative = goalCreative?.creative;
                    const creativeImgUrl =
                      creative && 'imageUrl' in creative && typeof creative.imageUrl === 'string' && creative.imageUrl
                        ? creative.imageUrl
                        : creative && 'mediaUrl' in creative && typeof creative.mediaUrl === 'string' && creative.mediaUrl
                          ? creative.mediaUrl
                          : null;
                    const agg = aggregateGoalMetrics(goalStatus);
                    const capCurrency = goalStatus.spend.currency ?? selected.metrics?.currency ?? accountCurrency;
                    return (
                    <div className="space-y-5">
                      {/* Option 2 Command Header Strip */}
                      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 text-[#09090B] shadow-sm space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-3 min-w-0">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-[11px] font-semibold text-[#09090B]">
                              <span className={cn('h-2 w-2 rounded-full', statusDot)} />
                              {statusText}
                            </span>
                            <h2 className="truncate text-xl font-bold text-[#09090B]">{selected.title}</h2>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                downloadGoalReport({
                                  goalTitle: selected.title,
                                  goalId: selected.goalId,
                                  status: goalStatus,
                                  creative: goalCreative,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-caption font-semibold text-[#09090B] hover:bg-slate-50"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Download Report
                            </button>
                            <a
                              href={routeHref({ section: 'goals' })}
                              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-caption font-semibold text-[#09090B] hover:bg-slate-50"
                            >
                              + New Campaign
                            </a>
                            {actionsClient && typeof actionsClient.resumeGoal === 'function' && !isCancelled && hasPausedCells && (
                              <button
                                type="button"
                                disabled={autoActionBusy}
                                onClick={async () => {
                                  setAutoActionBusy(true);
                                  setAutoActionError(null);
                                  try {
                                    const res = await actionsClient.resumeGoal!(selected.goalId);
                                    if (res.failed > 0) {
                                      setAutoActionError(`Activated ${res.resumed} campaign(s), ${res.failed} failed to activate.`);
                                    }
                                    const refreshed = await actionsClient.getGoalStatus(selected.goalId);
                                    setGoalStatus(refreshed);
                                  } catch (err) {
                                    setAutoActionError((err as Error).message || 'Could not activate campaign.');
                                  } finally {
                                    setAutoActionBusy(false);
                                  }
                                }}
                                className="rounded-lg bg-[#10B981] px-3 py-1.5 text-caption font-semibold text-white hover:bg-[#059669] disabled:opacity-50"
                              >
                                Activate Ads
                              </button>
                            )}
                            {actionsClient && typeof actionsClient.requestReview === 'function' && !isCancelled && goalStatus.now.campaigns.length > 0 && (
                              <button
                                type="button"
                                disabled={autoActionBusy}
                                onClick={async () => {
                                  setAutoActionBusy(true);
                                  setAutoActionError(null);
                                  try {
                                    for (const c of goalStatus.now.campaigns) {
                                      await actionsClient.requestReview(c.probaCampaignId, { intent: 'brain' });
                                    }
                                    const refreshed = await actionsClient.getGoalStatus(selected.goalId);
                                    setGoalStatus(refreshed);
                                  } catch (err) {
                                    setAutoActionError((err as Error).message || 'Could not run AI campaign review.');
                                  } finally {
                                    setAutoActionBusy(false);
                                  }
                                }}
                                className="rounded-lg border border-[#2563EB]/40 bg-blue-50 px-3 py-1.5 text-caption font-semibold text-[#1D4ED8] hover:bg-blue-100 disabled:opacity-50"
                              >
                                Run AI Review
                              </button>
                            )}
                            {actionsClient && typeof actionsClient.pauseGoal === 'function' && !isCancelled && hasActiveCells && (
                              <button
                                type="button"
                                disabled={autoActionBusy}
                                onClick={async () => {
                                  setAutoActionBusy(true);
                                  setAutoActionError(null);
                                  try {
                                    const res = await actionsClient.pauseGoal!(selected.goalId);
                                    if (res.failed > 0) {
                                      setAutoActionError(`Paused ${res.paused} campaign(s), ${res.failed} failed to pause.`);
                                    }
                                    const refreshed = await actionsClient.getGoalStatus(selected.goalId);
                                    setGoalStatus(refreshed);
                                  } catch (err) {
                                    setAutoActionError((err as Error).message || 'Could not pause campaign.');
                                  } finally {
                                    setAutoActionBusy(false);
                                  }
                                }}
                                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-caption font-semibold text-[#09090B] hover:bg-slate-50 disabled:opacity-50"
                              >
                                Pause
                              </button>
                            )}
                            {actionsClient && typeof actionsClient.cancelGoal === 'function' && !isCancelled && (
                              confirmCancelAuto ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={autoActionBusy}
                                    onClick={async () => {
                                      setAutoActionBusy(true);
                                      setAutoActionError(null);
                                      try {
                                        await actionsClient.cancelGoal!(selected.goalId);
                                        setConfirmCancelAuto(false);
                                        const refreshed = await actionsClient.getGoalStatus(selected.goalId);
                                        setGoalStatus(refreshed);
                                      } catch (err) {
                                        setAutoActionError((err as Error).message || 'Could not cancel campaign.');
                                      } finally {
                                        setAutoActionBusy(false);
                                      }
                                    }}
                                    className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-caption font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                                  >
                                    Confirm cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={autoActionBusy}
                                    onClick={() => setConfirmCancelAuto(false)}
                                    className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-caption text-slate-600 hover:text-[#09090B]"
                                  >
                                    Keep
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={autoActionBusy}
                                  onClick={() => setConfirmCancelAuto(true)}
                                  className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-caption font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                                >
                                  Cancel campaign
                                </button>
                              )
                            )}
                            {canSwitchMode && (
                              <button
                                type="button"
                                onClick={() => setMode('controlled')}
                                className="rounded-lg bg-[#18181B] px-3 py-1.5 text-caption font-semibold text-white hover:bg-black"
                              >
                                Pro View
                              </button>
                            )}
                          </div>
                        </div>

                        {autoActionError && (
                          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-caption text-red-700">
                            {autoActionError}
                          </p>
                        )}
                        {latestAssistantMessage && /cap|exceeded|blocked|refused|option/i.test(latestAssistantMessage) && (
                          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-caption text-amber-900">
                            <p className="min-w-0 flex-1 line-clamp-2">
                              <span className="font-semibold">Proba Co-pilot Note:</span> {latestAssistantMessage.replace(/\*\*/g, '')}
                            </p>
                            {canSwitchMode && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMode('controlled');
                                  setCopilotOverride(true);
                                }}
                                className="shrink-0 font-semibold text-[#2563EB] hover:underline"
                              >
                                View options →
                              </button>
                            )}
                          </div>
                        )}

                        {/* 6-Metric Live Telemetry Strip */}
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                          <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                            <div className="text-[11px] uppercase tracking-wide text-slate-500">Spent</div>
                            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#09090B]">
                              {agg.spend !== null ? formatCurrency(agg.spend, capCurrency) : formatCurrency(0, capCurrency)}
                            </div>
                          </div>
                          <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                            <div className="text-[11px] uppercase tracking-wide text-slate-500">Total Budget</div>
                            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#09090B]">
                              {goalStatus.spend.totalCap !== null
                                ? formatCurrency(goalStatus.spend.totalCap, capCurrency)
                                : goalStatus.spend.dailyCap !== null
                                  ? `${formatCurrency(goalStatus.spend.dailyCap, capCurrency)}/d`
                                  : 'Auto'}
                            </div>
                            {goalStatus.spend.totalCap !== null && goalStatus.spend.dailyCap !== null && (
                              <div className="mt-0.5 text-[10px] text-slate-500">
                                {formatCurrency(goalStatus.spend.dailyCap, capCurrency)}/d max
                              </div>
                            )}
                          </div>
                          <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                            <div className="text-[11px] uppercase tracking-wide text-slate-500">Impressions</div>
                            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#09090B]">
                              {agg.impressions !== null ? formatNumber(agg.impressions) : '—'}
                            </div>
                          </div>
                          <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                            <div className="text-[11px] uppercase tracking-wide text-slate-500">Clicks</div>
                            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#09090B]">
                              {agg.clicks !== null ? formatNumber(agg.clicks) : '—'}
                            </div>
                          </div>
                          <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                            <div className="text-[11px] uppercase tracking-wide text-slate-500">CTR</div>
                            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#09090B]">
                              {agg.ctr !== null ? `${agg.ctr.toFixed(2)}%` : '—'}
                            </div>
                          </div>
                          <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                            <div className="text-[11px] uppercase tracking-wide text-slate-500">CPC</div>
                            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#09090B]">
                              {agg.cpc !== null ? formatCurrency(agg.cpc, capCurrency) : '—'}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Time-Series Analytics Charts in Auto / One-Click Mode */}
                      {(campaignIds?.length ?? 0) > 0 && (
                        <AnalyticsCharts campaignIds={campaignIds!} platforms={platforms} defaultCurrency={capCurrency} />
                      )}

                      {/* Full-Width 3-Column Bento Grid */}
                      <div className="grid gap-5 lg:grid-cols-12">
                        {/* Col 1 (4 cols): Active Ad Creative */}
                        <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-sm lg:col-span-4">
                          <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-3">
                            <h3 className="text-body font-semibold text-[#09090B]">Active Ad Creative</h3>
                            {creative && (
                              <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-600">
                                {creative.type}
                              </span>
                            )}
                          </div>
                          {creative ? (
                            <div className="mt-4 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5">
                              {creativeImgUrl && !creativeImgFailed && (
                                <img
                                  src={creativeImgUrl}
                                  alt={creative.headline ?? 'Ad creative'}
                                  onError={() => setCreativeImgFailed(true)}
                                  className="mb-3 h-44 w-full rounded-lg object-cover"
                                />
                              )}
                              <div className="text-body font-semibold text-[#09090B]">
                                {creative.headline ?? 'Untitled creative'}
                              </div>
                              <p className="mt-1.5 text-caption text-slate-600 line-clamp-4">
                                {creative.body}
                              </p>
                            </div>
                          ) : (
                            <div className="mt-4 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-6 text-center text-caption text-slate-500">
                              No creative attached yet.
                            </div>
                          )}
                        </section>

                        {/* Col 2 (4 cols): Platform Delivery & Decisions */}
                        <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-sm space-y-4 lg:col-span-4">
                          {(() => {
                            const platformSummary = summarizePlatformLaunch(goalStatus);
                            const campaignByPlatform = new Map(
                              goalStatus.now.campaigns.map((c) => [c.platform.toLowerCase(), c])
                            );
                            const activeAllocations = platformSummary.outcomes
                              .filter((o) => o.status !== 'not_submitted' && o.status !== 'refused' && o.dailyBudget != null)
                              .map((o) => `${o.displayName} ${formatCurrency(o.dailyBudget!, o.currency ?? capCurrency)}/d`);
                            return (
                              <>
                                <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-3">
                                  <h3 className="text-body font-semibold text-[#09090B]">
                                    Platform Ads ({platformSummary.outcomes.length || goalStatus.now.campaigns.length})
                                  </h3>
                                </div>
                                {platformSummary.rebalanced && (
                                  <Callout tone="warning" className="text-caption">
                                    <span className="font-semibold">Budget rebalanced:</span>{' '}
                                    {platformSummary.rebalanceReason
                                      ? sanitizeCustomerText(platformSummary.rebalanceReason)
                                      : 'Budget was reallocated across active platforms.'}
                                    {activeAllocations.length > 0 && (
                                      <span className="mt-1 block font-mono text-[11px] text-foreground/80">
                                        Current allocation: {activeAllocations.join(' · ')}
                                      </span>
                                    )}
                                  </Callout>
                                )}
                                <ul className="space-y-2.5">
                                  {platformSummary.outcomes.map((outcome) => {
                                    const c = campaignByPlatform.get(outcome.platform);
                                    const nm = c?.delivery?.nativeMetrics;
                                    const statusToneClass =
                                      outcome.status === 'refused'
                                        ? 'text-red-700'
                                        : outcome.status === 'not_submitted' || outcome.status === 'not_delivering'
                                          ? 'text-amber-700'
                                          : 'text-slate-600';
                                    return (
                                      <li key={c?.probaCampaignId ?? `planned-${outcome.platform}`} className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3 text-caption">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                                            <span className={cn(
                                              'rounded px-1.5 py-0.5 text-[10px] font-bold uppercase',
                                              outcome.platform === 'meta' ? 'bg-blue-50 text-blue-700' : 'bg-orange-50 text-orange-700'
                                            )}>
                                              {outcome.platform}
                                            </span>
                                            {c?.campaignName && (
                                              <span className="truncate font-semibold text-[#09090B]">
                                                {c.campaignName.replace(/&amp;/g, '&')}
                                              </span>
                                            )}
                                            <span className={cn('font-medium', statusToneClass)}>{outcome.statusLabel}</span>
                                            {outcome.dailyBudget != null && (
                                              <span className="font-mono text-[11px] text-slate-500">
                                                · {formatCurrency(outcome.dailyBudget, outcome.currency ?? capCurrency)}/d
                                              </span>
                                            )}
                                          </div>
                                          {(c?.delivery?.postUrl || c?.delivery?.previewUrl) && (
                                            <a
                                              href={c.delivery?.postUrl ?? c.delivery?.previewUrl ?? '#'}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="font-semibold text-[#2563EB] hover:underline"
                                            >
                                              View ad ↗
                                            </a>
                                          )}
                                        </div>
                                        {nm && (
                                          <div className="mt-2 flex flex-wrap gap-3 border-t border-[#E5E7EB] pt-2 font-mono text-[11px] text-slate-600">
                                            {nm.impressions != null && <span>Impr: {formatNumber(nm.impressions)}</span>}
                                            {nm.clicks != null && <span>Clicks: {formatNumber(nm.clicks)}</span>}
                                            {nm.spend != null && <span>Spend: {formatCurrency(nm.spend, outcome.currency ?? capCurrency)}</span>}
                                          </div>
                                        )}
                                        {outcome.reason && (
                                          <div className={cn('mt-1.5 text-[11px]', outcome.status === 'refused' ? 'text-red-700' : 'text-amber-700')}>
                                            {sanitizeCustomerText(outcome.reason)}
                                          </div>
                                        )}
                                      </li>
                                    );
                                  })}
                                </ul>
                                {(() => {
                                  const planObj = (goalStatus.plan ?? {}) as Record<string, unknown>;
                                  const t = (planObj.targeting && typeof planObj.targeting === 'object' && !Array.isArray(planObj.targeting)
                                    ? planObj.targeting
                                    : null) as Record<string, unknown> | null;
                                  const reasonsObj = (planObj.reasons && typeof planObj.reasons === 'object' && !Array.isArray(planObj.reasons)
                                    ? planObj.reasons
                                    : null) as Record<string, unknown> | null;
                                  const parts: string[] = [];
                                  if (t) {
                                    if (Array.isArray(t.geolocations) && t.geolocations.length > 0) parts.push(`Geo: ${t.geolocations.join(', ')}`);
                                    if (Array.isArray(t.languages) && t.languages.length > 0) parts.push(`Lang: ${t.languages.join(', ')}`);
                                    if (t.ageMin != null || t.ageMax != null) parts.push(`Age: ${t.ageMin ?? 18}–${t.ageMax ?? 65}`);
                                    if (typeof t.gender === 'string') parts.push(`Gender: ${t.gender}`);
                                    if (Array.isArray(t.interests) && t.interests.length > 0) parts.push(`Interests: ${t.interests.slice(0, 5).join(', ')}`);
                                    if (Array.isArray(t.communities) && t.communities.length > 0) parts.push(`Subreddits: ${t.communities.slice(0, 5).join(', ')}`);
                                    if (Array.isArray(t.keywords) && t.keywords.length > 0) parts.push(`Keywords: ${t.keywords.slice(0, 5).join(', ')}`);
                                    if (Array.isArray(t.excludedKeywords) && t.excludedKeywords.length > 0) parts.push(`Excluded: ${t.excludedKeywords.slice(0, 4).join(', ')}`);
                                  }
                                  const reasonText = typeof reasonsObj?.targeting === 'string' ? sanitizeCustomerText(reasonsObj.targeting) : '';
                                  if (parts.length === 0 && !reasonText) return null;
                                  return (
                                    <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3 text-[11px] text-slate-600">
                                      <span className="font-semibold text-[#09090B]">Targeting:</span>{' '}
                                      {parts.length > 0 ? parts.join(' · ') : reasonText}
                                    </div>
                                  );
                                })()}
                              </>
                            );
                          })()}
                          {goalStatus.decisions.length > 0 && (
                            <div className="border-t border-[#F1F5F9] pt-3">
                              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Recent updates</div>
                              <ul className="mt-2 space-y-1.5 text-caption">
                                {goalStatus.decisions.slice(0, 3).map((d, i) => (
                                  <li key={i} className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-[#09090B]">
                                    {d.summary}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </section>

                        {/* Col 3 (4 cols): AI Brand Visibility (GEO) */}
                        <div className="lg:col-span-4">
                          <GeoVisibilityPanel
                            workspaceId={session?.workspaces?.[0]?.id ?? 'seedbed'}
                            goalId={selected.goalId}
                            brandName={selected.title}
                            landingPageUrl=""
                          />
                        </div>
                      </div>
                    </div>
                    );
                  })()}
                  {(mode === 'controlled' || (mode === 'auto' && hasLiveCampaigns && openAskCount > 0)) && (
                    <DecisionInbox
                      goalId={selected.goalId}
                      threadId={selected.threadId}
                      goalStatus={goalStatus}
                      onOpenCopilot={() => setCopilotOverride(true)}
                    />
                  )}
                  {mode === 'controlled' && (
                    <>
                      {hasLiveCampaigns && goalStatus && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              downloadGoalReport({
                                goalTitle: selected.title,
                                goalId: selected.goalId,
                                status: goalStatus,
                                creative: goalCreative,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-caption font-semibold text-[#09090B] hover:bg-slate-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download Report
                          </button>
                        </div>
                      )}
                      <GoalStatusPanel key={selected.goalId} goalId={selected.goalId} refreshKey={state.events.length} />
                      {hasLiveCampaigns && (
                        <AnalyticsCharts campaignIds={campaignIds} platforms={platforms} defaultCurrency={goalStatus?.spend.currency ?? 'GBP'} />
                      )}
                      <GeoVisibilityPanel
                        workspaceId={session?.workspaces?.[0]?.id ?? 'seedbed'}
                        goalId={selected.goalId}
                        brandName={selected.title}
                        landingPageUrl=""
                        onSendProposalToCopilot={(promptText) => {
                          setCopilotOverride(true);
                          if (selected.threadId) {
                            void sendMessage(promptText, selected.threadId);
                          } else {
                            navigator.clipboard?.writeText(promptText);
                          }
                        }}
                      />
                    </>
                  )}
                </div>
              </div>
              {copilotOpen && (
                <aside
                  aria-label="Proba Co-pilot"
                  className="fixed inset-y-0 right-0 z-30 flex min-h-0 w-full max-w-[400px] flex-col border-l bg-surface shadow-xl lg:static lg:z-auto lg:max-w-none lg:w-[400px] xl:w-[440px] lg:bg-surface-sunken/30 lg:shadow-none shrink-0"
                >
                  <div className="flex items-center justify-between border-b px-4 py-2.5">
                    <span className="text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                      Proba Co-pilot &amp; Overrides
                    </span>
                    <button
                      type="button"
                      onClick={() => setCopilotOverride(false)}
                      className="text-caption text-muted-foreground hover:text-foreground"
                    >
                      Collapse
                    </button>
                  </div>
                  <div data-testid="goal-thread-scroller" className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4">
                    <ThreadView threadId={selected.threadId} userName={session.user.name} />
                  </div>
                  <Composer threadId={selected.threadId} disabled={state.connection === 'closed'} />
                </aside>
              )}
            </div>
          </>
        ) : (
          <EmptyState icon={<Target className="h-6 w-6" />} title="Goal not found" description="This goal may have been removed or belongs to another workspace." />
        )}
      </section>
      <NewGoalDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
