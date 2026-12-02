import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import type { ControlAction } from '../lib/protocol';
import { buildCreateGoalPayload, type CreateGoalInput } from '../lib/research';
import { TransportError, type IncomingEvent, type OutgoingCommand, type TransportClient } from '../lib/transport';
import { createId } from '../lib/utils/id';
import { useToast } from '../components/ui/toast';
import type { AskDecision } from './selectors';
import { initialWorkspaceState, workspaceReducer, type OperationsState, type WorkspaceState } from './reducer';
export type { OperationsState, WorkspaceState } from './reducer';
import { askPayload } from './selectors';

export interface ActionRequest {
  id: string;
  command?: Record<string, unknown>;
  values?: Record<string, unknown>;
}

export interface WorkspaceApi {
  state: WorkspaceState;
  sendMessage(text: string, threadId?: string): Promise<boolean>;
  respond(event: IncomingEvent, request: ActionRequest): Promise<boolean>;
  control(action: ControlAction): Promise<boolean>;
  createGoal(input: CreateGoalInput): Promise<boolean>;
  markAlreadyAnswered(askId: string): void;
}

const WorkspaceContext = createContext<WorkspaceApi | null>(null);

const ASK_CHOICES = ['approve', 'reject', 'edit'] as const;

/** How long a control press waits for the Hub's status event before telling the user it is unconfirmed. */
export const CONTROL_CONFIRM_TIMEOUT_MS = 10_000;

const CONTROL_TOASTS: Record<OperationsState, { tone: 'danger' | 'warning' | 'success'; title: string; description: string }> = {
  stopped: {
    tone: 'danger',
    title: 'Emergency stop engaged',
    description: 'All campaigns have been halted and no further spend will occur.',
  },
  paused: {
    tone: 'warning',
    title: 'All activity paused',
    description: 'Proba will not launch or change campaigns until you resume.',
  },
  running: {
    tone: 'success',
    title: 'Activity resumed',
    description: 'Proba is working on your goals again.',
  },
};

