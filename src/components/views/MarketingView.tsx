import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, Plug, Sparkles } from 'lucide-react';
import { ActionsError, type ConnectionsState, type MetaPixel, type PlatformConnection } from '../../lib/actions/client';
import { takePendingOAuthCallback } from '../../lib/connections/callback';
import { getPlatformSpec } from '../../lib/platforms/registry';
import { formatDateTime } from '../../lib/utils/format';
import { useActionsClient } from '../../state/actions';
import { Badge, type Tone } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardBody, CardHeader } from '../ui/card';
import { Dialog } from '../ui/dialog';
import { Callout, EmptyState, Spinner } from '../ui/feedback';
import { Label, NativeSelect } from '../ui/field';
import { Page, PageHeader } from './common';

/** Providers the owner can connect today. Others are listed as coming soon. */
const ENABLED_PROVIDERS = new Set(['reddit', 'meta']);

const STATUS: Record<PlatformConnection['status'], { label: string; tone: Tone }> = {
  not_connected: { label: 'Not connected', tone: 'neutral' },
  pending_account: { label: 'Choose an ad account', tone: 'warning' },
  connected: { label: 'Connected', tone: 'success' },
  needs_reconnect: { label: 'Reconnect needed', tone: 'danger' },
};

const META_BILLING_URL = 'https://business.facebook.com/billing_hub/accounts';

const META_ACCOUNT_STATUS_LABELS: Record<string, string> = {
  '1': 'Active',
  ACTIVE: 'Active',
  '2': 'Disabled',
  DISABLED: 'Disabled',
  '3': 'Unsettled',
  UNSETTLED: 'Unsettled',
  '7': 'Pending risk review',
  PENDING_RISK_REVIEW: 'Pending risk review',
  '8': 'Pending settlement',
  PENDING_SETTLEMENT: 'Pending settlement',
  '9': 'In grace period',
  IN_GRACE_PERIOD: 'In grace period',
  '100': 'Pending closure',
  PENDING_CLOSURE: 'Pending closure',
  '101': 'Closed',
  CLOSED: 'Closed',
};

function formatMetaAccountStatus(status: number | string): string {
  return META_ACCOUNT_STATUS_LABELS[String(status).toUpperCase()] ?? String(status);
}

function resolveAccountBilling(connection: PlatformConnection): {
  billingReady: boolean | undefined;
  accountStatus: number | string | null | undefined;
} {
  const selected = connection.accountId
    ? connection.accounts?.find((a) => a.id === connection.accountId)
    : undefined;
  return {
    billingReady: connection.billingReady ?? selected?.billingReady,
    accountStatus: connection.account_status ?? selected?.account_status,
  };
}

function errorText(error: unknown): string {
  return error instanceof ActionsError ? error.message : 'Something went wrong. Try again.';
}

function AccountPicker({
  connection,
  busy,
  onSelect,
}: {
  connection: PlatformConnection;
  busy: boolean;
  onSelect: (accountId: string) => void;
}) {
  const id = useId();
  const accounts = connection.accounts ?? [];
  const [choice, setChoice] = useState(connection.accountId ?? accounts[0]?.id ?? '');
  if (!connection.connectedByMe) {
    return <p className="text-body text-muted-foreground">The member who connected this platform chooses the ad account.</p>;
  }
  if (accounts.length === 0) {
    return <p className="text-body text-muted-foreground">No ad accounts were found on this login. Check the account’s access on the platform, then reconnect.</p>;
  }
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-[16rem] flex-1">
        <Label htmlFor={`${id}-account`}>Ad account</Label>
        <NativeSelect id={`${id}-account`} value={choice} onChange={(e) => setChoice(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.id}
              {a.currency ? `, ${a.currency}` : ''}
              {a.businessName ? `, ${a.businessName}` : ''}
              {a.billingReady === false ? ', Billing issue' : ''})
            </option>
          ))}
        </NativeSelect>
      </div>
      <Button size="sm" loading={busy} disabled={!choice || choice === connection.accountId} onClick={() => onSelect(choice)}>
        Use this account
      </Button>
    </div>
  );
}

