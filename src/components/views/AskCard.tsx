import type { ReactNode } from 'react';
import { BookOpen, CircleHelp, ClipboardCheck, ShieldAlert } from 'lucide-react';
import type { IncomingEvent } from '../../lib/transport';
import { formatRelativeTime } from '../../lib/utils/format';
import { approvalUI, askPayload, selectLatestThreadError } from '../../state/selectors';
import { useWorkspace } from '../../state/workspace';
import { useExpiredAskIds, useGoals, useResolvedAskIds } from '../../state/hooks';
import { ComponentRenderer } from '../registry';
import { Badge } from '../ui/badge';
import { Callout } from '../ui/feedback';
import { ResearchReviewCard } from './ResearchReviewCard';

const typeMeta = {
  clarify: { label: 'Question for you', icon: CircleHelp },
  plan_approval: { label: 'Plan awaiting approval', icon: ClipboardCheck },
  action_approval: { label: 'Approval required', icon: ShieldAlert },
  research_review: { label: 'Research review', icon: BookOpen },
} as const;

export function AskCard({ event, context, showTime = true }: { event: IncomingEvent; context?: ReactNode; showTime?: boolean }) {
  const { state, respond } = useWorkspace();
  const resolved = useResolvedAskIds();
  const expiredAsks = useExpiredAskIds();
  const goals = useGoals();
  const ask = askPayload(event);
  if (!ask) return null;
  const ui = approvalUI(event, goals);

  const meta = typeMeta[ask.askType as keyof typeof typeMeta] ?? typeMeta.action_approval;
  const Icon = meta.icon;
  const decision = state.decisions[ask.askId];
  const expired = expiredAsks.has(ask.askId);
  const isResolved = resolved.has(ask.askId) || decision?.state === 'submitted';
  const disabled = isResolved || decision?.state === 'submitting';
  const isResearch = ask.askType === 'research_review';
  const threadError = selectLatestThreadError(state.events, event.threadId);
  const askError =
    !isResolved && threadError && (!threadError.askId || threadError.askId === ask.askId)
      ? threadError.message
      : null;

  const outcome =
    isResearch && decision?.choice === 'reject'
      ? 'You left this research unaccepted. Campaign create stays blocked. This was not a spend decision.'
      : isResearch && decision?.choice === 'edit'
        ? 'You invalidated this research revision. A new gather is required. This was not a spend decision.'
        : isResearch
          ? 'You accepted this sourced research revision. This does not approve spend or launch a campaign.'
          : decision?.choice === 'reject'
            ? 'You declined this request.'
            : decision?.choice === 'edit'
              ? 'You asked for changes. Reply in this thread with what you would like revised.'
              : ask.askType === 'clarify'
                ? 'Answer sent. Proba is continuing with your choice.'
                : ask.askType === 'plan_approval'
                  ? 'You approved this plan. Proba is proceeding.'
                  : 'You approved this change. Proba is applying it.';

  return (
    <section aria-label={`${meta.label}: ${ask.title}`} className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-caption font-semibold uppercase tracking-wide text-primary">
          <Icon className="h-4 w-4" aria-hidden="true" />
          {meta.label}
        </span>
        {!isResolved && <Badge tone="warning">Awaiting your decision</Badge>}
        {context}
        {showTime && (
          <time dateTime={event.at} className="ml-auto text-caption text-muted-foreground">
            {formatRelativeTime(event.at)}
          </time>
        )}
      </div>
      {ask.askType === 'clarify' && ask.description && <p className="text-body text-muted-foreground">{ask.description}</p>}
      {isResearch ? (
        <ResearchReviewCard ask={ask} event={event} disabled={disabled} resolved={isResolved} onAction={(request) => respond(event, request)} />
      ) : ui ? (
        <ComponentRenderer
          ui={ui as never}
          fallbackText={event.fallbackText ?? ask.title}
          disabled={disabled}
          resolved={isResolved}
          error={askError}
          onAction={(request) => respond(event, request)}
        />
      ) : (
        <ComponentRenderer
          ui={{ component: 'approval_card', version: '1.0.0', props: { title: ask.title, description: ask.description, risk: ask.risk } }}
          fallbackText={event.fallbackText ?? ask.title}
          disabled={disabled}
          resolved={isResolved}
          error={askError}
          onAction={(request) => respond(event, request)}
        />
      )}
      {isResolved && (
        <Callout tone={expired || decision?.choice === 'reject' ? 'info' : 'success'} role="status">
          <span className="inline-flex items-center gap-1.5">
            {expired
              ? 'This request expired because the run behind it can no longer continue. Nothing was run from it.'
              : decision
                ? outcome
                : 'This request has been resolved.'}
          </span>
        </Callout>
      )}
      {decision?.state === 'submitting' && <p className="sr-only" role="status">Sending your decision…</p>}
    </section>
  );
}