export function WorkspaceProvider({
  transport,
  onSessionExpired,
  children,
}: {
  transport: TransportClient;
  onSessionExpired: () => void;
  children: ReactNode;
}) {
  const [state, dispatch] = useReducer(workspaceReducer, initialWorkspaceState);
  const { notify } = useToast();
  const awaitingControl = useRef<{ timer: ReturnType<typeof setTimeout> } | null>(null);

  useEffect(
    () => () => {
      if (awaitingControl.current) clearTimeout(awaitingControl.current.timer);
    },
    []
  );

  // The Hub confirms a control by persisting the state and emitting a status event carrying
  // executionState (reduced into state.operations). Only now do we tell the user it took effect.
  useEffect(() => {
    const outcome = state.lastControl;
    const waiting = awaitingControl.current;
    if (!outcome || !waiting) return;
    clearTimeout(waiting.timer);
    awaitingControl.current = null;
    notify(CONTROL_TOASTS[outcome.executionState]);
  }, [state.lastControl, notify]);

  useEffect(() => {
    const offEvents = transport.subscribe((event) => dispatch({ type: 'event', event }));
    const offStatus = transport.onStatusChange((status) => dispatch({ type: 'connection', status }));
    transport.connect();
    dispatch({ type: 'connection', status: transport.status });
    return () => {
      offEvents();
      offStatus();
      transport.disconnect();
    };
  }, [transport]);

  const send = useCallback(
    async (type: OutgoingCommand['type'], payload: Record<string, unknown>, threadId?: string, clientMsgId = createId()) => {
      try {
        await transport.sendCommand({
          kind: 'command',
          clientMsgId,
          type,
          threadId,
          payload,
          sentAt: new Date().toISOString(),
        });
        return true;
      } catch (error) {
        if (error instanceof TransportError && error.code === 'unauthorized') {
          onSessionExpired();
          return false;
        }
        notify({
          tone: 'danger',
          title: "We couldn't complete that request",
          description: error instanceof Error ? error.message : 'Please try again.',
        });
        return false;
      }
    },
    [transport, notify, onSessionExpired]
  );

  const sendMessage = useCallback(
    async (text: string, threadId?: string) => {
      const clientMsgId = createId();
      dispatch({
        type: 'local_message',
        message: { clientMsgId, threadId, text, sentAt: new Date().toISOString(), status: 'sending' },
      });
      const ok = await send('send_message', { text }, threadId, clientMsgId);
      // The Hub accepts commands with 202 and does not emit ack events yet, so
      // an accepted command counts as sent.
      dispatch({ type: 'local_message_status', clientMsgId, status: ok ? 'sent' : 'failed' });
      return ok;
    },
    [send]
  );

  const respond = useCallback(
    async (event: IncomingEvent, request: ActionRequest): Promise<boolean> => {
      const ask = askPayload(event);
      const choice = (ASK_CHOICES as readonly string[]).includes(request.id)
        ? (request.id as AskDecision['choice'])
        : 'approve';
      if (ask) dispatch({ type: 'decision', askId: ask.askId, decision: { state: 'submitting', choice } });

      let ok: boolean;
      const command = request.command;
      const needsSpendToken =
        ask !== null &&
        (choice === 'approve' || choice === 'edit') &&
        (ask.askType === 'plan_approval' ||
          (ask.askType === 'action_approval' &&
            (ask.costEffect != null || ask.risk === 'high')) ||
          // A one-click launch binding is only honoured with a consumed single-use approval token.
          Boolean((request.values as { oneClick?: unknown } | undefined)?.oneClick));

      let approvalToken: string | undefined;
      if (needsSpendToken && transport.mintApprovalToken) {
        try {
          approvalToken = await transport.mintApprovalToken(ask.askId);
        } catch (error) {
          if (error instanceof TransportError) {
            if (error.code === 'unauthorized') {
              onSessionExpired();
            } else {
              notify({ tone: 'danger', title: 'Could not send', description: error.message });
            }
          } else {
            notify({ tone: 'danger', title: 'Could not send', description: 'Approval verification failed.' });
          }
          dispatch({ type: 'decision', askId: ask.askId, decision: null });
          return false;
        }
      }

      try {
        if (command && typeof command.type === 'string') {
          const basePayload = (command.payload as Record<string, unknown>) ?? {};
          const payloadWithToken =
            command.type === 'answer_ask' && approvalToken
              ? { ...basePayload, approvalToken }
              : basePayload;
          ok = await send(command.type as OutgoingCommand['type'], payloadWithToken, event.threadId);
        } else if (ask) {
        const values =
          request.values ?? ((ASK_CHOICES as readonly string[]).includes(request.id) ? undefined : { answer: request.id });
        try {
          ok = await send(
            'answer_ask',
            {
              askId: ask.askId,
              choice,
              ...(values ? { values } : {}),
              ...(approvalToken ? { approvalToken } : {}),
            },
            event.threadId
          );
        } catch (error) {
          // When Hub auto-answers a follow-up approval (or the client already answered it),
          // a second attempt hits approval_expired. Treat this as non-error: the approval
          // was already processed, so refresh state instead of showing a failure.
          if (
            error instanceof TransportError &&
            error.code === 'rejected' &&
            error.reason &&
            /approval.*(?:expired|already.*answered|no longer pending)/i.test(error.reason)
          ) {
            ok = true;
          } else {
            throw error;
          }
        }
        } else {
          ok = true;
        }

        if (ask) {
          dispatch({ type: 'decision', askId: ask.askId, decision: ok ? { state: 'submitted', choice } : null });
          if (ok) {
            // Mark this ask as already answered so late error events are suppressed (only on success)
            dispatch({ type: 'mark_already_answered', askId: ask.askId });
            notify({
              tone: choice === 'reject' ? 'neutral' : 'success',
              title:
                ask.askType === 'clarify'
                  ? 'Answer sent'
                  : ask.askType === 'research_review'
                    ? choice === 'reject'
                      ? 'Research left unaccepted'
                      : choice === 'edit'
                        ? 'Research revision invalidated'
                        : 'Research accepted (not spend)'
                    : choice === 'reject'
                      ? 'Request declined'
                      : ask.askType === 'plan_approval'
                        ? 'Plan approved'
                        : 'Change approved',
              description:
                ask.askType === 'research_review'
                  ? 'This does not approve spend or launch a campaign.'
                  : ask.title,
            });
          }
        }
      } catch (error) {
        // Clear submitting state on any error so the ask can be retried
        if (ask) {
          dispatch({ type: 'decision', askId: ask.askId, decision: null });
        }
        throw error;
      }
      return ok;
    },
    [send, notify, transport, onSessionExpired]
  );

  const control = useCallback(
    async (action: ControlAction) => {
      dispatch({ type: 'control_pending', action });
      if (awaitingControl.current) clearTimeout(awaitingControl.current.timer);
      const timer = setTimeout(() => {
        if (awaitingControl.current?.timer !== timer) return;
        awaitingControl.current = null;
        dispatch({ type: 'control_pending', action: null });
        notify({
          tone: 'warning',
          title: 'Waiting for Proba to confirm',
          description: 'The request was sent, but Proba has not confirmed it yet. The controls show the last confirmed state.',
        });
      }, CONTROL_CONFIRM_TIMEOUT_MS);
      awaitingControl.current = { timer };

      const ok = await send('control', { action });
      if (!ok && awaitingControl.current?.timer === timer) {
        clearTimeout(timer);
        awaitingControl.current = null;
        dispatch({ type: 'control_pending', action: null });
      }
      // Accepted is not applied: state.operations changes only when the Hub's status event arrives.
      return ok;
    },
    [send, notify]
  );

  const createGoal = useCallback(
    async (input: CreateGoalInput) => {
      const built = buildCreateGoalPayload(input);
      if (!built.ok) {
        notify({ tone: 'danger', title: 'Landing page URL is not valid', description: built.message });
        return false;
      }
      const ok = await send('create_goal', built.payload as unknown as Record<string, unknown>);
      if (ok) {
        notify({
          tone: 'success',
          title: 'Goal created',
          description: built.payload.userSuppliedInput
            ? 'The landing URL was sent with the goal. Research review still requires Hub and gateway; this is not spend approval.'
            : 'Proba is preparing a plan for your review.',
        });
      }
      return ok;
    },
    [send, notify]
  );

  const markAlreadyAnswered = useCallback((askId: string) => {
    dispatch({ type: 'mark_already_answered', askId });
  }, []);

  const api = useMemo<WorkspaceApi>(
    () => ({ state, sendMessage, respond, control, createGoal, markAlreadyAnswered }),
    [state, sendMessage, respond, control, createGoal, markAlreadyAnswered]
  );

  return <WorkspaceContext.Provider value={api}>{children}</WorkspaceContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useWorkspace(): WorkspaceApi {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}
