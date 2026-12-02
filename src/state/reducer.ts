import type { ControlAction } from '../lib/protocol';
import type { ConnectionStatus, IncomingEvent } from '../lib/transport';
import type { AskDecision, LocalMessage } from './selectors';

export type OperationsState = 'running' | 'paused' | 'stopped';

const OPERATIONS_STATES: readonly OperationsState[] = ['running', 'paused', 'stopped'];

/**
 * The execution state the Hub persists and reports on every control status event
 * (payload.executionState). Anything else, including status events that are not about
 * control, carries no execution state.
 */
export function executionStateOf(event: IncomingEvent): OperationsState | null {
  if (event.type !== 'status') return null;
  const value = (event.payload as { executionState?: unknown }).executionState;
  return OPERATIONS_STATES.includes(value as OperationsState) ? (value as OperationsState) : null;
}

/** A control command the Hub has applied: what was asked and the state it left the workspace in. */
export interface ControlOutcome {
  seq: number;
  action?: string;
  executionState: OperationsState;
}

export interface WorkspaceState {
  events: IncomingEvent[];
  connection: ConnectionStatus;
  hasLoaded: boolean;
  localMessages: LocalMessage[];
  decisions: Record<string, AskDecision>;
  operations: OperationsState;
  pendingControl: ControlAction | null;
  /** The latest control the Hub confirmed in this session's event stream (null until one arrives). */
  lastControl: ControlOutcome | null;
  /** Asks that were already answered (by this client or auto-answered by Hub) - late errors are suppressed */
  alreadyAnswered: Set<string>;
}

type Action =
  | { type: 'event'; event: IncomingEvent }
  | { type: 'connection'; status: ConnectionStatus }
  | { type: 'local_message'; message: LocalMessage }
  | { type: 'local_message_status'; clientMsgId: string; status: LocalMessage['status'] }
  | { type: 'decision'; askId: string; decision: AskDecision | null }
  | { type: 'control_pending'; action: ControlAction | null }
  | { type: 'mark_already_answered'; askId: string };

export const initialWorkspaceState: WorkspaceState = {
  events: [],
  connection: 'connecting',
  hasLoaded: false,
  localMessages: [],
  decisions: {},
  operations: 'running',
  pendingControl: null,
  lastControl: null,
  alreadyAnswered: new Set(),
};

export function workspaceReducer(state: WorkspaceState, action: Action): WorkspaceState {
  switch (action.type) {
    case 'event': {
      if (state.events.some((e) => e.seq === action.event.seq)) return state;
      let localMessages = state.localMessages;
      if (action.event.type === 'ack') {
        const clientMsgId = (action.event.payload as { clientMsgId?: string }).clientMsgId;
        localMessages = localMessages.map((m) => (m.clientMsgId === clientMsgId ? { ...m, status: 'sent' } : m));
      }
      let decisions = state.decisions;
      if (action.event.type === 'error') {
        const { askId, retryable } = action.event.payload as { askId?: unknown; retryable?: unknown };
        // Suppress late error events for asks that were already answered (by this client or Hub auto-answer)
        // BUT only if the error is NOT retryable - retryable errors should always reopen the card
        const isAlreadyAnswered = typeof askId === 'string' && state.alreadyAnswered.has(askId);
        
        // Reopen the card when:
        // - retryable is not false (the Hub says this can be retried)
        // - AND either the ask is NOT already answered, OR it IS retryable (retryable errors override already-answered)
        if (typeof askId === 'string' && askId in decisions && retryable !== false && (!isAlreadyAnswered || retryable === true)) {
          decisions = { ...decisions };
          delete decisions[askId];
        } else if (askId === undefined && retryable !== false) {
          // Clear any in-flight 'submitting' decision if an error arrives without askId so buttons don't stay stuck.
          const hasSubmitting = Object.values(decisions).some((d) => d.state === 'submitting');
          if (hasSubmitting) {
            decisions = { ...decisions };
            for (const [id, d] of Object.entries(decisions)) {
              if (d.state === 'submitting') delete decisions[id];
            }
          }
        }
      }
      // The Hub is the source of truth for pause / emergency stop: events (live or replayed on
      // reconnect) set the state, the UI never assumes it from a button press.
      const executionState = executionStateOf(action.event);
      const control: Partial<WorkspaceState> = executionState
        ? {
            operations: executionState,
            pendingControl: null,
            lastControl: {
              seq: action.event.seq,
              action: (action.event.payload as { state?: string }).state,
              executionState,
            },
          }
        : {};
      return { ...state, ...control, events: [...state.events, action.event], localMessages, decisions, hasLoaded: true };
    }
    case 'connection':
      return { ...state, connection: action.status, hasLoaded: state.hasLoaded || action.status === 'open' };
    case 'local_message':
      return { ...state, localMessages: [...state.localMessages, action.message] };
    case 'local_message_status':
      return {
        ...state,
        localMessages: state.localMessages.map((m) =>
          m.clientMsgId === action.clientMsgId ? { ...m, status: action.status } : m
        ),
      };
    case 'decision': {
      const decisions = { ...state.decisions };
      if (action.decision) decisions[action.askId] = action.decision;
      else delete decisions[action.askId];
      return { ...state, decisions };
    }
    case 'control_pending':
      return { ...state, pendingControl: action.action };
    case 'mark_already_answered': {
      const alreadyAnswered = new Set(state.alreadyAnswered);
      alreadyAnswered.add(action.askId);
      return { ...state, alreadyAnswered };
    }
    default:
      return state;
  }
}