function MetaPixelPicker({
  connection,
  pixels,
  busy,
  onSelectPixel,
}: {
  connection: PlatformConnection;
  pixels: MetaPixel[];
  busy: boolean;
  onSelectPixel?: (pixelId: string | null) => void;
}) {
  const id = useId();
  const [choice, setChoice] = useState(connection.pixelId ?? '');

  useEffect(() => {
    setChoice(connection.pixelId ?? '');
  }, [connection.pixelId]);

  if (pixels.length === 0) return null;

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-[16rem] flex-1">
        <Label htmlFor={`${id}-pixel`}>Conversion pixel (optional)</Label>
        <NativeSelect id={`${id}-pixel`} value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="">None (no pixel tracking)</option>
          {pixels.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.id})
            </option>
          ))}
        </NativeSelect>
      </div>
      {onSelectPixel && (
        <Button
          size="sm"
          variant="outline"
          loading={busy}
          disabled={choice === (connection.pixelId ?? '')}
          onClick={() => onSelectPixel(choice || null)}
        >
          Save pixel
        </Button>
      )}
    </div>
  );
}

function ProviderCard({
  connection,
  enabled,
  busy,
  pixels,
  onConnect,
  onSelect,
  onSelectPixel,
  onDisconnect,
}: {
  connection: PlatformConnection;
  enabled: boolean;
  busy: string | null;
  pixels?: MetaPixel[];
  onConnect: () => void;
  onSelect: (accountId: string) => void;
  onSelectPixel?: (pixelId: string | null) => void;
  onDisconnect: () => void;
}) {
  const live = enabled && connection.available;
  const status = STATUS[connection.status];
  const connected = connection.status !== 'not_connected';
  const { billingReady, accountStatus } = resolveAccountBilling(connection);
  const showBillingBadge = connection.status === 'connected' && (billingReady !== undefined || accountStatus != null);
  return (
    <Card>
      <CardHeader
        title={connection.displayName}
        titleAs="h2"
        description={
          !enabled
            ? 'Coming soon.'
            : !connection.available
              ? 'Not set up on this Hub yet: the Proba app credentials for this platform are missing.'
              : 'Sign in on the platform to let Proba read and manage campaigns on one ad account.'
        }
      />
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={enabled ? status.tone : 'neutral'} dot>
            {enabled ? status.label : 'Coming soon'}
          </Badge>
          {showBillingBadge && (
            billingReady !== undefined ? (
              <Badge tone={billingReady ? 'success' : 'warning'} dot>
                {billingReady ? 'Billing ready' : 'Billing issue'}
              </Badge>
            ) : (
              <Badge tone={accountStatus === 1 || String(accountStatus).toUpperCase() === 'ACTIVE' ? 'success' : 'warning'} dot>
                {formatMetaAccountStatus(accountStatus!)}
              </Badge>
            )
          )}
          {showBillingBadge && billingReady !== undefined && accountStatus != null && (
            <Badge tone="neutral">{formatMetaAccountStatus(accountStatus)}</Badge>
          )}
          {connection.accountId && (
            <span className="text-body text-muted-foreground">
              Account: {connection.accountName ? `${connection.accountName} (${connection.accountId})` : connection.accountId}
            </span>
          )}
          {connection.connectedAt && (
            <span className="text-caption text-muted-foreground">Connected {formatDateTime(connection.connectedAt)}</span>
          )}
        </div>
        {connection.status === 'connected' && billingReady === false && (
          <Callout tone="warning" title="Meta billing setup required">
            <p>
              This ad account is not ready to run ads
              {accountStatus != null ? ` (${formatMetaAccountStatus(accountStatus)})` : ''}. Add or verify a payment method in Meta Billing before launching campaigns.
            </p>
            <a
              href={META_BILLING_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1.5 inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2 hover:text-primary"
            >
              Open Meta Billing
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </Callout>
        )}
        {connection.status === 'needs_reconnect' && (
          <Callout tone="danger">The platform stopped accepting this login. Reconnect to resume campaign actions and reviews.</Callout>
        )}
        {live && (connection.status === 'pending_account' || (connection.status === 'connected' && (connection.accounts?.length ?? 0) > 1)) && (
          <AccountPicker connection={connection} busy={busy === 'select'} onSelect={onSelect} />
        )}
        {live && connection.provider === 'meta' && connection.status === 'connected' && pixels && pixels.length > 0 && (
          <MetaPixelPicker
            connection={connection}
            pixels={pixels}
            busy={busy === 'pixel'}
            onSelectPixel={onSelectPixel}
          />
        )}
        {live && (
          <div className="flex flex-wrap gap-2">
            {(!connected || connection.status === 'needs_reconnect') && (
              <Button size="sm" loading={busy === 'connect'} onClick={onConnect}>
                {connected ? 'Reconnect' : `Connect ${connection.displayName}`}
              </Button>
            )}
            {connected && connection.connectedByMe !== false && (
              <Button size="sm" variant="outline" loading={busy === 'disconnect'} onClick={onDisconnect}>
                Disconnect
              </Button>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export function MarketingView() {
  const client = useActionsClient();
  const [state, setState] = useState<ConnectionsState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState<{ provider: string; op: string } | null>(null);
  const [confirm, setConfirm] = useState<PlatformConnection | null>(null);
  const [metaPixels, setMetaPixels] = useState<MetaPixel[]>([]);
  const callbackHandled = useRef(false);

  const metaConnection = state?.connections.find((c) => c.provider === 'meta');
  const metaConnected = metaConnection?.status === 'connected';
  const metaAccountId = metaConnection?.accountId ?? null;

  useEffect(() => {
    if (!client?.getMetaPixels || !metaConnected) {
      setMetaPixels([]);
      return;
    }
    const controller = new AbortController();
    void (async () => {
      try {
        const pixels = await client.getMetaPixels!(controller.signal);
        if (!controller.signal.aborted) {
          setMetaPixels(pixels);
        }
      } catch {
        // Fail open: pixel tracking is optional and should never block MarketingView.
        if (!controller.signal.aborted) {
          setMetaPixels([]);
        }
      }
    })();
    return () => controller.abort();
  }, [client, metaConnected, metaAccountId]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!client) return;
      try {
        setState(await client.listConnections(signal));
        setLoadError(null);
      } catch (error) {
        if ((error as { name?: string }).name === 'AbortError') return;
        setLoadError(errorText(error));
      }
    },
    [client]
  );

  useEffect(() => {
    if (!client) return;
    const controller = new AbortController();
    const pending = callbackHandled.current ? null : takePendingOAuthCallback();
    callbackHandled.current = true;
    void (async () => {
      if (pending) {
        setBusy({ provider: pending.provider, op: 'callback' });
        try {
          const connection = await client.completeConnection(pending.provider, {
            state: pending.state,
            ...(pending.code ? { code: pending.code } : {}),
            ...(pending.error ? { error: pending.error } : {}),
          });
          if (connection.status === 'pending_account' && connection.accounts?.length === 1) {
            const onlyAccount = connection.accounts[0];
            const selectedConn = await client.selectConnectionAccount(pending.provider, onlyAccount.id);
            setNotice({
              tone: 'success',
              text: `${selectedConn.displayName} connected (${onlyAccount.name}).`,
            });
          } else {
            setNotice({
              tone: 'success',
              text:
                connection.status === 'pending_account'
                  ? `${connection.displayName} is connected. Choose the ad account Proba should use.`
                  : `${connection.displayName} is connected.`,
            });
          }
        } catch (error) {
          setNotice({ tone: 'danger', text: errorText(error) });
        } finally {
          setBusy(null);
        }
      }
      await load(controller.signal);
    })();
    return () => controller.abort();
  }, [client, load]);

  const run = async (provider: string, op: string, fn: () => Promise<unknown>, success?: string) => {
    setBusy({ provider, op });
    setNotice(null);
    try {
      await fn();
      if (success) setNotice({ tone: 'success', text: success });
      await load();
    } catch (error) {
      setNotice({ tone: 'danger', text: errorText(error) });
    } finally {
      setBusy(null);
    }
  };

  const connect = async (provider: string) => {
    if (!client) return;
    setBusy({ provider, op: 'connect' });
    setNotice(null);
    try {
      const { authorizeUrl } = await client.startConnection(provider);
      window.location.assign(authorizeUrl);
    } catch (error) {
      setNotice({ tone: 'danger', text: errorText(error) });
      setBusy(null);
    }
  };

  return (
    <Page className="space-y-6">
      <PageHeader
        title="Marketing"
        description="Connect the ad platforms Proba may act on. You sign in on the platform; Proba keeps the login on the Hub only, and every campaign action is recorded against the connection and the person who approved it."
      />
      {!client && (
        <EmptyState icon={<Plug className="h-5 w-5" />} title="Not available here" description="Sign in to a Hub to manage ad platform connections." />
      )}
      {notice && (
        <Callout tone={notice.tone} role={notice.tone === 'danger' ? 'alert' : 'status'} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Callout>
      )}
      {loadError && <Callout tone="danger" role="alert">{loadError}</Callout>}
      {client && !state && !loadError && <Spinner label="Loading connections" />}
      {busy?.op === 'callback' && <Spinner label="Finishing the platform sign-in" />}
      {state && !state.enabled && (
        <Callout tone="info" title="Connections are off on this Hub">
          The Hub needs a connections key and the platform app credentials. See the local testing guide.
        </Callout>
      )}
      {state && (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            {state.connections.map((connection) => (
              <ProviderCard
                key={connection.provider}
                connection={connection}
                enabled={state.enabled && ENABLED_PROVIDERS.has(connection.provider)}
                busy={busy?.provider === connection.provider ? busy.op : null}
                pixels={connection.provider === 'meta' ? metaPixels : undefined}
                onConnect={() => void connect(connection.provider)}
                onSelect={(accountId) =>
                  void run(
                    connection.provider,
                    'select',
                    () => client!.selectConnectionAccount(connection.provider, accountId),
                    `${connection.displayName} will use ad account ${accountId}.`
                  )
                }
                onSelectPixel={
                  connection.provider === 'meta' && client?.selectMetaPixel
                    ? (pixelId) =>
                        void run(
                          connection.provider,
                          'pixel',
                          () => client.selectMetaPixel!(pixelId),
                          pixelId ? `Meta conversion pixel ${pixelId} saved.` : 'Meta conversion pixel cleared.'
                        )
                    : undefined
                }
                onDisconnect={() => setConfirm(connection)}
              />
            ))}
          </div>

          <section aria-labelledby="llm-marketing-heading" className="space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 id="llm-marketing-heading" className="text-title text-foreground">
                AI Search &amp; LLM Marketing
              </h2>
              <Badge tone="primary">Pluggable Channel</Badge>
            </div>
            <p className="text-body text-muted-foreground">
              Capture high-intent buyers directly inside conversational AI answers alongside Meta, Reddit, and Search.
            </p>
            <div className="grid gap-4 md:grid-cols-3">
              {(['chatgpt', 'claude', 'perplexity'] as const).map((id) => {
                const spec = getPlatformSpec(id);
                return (
                  <Card key={id}>
                    <CardHeader
                      title={spec.displayName}
                      titleAs="h3"
                      description="Tracks brand citations, share of AI voice, and sponsored answer placements."
                    />
                    <CardBody className="space-y-2.5">
                      <Badge tone="neutral">Tracked metrics ready</Badge>
                      <div className="flex flex-wrap gap-1.5">
                        {spec.nativeMetricDefs.map((m) => (
                          <span key={m.key} className="rounded bg-surface-sunken px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {m.label}
                          </span>
                        ))}
                      </div>
                    </CardBody>
                  </Card>
                );
              })}
            </div>
          </section>
        </div>
      )}
      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        role="alertdialog"
        tone="danger"
        size="sm"
        title={confirm ? `Disconnect ${confirm.displayName}?` : ''}
        description="Proba revokes its access on the platform. Campaign actions and reviews for this platform stop until someone connects again. Campaigns already running on the platform are not paused."
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                if (c && client) void run(c.provider, 'disconnect', () => client.disconnectConnection(c.provider), `${c.displayName} is disconnected.`);
              }}
            >
              Disconnect
            </Button>
          </>
        }
      />
    </Page>
  );
}
