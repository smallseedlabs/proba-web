import { useId, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { CreativeAsset } from '../../lib/actions/client';
import { useActionsClient } from '../../state/actions';
import { useUIMode } from '../../state/ui-mode';
import { Button } from '../ui/button';
import { Card, CardBody, CardFooter, CardHeader } from '../ui/card';
import { Callout } from '../ui/feedback';
import { FieldError, FieldHint, Input, Label, NativeSelect, Textarea } from '../ui/field';
import { formatCurrency } from '../../lib/utils/format';
import { customerFacingText, formatMinimumField, formatMinimumSource, formatPlanEvidenceParts, planLaunchOf, safeHttpUrl } from '../views/launch-card-model';
import { RiskBadge } from './cards';
import type { ComponentRendererProps } from './types';
import {
  BODY_MAX,
  CTA_OPTIONS,
  HEADLINE_MAX,
  SUCCESS_METRICS,
  type CreativeDraftProps,
  type DraftPlanProps,
  type DraftTargetingProps,
} from './creative-draft-model';

/**
 * The Reddit post Proba drafted, as an editable approval card. Approving saves the copy shown (with any
 * edits) as the goal's post copy; nothing is posted or spent from this card. Rejecting saves nothing.
 */
export function CreativeDraftCard({ ui, onAction, disabled, fallbackText, resolved, error: externalError }: ComponentRendererProps) {
  const { userRole } = useUIMode();
  const isManaged = userRole === 'instant_managed';
  const props = ui.props as {
    title?: string;
    description?: string;
    risk?: string;
    creativeDraft: CreativeDraftProps;
    targeting?: DraftTargetingProps;
    plan?: DraftPlanProps;
  };
  const draft = props.creativeDraft;
  const plan = props.plan;
  const launch = planLaunchOf(ui.props as Record<string, unknown>);
  const targeting = props.targeting;
  const initialCommunities = (targeting?.communities ?? []).join(', ');
  const [headline, setHeadline] = useState(draft.headline);
  const [body, setBody] = useState(draft.body);
  const [useImage, setUseImage] = useState(Boolean(draft.imageUrl));
  const [imageUrl, setImageUrl] = useState(draft.imageUrl ?? '');
  const [videoUrl, setVideoUrl] = useState(draft.videoUrl ?? '');
  const [ctaType, setCtaType] = useState(draft.ctaType ?? 'LEARN_MORE');
  const [expandedBody, setExpandedBody] = useState(false);
  const actionsClient = useActionsClient();
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioAssets, setStudioAssets] = useState<CreativeAsset[]>([]);
  const [studioLoading, setStudioLoading] = useState(false);
  const [communities, setCommunities] = useState(initialCommunities);
  const [metric, setMetric] = useState(plan?.successMetric ?? '');
  const [target, setTarget] = useState(plan?.successTarget !== undefined ? String(plan.successTarget) : '');
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const copyEdited = headline.trim() !== draft.headline || body.trim() !== draft.body;
  const effectiveImageUrl = useImage ? imageUrl.trim() : '';
  const imageEdited = effectiveImageUrl !== (draft.imageUrl ?? '');
  const ctaEdited = ctaType !== (draft.ctaType ?? 'LEARN_MORE');
  const videoEdited = videoUrl.trim() !== (draft.videoUrl ?? '');
  const mediaEdited = imageEdited || videoEdited || ctaEdited;
  const communitiesEdited = targeting !== undefined && !isMetaCheck(plan) && communities.trim() !== initialCommunities;
  const planEdited = plan !== undefined && (metric !== plan.successMetric || target.trim() !== (plan.successTarget !== undefined ? String(plan.successTarget) : ''));
  const edited = copyEdited || imageEdited || mediaEdited || communitiesEdited || planEdited;

  function isMetaCheck(p?: DraftPlanProps): boolean {
    return p?.platform === 'meta';
  }

  const approve = () => {
    const h = headline.trim();
    const b = body.trim();
    if (!h || h.length > HEADLINE_MAX) return setError(`The headline needs 1 to ${HEADLINE_MAX} characters.`);
    if (!b || b.length > BODY_MAX) return setError(`The post text needs 1 to ${BODY_MAX.toLocaleString()} characters.`);
    if (planEdited && target.trim() && !(Number(target) > 0)) return setError('The success target must be a positive number.');
    setError(null);
    const values: Record<string, unknown> = {};
    if (copyEdited) Object.assign(values, { headline: h, body: b });
    if (imageEdited) {
      if (!effectiveImageUrl) values.useImage = false;
      else values.imageUrl = effectiveImageUrl;
    }
    if (videoEdited && videoUrl.trim()) values.videoUrl = videoUrl.trim();
    if (ctaEdited) values.ctaType = ctaType;
    if (communitiesEdited) values.communities = communities;
    if (planEdited) Object.assign(values, { successMetric: metric, ...(target.trim() ? { successTarget: target.trim() } : {}) });
    onAction?.({ id: 'approve', ...(edited ? { values } : {}) });
  };

  const isReddit = plan?.platform === 'reddit';
  const isMeta = !isReddit;
  const [previewChannel, setPreviewChannel] = useState<'meta_feed' | 'meta_reels' | 'reddit'>(
    isReddit ? 'reddit' : 'meta_feed'
  );
  const platformLabel = isReddit ? 'Reddit Ads' : 'Meta Ads';
  const ctaLabel = CTA_OPTIONS.find((c) => c.value === ctaType)?.label ?? 'Learn More';
  const primarySubreddit =
    communities
      .split(',')
      .map((s) => s.trim().replace(/^r\//, ''))
      .find(Boolean) ?? 'promoted';
  const landingHref = safeHttpUrl(draft.landingPageUrl);
  const landingHost = (() => {
    try {
      return draft.landingPageUrl ? new URL(draft.landingPageUrl).hostname.replace(/^www\./, '') : '';
    } catch {
      return draft.landingPageUrl ?? '';
    }
  })();

  return (
    <Card>
      <CardHeader
        title={props.title || `Creative Studio · ${platformLabel}`}
        description={props.description || fallbackText}
        actions={props.risk ? <RiskBadge risk={props.risk} /> : undefined}
      />
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-caption font-medium text-muted-foreground">Platform translation preview</span>
          <div className="inline-flex rounded-lg border bg-surface-sunken p-0.5 text-caption">
            <button
              type="button"
              onClick={() => setPreviewChannel('meta_feed')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${previewChannel === 'meta_feed' ? 'bg-surface text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Meta Feed
            </button>
            <button
              type="button"
              onClick={() => setPreviewChannel('meta_reels')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${previewChannel === 'meta_reels' ? 'bg-surface text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Meta Reels
            </button>
            {(isReddit || communities.trim().length > 0) && (
              <button
                type="button"
                onClick={() => setPreviewChannel('reddit')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${previewChannel === 'reddit' ? 'bg-surface text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'}`}
              >
                Reddit
              </button>
            )}
          </div>
        </div>
        {previewChannel !== 'reddit' ? (
          <div className="overflow-hidden rounded-xl border bg-surface shadow-xs">
            <div className="flex items-center justify-between border-b bg-surface-sunken/40 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-foreground text-caption font-semibold text-surface">
                  {(landingHost[0] ?? 'M').toUpperCase()}
                </span>
                <div>
                  <p className="text-caption font-semibold text-foreground">{landingHost || 'Your Brand'}</p>
                  <p className="text-[11px] text-muted-foreground">
                    Sponsored · {(draft.placements?.length ? draft.placements : ['Facebook Feed', 'Instagram Feed']).join(' · ')}
                  </p>
                </div>
              </div>
              <span className="rounded-full border bg-surface px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Meta Feed Preview
              </span>
            </div>
            <div className="px-3 py-2.5">
              <p className={`whitespace-pre-line text-body text-foreground ${expandedBody ? '' : 'line-clamp-3'}`}>
                {body || 'Primary text preview'}
              </p>
              {(body.trim().length > 125 || body.split('\n').length > 3) && (
                <button
                  type="button"
                  onClick={() => setExpandedBody((prev) => !prev)}
                  className="mt-0.5 text-caption font-medium text-muted-foreground hover:text-foreground"
                >
                  {expandedBody ? 'Show less' : '… See more'}
                </button>
              )}
            </div>
            {videoUrl.trim() ? (
              <video src={videoUrl.trim()} controls className="max-h-60 w-full bg-black object-contain" />
            ) : effectiveImageUrl ? (
              <img src={effectiveImageUrl} alt="Meta ad creative preview" className="max-h-60 w-full object-cover" />
            ) : (
              <div className="flex min-h-36 flex-col items-center justify-center gap-1.5 bg-surface-sunken px-5 py-4 text-center text-caption text-muted-foreground">
                <span className="font-medium text-foreground">Visual asset needed for Meta Feed</span>
                <span>Add an Image URL or Video URL below before launching on Meta.</span>
                {draft.visualBrief && (
                  <span className="max-w-md text-[11px] text-muted-foreground/90">
                    Suggested direction: {draft.visualBrief}
                  </span>
                )}
              </div>
            )}
            <div className="flex items-center justify-between gap-3 border-t bg-surface-sunken/50 px-3 py-2.5">
              <div className="min-w-0">
                {landingHost && (
                  landingHref ? (
                    <a href={landingHref} target="_blank" rel="noreferrer" className="block truncate text-[11px] uppercase text-primary hover:underline">
                      {landingHost}
                    </a>
                  ) : (
                    <p className="truncate text-[11px] uppercase text-muted-foreground">{landingHost}</p>
                  )
                )}
                <p className="text-body font-semibold text-foreground break-words">{headline || 'Headline preview'}</p>
                {draft.linkDescription && (
                  <p className="text-caption text-muted-foreground break-words">{draft.linkDescription}</p>
                )}
              </div>
              {landingHref ? (
                <a
                  href={landingHref}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`${ctaLabel} (${landingHref})`}
                  className="shrink-0 rounded-md border bg-surface px-3 py-1.5 text-caption font-semibold text-foreground shadow-2xs hover:bg-surface-sunken"
                >
                  {ctaLabel}
                </a>
              ) : (
                <span className="shrink-0 rounded-md border bg-surface px-3 py-1.5 text-caption font-semibold text-foreground shadow-2xs">
                  {ctaLabel}
                </span>
              )}
            </div>
            <div className="flex items-center justify-around border-t px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
              <span>Like</span>
              <span>Comment</span>
              <span>Share</span>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border bg-surface shadow-xs">
            <div className="flex">
              <div className="flex w-10 shrink-0 flex-col items-center gap-1 border-r bg-surface-sunken/40 py-2.5 text-[11px] font-semibold text-muted-foreground">
                <span>▲</span>
                <span className="text-foreground">1</span>
                <span>▼</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2.5 text-[11px] text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-orange-600 text-[10px] font-bold text-white">
                      r/
                    </span>
                    <span className="font-semibold text-foreground">r/{primarySubreddit}</span>
                    <span>·</span>
                    <span className="rounded bg-surface-sunken px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-foreground">
                      Promoted
                    </span>
                  </div>
                  <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Reddit Feed Preview
                  </span>
                </div>
                <p className="px-3 pt-1.5 text-body font-semibold text-foreground">{headline || 'Headline preview'}</p>
                {videoUrl.trim() ? (
                  <video src={videoUrl.trim()} controls className="mt-2 max-h-56 w-full bg-black object-contain" />
                ) : effectiveImageUrl ? (
                  <img src={effectiveImageUrl} alt="Reddit ad creative preview" className="mt-2 max-h-56 w-full object-cover" />
                ) : null}
                <p className="whitespace-pre-line px-3 py-2 text-body text-muted-foreground">{body || 'Post text preview'}</p>
                <div className="flex items-center justify-between gap-2 border-t bg-surface-sunken/40 px-3 py-2">
                  {landingHref ? (
                    <a href={landingHref} target="_blank" rel="noreferrer" className="truncate text-caption text-primary hover:underline">
                      {landingHost || landingHref}
                    </a>
                  ) : (
                    <span className="truncate text-caption text-muted-foreground">{landingHost || 'reddit.com'}</span>
                  )}
                  {landingHref ? (
                    <a
                      href={landingHref}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${ctaLabel} (${landingHref})`}
                      className="shrink-0 rounded-full border bg-surface px-3 py-1 text-caption font-semibold text-foreground hover:bg-surface-sunken"
                    >
                      {ctaLabel}
                    </a>
                  ) : (
                    <span className="shrink-0 rounded-full border bg-surface px-3 py-1 text-caption font-semibold text-foreground">
                      {ctaLabel}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
        <div>
          <Label htmlFor={`${id}-headline`} required>
            {isMeta ? `Headline (${headline.trim().length}/40 recommended)` : 'Headline'}
          </Label>
          <Input id={`${id}-headline`} value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={HEADLINE_MAX} disabled={disabled} />
        </div>
        <div>
          <Label htmlFor={`${id}-body`} required>
            {isMeta ? `Primary text (${body.trim().length}/125 before "See more" fold)` : 'Post text'}
          </Label>
          <Textarea id={`${id}-body`} value={body} onChange={(e) => setBody(e.target.value)} rows={5} disabled={disabled} />
        </div>
        {draft.landingPageUrl && (
          <FieldHint id={`${id}-url`}>
            Clicks go to your page: <span className="break-all font-medium text-foreground">{draft.landingPageUrl}</span>
          </FieldHint>
        )}
        {draft.imageUrl && (
          <div className="space-y-2 rounded-lg border bg-surface-sunken/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-caption font-medium text-foreground">
                {useImage ? 'Landing-page image (included with post)' : 'Landing-page image removed (will post as text only)'}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setUseImage((prev) => !prev)}
                disabled={disabled}
              >
                {useImage ? 'Remove image' : 'Use image'}
              </Button>
            </div>
            {useImage && (
              <img
                src={draft.imageUrl}
                alt="Landing page preview"
                className="max-h-48 w-auto rounded border object-contain"
              />
            )}
            <FieldHint id={`${id}-image-url`}>
              Source: <span className="break-all">{draft.imageUrl}</span>
            </FieldHint>
          </div>
        )}
        <div className="grid gap-3 rounded-lg border bg-surface-sunken/60 p-3 sm:grid-cols-2">
          <div>
            <Label htmlFor={`${id}-cta`}>Call-to-action button</Label>
            <NativeSelect id={`${id}-cta`} value={ctaType} onChange={(e) => setCtaType(e.target.value)} disabled={disabled}>
              {CTA_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <Label htmlFor={`${id}-image-input`}>Image URL{isMeta ? ' (required unless video set)' : ' (optional)'}</Label>
            <Input
              id={`${id}-image-input`}
              value={imageUrl}
              onChange={(e) => {
                setImageUrl(e.target.value);
                if (e.target.value.trim()) setUseImage(true);
              }}
              placeholder="https://…/hero.jpg"
              disabled={disabled}
            />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor={`${id}-video`}>Video URL (optional MP4/MOV)</Label>
            <Input
              id={`${id}-video`}
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://…/promo.mp4"
              disabled={disabled}
            />
          </div>
          {actionsClient && (
            <div className="space-y-2 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption text-muted-foreground">Or pick an approved image/video from Creative Studio</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={disabled || studioLoading}
                  onClick={async () => {
                    if (studioOpen) {
                      setStudioOpen(false);
                      return;
                    }
                    setStudioOpen(true);
                    setStudioLoading(true);
                    try {
                      const rows = await actionsClient.listAssets({ limit: 12 });
                      setStudioAssets(rows.filter((r) => r.curationStatus !== 'do_not_use'));
                    } finally {
                      setStudioLoading(false);
                    }
                  }}
                >
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                  {studioOpen ? 'Hide Studio' : 'Pick from Studio'}
                </Button>
              </div>
              {studioOpen && (
                <div className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto rounded-lg border bg-surface p-2 sm:grid-cols-3">
                  {studioLoading ? (
                    <p className="col-span-full py-4 text-center text-caption text-muted-foreground">Loading Studio assets…</p>
                  ) : studioAssets.length === 0 ? (
                    <p className="col-span-full py-4 text-center text-caption text-muted-foreground">
                      No Studio assets yet. Add or generate visuals in the Studio tab.
                    </p>
                  ) : (
                    studioAssets.map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => {
                          if (asset.kind === 'video') {
                            setVideoUrl(asset.url);
                          } else {
                            setImageUrl(asset.url);
                            setUseImage(true);
                          }
                          setStudioOpen(false);
                        }}
                        className="group overflow-hidden rounded-md border text-left transition hover:border-primary"
                      >
                        <div className="aspect-video w-full bg-surface-sunken">
                          {asset.kind === 'video' ? (
                            <video src={asset.url} className="h-full w-full object-cover" muted />
                          ) : (
                            <img src={asset.url} alt={asset.title || 'Studio asset'} className="h-full w-full object-cover" />
                          )}
                        </div>
                        <p className="truncate px-2 py-1 text-[11px] font-medium text-foreground">
                          {asset.title || asset.provider}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
          {draft.visualBrief && (
            <p className="text-caption text-muted-foreground sm:col-span-2">
              <span className="font-medium text-foreground">Visual direction: </span>
              {draft.visualBrief}
            </p>
          )}
        </div>
        {plan && (
          <div className="grid gap-3 rounded-lg border bg-surface-sunken/60 p-3 sm:grid-cols-2">
            <div>
              <Label htmlFor={`${id}-metric`}>Success metric</Label>
              <NativeSelect id={`${id}-metric`} value={metric} onChange={(e) => setMetric(e.target.value)} disabled={disabled}>
                {SUCCESS_METRICS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <Label htmlFor={`${id}-target`}>Target{plan.durationDays ? ` over ${plan.durationDays} days` : ''}</Label>
              <Input id={`${id}-target`} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} disabled={disabled} />
            </div>
            <p className="text-caption text-muted-foreground sm:col-span-2">
              Platform: {platformLabel}
              {plan.durationDays ? ` · Runs ${plan.durationDays} days` : ''}
            </p>
            {launch && (
              <div className="sm:col-span-2 space-y-0.5">
                <p className="text-caption font-medium text-foreground">
                  {formatCurrency(launch.lifetimeBudget, launch.currency)} total · up to{' '}
                  {formatCurrency(launch.dailyBudget, launch.currency)}/day · ends{' '}
                  {new Date(launch.endDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                </p>
                {typeof launch.goalTotalBudget === 'number' && launch.goalTotalBudget > launch.lifetimeBudget && (
                  <p className="text-caption text-muted-foreground">
                    {formatCurrency(launch.lifetimeBudget, launch.currency)} planned of {formatCurrency(launch.goalTotalBudget, launch.currency)} goal budget
                  </p>
                )}
              </div>
            )}
            {(launch?.cells && launch.cells.length > 0 ? launch.cells : plan.cells) && (
              <div className="sm:col-span-2 space-y-1">
                <p className="text-caption font-medium text-muted-foreground">Rollout cells</p>
                <div className="flex flex-wrap gap-1.5">
                  {(launch?.cells ?? plan.cells ?? []).map((cell, idx) => (
                    <span key={`${cell.platform ?? 'cell'}-${idx}`} className="rounded border bg-background px-2 py-0.5 text-caption">
                      <span className="capitalize font-medium">{cell.platform ?? 'platform'}</span>
                      {typeof cell.dailyBudget === 'number'
                        ? ` · ${formatCurrency(cell.dailyBudget, launch?.currency ?? 'USD')}/day`
                        : ''}
                      {cell.stage === 2 ? ' (Stage 2)' : ' (Stage 1)'}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {targeting && (
          <div className="space-y-2">
            {!isMeta && (
              <div>
                <Label htmlFor={`${id}-communities`}>Subreddits</Label>
                <Input id={`${id}-communities`} value={communities} onChange={(e) => setCommunities(e.target.value)} disabled={disabled} aria-describedby={`${id}-communities-hint`} />
                <FieldHint id={`${id}-communities-hint`}>Comma-separated names. Leave empty to let Reddit find the audience.</FieldHint>
              </div>
            )}
            {(['geolocations', 'interests', 'keywords', 'languages'] as const).map((key) =>
              targeting[key]?.length ? (
                <p key={key} className="text-body">
                  <span className="font-medium capitalize">{key}: </span>
                  {targeting[key]!.join(', ')}
                </p>
              ) : null
            )}
          </div>
        )}
        {plan?.reasons && Object.keys(plan.reasons).length > 0 && (
          <div>
            <p className="text-caption font-medium uppercase tracking-wide text-muted-foreground">Why Proba chose these</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-body break-words">
              {Object.entries(plan.reasons).map(([field, reason]) => (
                <li key={field}>{customerFacingText(reason, { managed: isManaged })}</li>
              ))}
            </ul>
          </div>
        )}
        {(plan?.confidence || (plan?.evidence && plan.evidence.length > 0)) && (
          <div>
            <p className="text-caption font-medium uppercase tracking-wide text-muted-foreground">
              Evidence behind this plan
              {plan.confidence && plan.confidence !== 'low'
                ? ` · ${plan.confidence === 'high' ? 'Strong evidence' : 'Moderate evidence'}`
                : ''}
            </p>
            {plan.evidence && plan.evidence.length > 0 ? (
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-body break-words">
                {plan.evidence.map((e, idx) => {
                  const { sourceLabel, refText, noteText } = formatPlanEvidenceParts(e, { managed: isManaged });
                  return (
                    <li key={`${e.ref ?? 'ev'}-${idx}`}>
                      <span className="font-medium capitalize">{(e.decision ?? 'decision').replace(/_/g, ' ')}:</span>{' '}
                      {sourceLabel}
                      {refText ? ` ${refText}` : ''}
                      {noteText ? ` (${noteText})` : ''}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-1 text-caption text-muted-foreground">
                No past examples or research matched this goal yet, so this is a first test.
              </p>
            )}
          </div>
        )}
        {plan?.minimums && plan.minimums.length > 0 && (
          <div>
            <p className="text-caption font-medium uppercase tracking-wide text-muted-foreground">Platform minimums</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-body break-words">
              {plan.minimums.map((m, idx) => {
                const sourceLabel = formatMinimumSource(m.source, m.platform);
                const fieldLabel = formatMinimumField(m.field);
                const metaParts = [sourceLabel, fieldLabel].filter(Boolean);
                const cleanNote = m.note ? customerFacingText(m.note, { managed: isManaged }) : '';
                return (
                  <li key={`${m.platform ?? 'min'}-${idx}`}>
                    <span className="font-medium capitalize">{m.platform ?? 'platform'}:</span>{' '}
                    {typeof m.minDailyBudget === 'number' ? `${formatCurrency(m.minDailyBudget, launch?.currency ?? 'USD')}/day` : 'unavailable'}
                    {metaParts.length > 0 ? ` (${metaParts.join(' · ')})` : ''}
                    {cleanNote ? ` — ${cleanNote}` : ''}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {draft.rationale && (
          <p className="text-body text-muted-foreground break-words">
            <span className="font-medium text-foreground">Why this angle: </span>
            {customerFacingText(draft.rationale, { managed: isManaged })}
          </p>
        )}
        {draft.claims && draft.claims.length > 0 && (
          <div>
            <p className="text-caption font-medium uppercase tracking-wide text-muted-foreground">Claims and their research source</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-body break-words">
              {draft.claims.map((c) => {
                const cleanFindingId = customerFacingText(c.findingId, { managed: isManaged });
                return (
                  <li key={`${c.findingId}-${c.text}`}>
                    {customerFacingText(c.text, { managed: isManaged })}{' '}
                    {cleanFindingId ? <span className="text-muted-foreground">({cleanFindingId})</span> : null}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <FieldError id={`${id}-error`}>{error}</FieldError>
        {!resolved && externalError && (
          <Callout tone="danger" role="alert">
            <span className="font-semibold">Launch failed:</span> {customerFacingText(externalError, { managed: isManaged })}
          </Callout>
        )}
      </CardBody>
      {!resolved && (
      <CardFooter>
        <div className="flex flex-wrap gap-2">
          <Button onClick={approve} disabled={disabled}>
            {edited ? 'Save my edits and approve' : plan || targeting ? 'Approve plan' : 'Approve copy'}
          </Button>
          <Button variant="outline" onClick={() => onAction?.({ id: 'reject' })} disabled={disabled}>
            Reject
          </Button>
        </div>
      </CardFooter>
      )}
    </Card>
  );
}
