import { z } from 'zod';

/**
 * Hub analytics and action bot API (/v1/analytics/*, /v1/goals/:id/creative).
 * Reports and proposals come from the Hub; nothing here changes a campaign except
 * an explicit owner decision on one proposal.
 */

export const PLATFORMS = ['reddit', 'microsoft', 'google', 'meta'] as const;
export type Platform = (typeof PLATFORMS)[number];

const metricValue = z.union([z.number(), z.literal('unknown')]).catch('unknown');

const metricRowSchema = z
  .object({
    impressions: metricValue,
    clicks: metricValue,
    spend: metricValue,
    conversions: metricValue,
    currency: z.string().optional(),
  })
  .passthrough();

const rulesSchema = z
  .object({
    pauseWhen: z.object({ minSpend: z.number(), maxConversions: z.number() }).optional(),
    capWhen: z.object({ minSpend: z.number(), maxCostPerConversion: z.number(), proposedDailyBudget: z.number() }).optional(),
  })
  .passthrough();

const creativeAssetSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  userId: z.string(),
  goalId: z.string().optional(),
  kind: z.enum(['image', 'video']),
  url: z.string(),
  sourceUrl: z.string().optional(),
  mimeType: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  durationSeconds: z.number().optional(),
  aspectRatio: z.string().optional(),
  provider: z.string(),
  model: z.string().optional(),
  prompt: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  tags: z.array(z.string()).default([]),
  visualStyle: z.string().optional(),
  brandElements: z.array(z.string()).default([]),
  useCases: z.array(z.string()).default([]),
  curationStatus: z.enum(['approved', 'candidate', 'do_not_use']).default('candidate'),
  parentAssetId: z.string().optional(),
  timesUsed: z.number().default(0),
  lastUsedAt: z.string().optional(),
  createdAt: z.string(),
});
export type CreativeAsset = z.infer<typeof creativeAssetSchema>;

const campaignSchema = z.object({
  probaCampaignId: z.string(),
  goalId: z.string(),
  threadId: z.string(),
  platform: z.string(),
  accountId: z.string().nullable(),
  providerCampaignId: z.string().nullable(),
  currentDailyBudget: z.number().nullable(),
  currency: z.string().nullable(),
  reviewEnabled: z.boolean(),
  rules: rulesSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

const summarySchema = z
  .object({
    outcome: z.string().nullable().optional(),
    asOf: z.string().nullable().optional(),
    unknownMetrics: z.union([z.boolean(), z.array(z.string())]).nullable().optional(),
    metrics: z.array(metricRowSchema).nullable().optional(),
    reviewWindowUntil: z.string().nullable().optional(),
  })
  .passthrough();

const reviewSchema = z.object({
  id: z.string(),
  probaCampaignId: z.string(),
  windowKey: z.string(),
  intent: z.string(),
  trigger: z.string(),
  status: z.string(),
  outcome: z.string().nullable(),
  decisionId: z.string().nullable(),
  summary: summarySchema.nullable(),
  errorCode: z.string().nullable(),
  coalesced: z.boolean().optional(),
  createdAt: z.string(),
});

const proposalSchema = z.object({
  id: z.string(),
  reviewId: z.string(),
  probaCampaignId: z.string(),
  platform: z.string(),
  accountId: z.string().nullable(),
  decisionId: z.string(),
  verb: z.string(),
  args: z.record(z.string(), z.unknown()),
  argsHash: z.string(),
  reason: z.string().nullable(),
  metrics: z.unknown(),
  reviewWindowUntil: z.string(),
  status: z.string(),
  decidedAt: z.string().nullable(),
  outcome: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.string(),
});

const creativeSchema = z.union([
  z.object({ type: z.literal('TEXT'), headline: z.string(), body: z.string() }),
  z.object({
    type: z.literal('IMAGE'),
    headline: z.string(),
    body: z.string().optional(),
    mediaUrl: z.string(),
    callToAction: z.string().optional(),
  }),
]);

const creativeResponseSchema = z.object({
  creative: creativeSchema.nullable(),
  targeting: z.record(z.string(), z.unknown()).nullable(),
  approvedAt: z.string().nullable(),
}).passthrough();

const nullableNumber = z.number().nullable();
const campaignDeliverySchema = z.object({
  state: z.enum(['delivering', 'in_moderation', 'paused', 'rejected', 'not_delivering', 'unknown']),
  label: z.string(),
  summary: z.string(),
  causes: z.array(z.string()),
  campaignConfiguredStatus: z.string().nullable(),
  campaignEffectiveStatus: z.string().nullable(),
  adGroupEffectiveStatus: z.string().nullable(),
  adEffectiveStatus: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  postUrl: z.string().nullable(),
  previewUrl: z.string().nullable(),
  commentsAllowed: z.boolean().nullable().optional(),
  nativeMetrics: z.record(z.string(), z.number()).nullable().optional(),
  checkedAt: z.string(),
});

const goalStatusSchema = z.object({
  goal: z.object({ id: z.string(), title: z.string(), status: z.string() }),
  plan: z.record(z.string(), z.unknown()).nullable(),
  now: z.object({
    state: z.enum(['no_campaign', 'awaiting_approval', 'running']),
    campaigns: z.array(
      z.object({
        probaCampaignId: z.string(),
        campaignName: z.string().nullable().optional(),
        platform: z.string(),
        accountId: z.string().nullable().optional(),
        providerCampaignId: z.string().nullable().optional(),
        currentDailyBudget: nullableNumber,
        currency: z.string().nullable(),
        reviewEnabled: z.boolean(),
        lastReviewedAt: z.string().nullable(),
        delivery: campaignDeliverySchema.nullable().optional(),
      }).passthrough()
    ),
    pendingProposals: z.number(),
  }),
  next: z.object({ checkAt: z.string(), reason: z.string().nullable(), probaCampaignId: z.string() }).nullable(),
  spend: z.object({ spent: nullableNumber, dailyCap: nullableNumber, totalCap: nullableNumber, currency: z.string().nullable(), paceRatio: nullableNumber.optional() }).passthrough(),
  progress: z.object({ metric: z.string().nullable(), target: nullableNumber, actual: nullableNumber, checkpointsDone: z.array(z.string()) }),
  decisions: z.array(
    z.object({
      at: z.string(),
      probaCampaignId: z.string(),
      trigger: z.string(),
      kind: z.string(),
      decision: z.string().nullable(),
      summary: z.string().nullable(),
      whyNowOrNotYet: z.string().nullable(),
      nextCheckAt: z.string().nullable(),
      nextCheckReason: z.string().nullable(),
      checkpoint: z.record(z.string(), z.unknown()).nullable(),
      proposal: z.object({ id: z.string(), verb: z.string(), status: z.string() }).nullable(),
    })
  ),
}).passthrough();

const providerAccountSchema = z.object({
  id: z.string(),
  name: z.string(),
  currency: z.string().optional(),
  businessId: z.string().optional(),
  businessName: z.string().optional(),
  account_status: z.union([z.number(), z.string()]).nullable().optional(),
  billingReady: z.boolean().optional(),
});

const connectionSchema = z.object({
  provider: z.string(),
  displayName: z.string(),
  available: z.boolean(),
  status: z.enum(['not_connected', 'pending_account', 'connected', 'needs_reconnect']),
  connectionId: z.string().optional(),
  connectedByMe: z.boolean().optional(),
  accountId: z.string().nullable().optional(),
  accountName: z.string().nullable().optional(),
  account_status: z.union([z.number(), z.string()]).nullable().optional(),
  billingReady: z.boolean().optional(),
  pixelId: z.string().nullable().optional(),
  pixelName: z.string().nullable().optional(),
  accounts: z.array(providerAccountSchema).optional(),
  scopes: z.array(z.string()).optional(),
  connectedAt: z.string().optional(),
  lastErrorCode: z.string().nullable().optional(),
});

const metaPixelSchema = z
  .object({
    id: z.string(),
    name: z.string(),
  })
  .passthrough();

const billingSummarySchema = z
  .object({
    plan: z.string().nullable().optional(),
    workspacePlan: z.string().nullable().optional(),
    planName: z.string().nullable().optional(),
    tier: z.string().nullable().optional(),
    currency: z.string().nullable().optional(),
    monthlySpendCap: nullableNumber.optional(),
    monthlyCap: nullableNumber.optional(),
    monthly_spend_cap: nullableNumber.optional(),
    dailySpendCap: nullableNumber.optional(),
    dailyCap: nullableNumber.optional(),
    daily_spend_cap: nullableNumber.optional(),
    monthToDateSpend: nullableNumber.optional(),
    mtdSpend: nullableNumber.optional(),
    month_to_date_spend: nullableNumber.optional(),
  })
  .passthrough();

const connectionsResponseSchema = z.object({
  enabled: z.boolean(),
  workspaceId: z.string().optional(),
  connections: z.array(connectionSchema),
});

export type ProviderAccount = z.infer<typeof providerAccountSchema>;
export type PlatformConnection = z.infer<typeof connectionSchema>;
export type ConnectionsState = z.infer<typeof connectionsResponseSchema>;
export type MetaPixel = z.infer<typeof metaPixelSchema>;
export type BillingSummary = z.infer<typeof billingSummarySchema>;
export interface OAuthCallbackParams {
  state: string;
  code?: string;
  error?: string;
}

export type MetricRow = z.infer<typeof metricRowSchema>;
export type ReviewRules = z.infer<typeof rulesSchema>;
export type ReviewCampaign = z.infer<typeof campaignSchema>;
export type Review = z.infer<typeof reviewSchema>;
export type Proposal = z.infer<typeof proposalSchema>;
export type ApprovedCreative = z.infer<typeof creativeSchema>;
export type CreativeRecord = z.infer<typeof creativeResponseSchema>;

export const creativeVariantSchema = z.object({
  id: z.string(),
  goalId: z.string(),
  platform: z.string(),
  version: z.number(),
  parentVariantId: z.string().nullable().optional(),
  probaCampaignId: z.string().nullable().optional(),
  providerAdId: z.string().nullable().optional(),
  status: z.string(),
  mode: z.string(),
  changeReason: z.string().nullable().optional(),
  creative: z.record(z.string(), z.unknown()),
  targeting: z.record(z.string(), z.unknown()).nullable().optional(),
  metrics: z
    .object({
      spend: z.number().optional(),
      impressions: z.number().optional(),
      clicks: z.number().optional(),
      conversions: z.number().optional(),
    })
    .optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CreativeVariantRecord = z.infer<typeof creativeVariantSchema>;
export type GoalStatus = z.infer<typeof goalStatusSchema>;
export type ReviewIntent = 'report' | 'propose_pause' | 'propose_cap' | 'brain';

export interface RegisterCampaignInput {
  goalId: string;
  probaCampaignId: string;
  platform: Platform;
  accountId?: string;
  providerCampaignId?: string;
  currentDailyBudget?: number;
  currency?: string;
  rules?: ReviewRules;
}

export type ActionsErrorKind = 'unauthenticated' | 'unavailable' | 'not_found' | 'conflict' | 'invalid' | 'bad_response';

export class ActionsError extends Error {
  constructor(
    public readonly kind: ActionsErrorKind,
    message: string,
    public readonly code?: string
  ) {
    super(message);
    this.name = 'ActionsError';
  }
}

export interface ActionsClient {
  listCampaigns(signal?: AbortSignal): Promise<ReviewCampaign[]>;
  registerCampaign(input: RegisterCampaignInput): Promise<ReviewCampaign>;
  updateCampaign(
    probaCampaignId: string,
    patch: { reviewEnabled?: boolean; currentDailyBudget?: number | null; rules?: ReviewRules }
  ): Promise<ReviewCampaign>;
  requestReview(probaCampaignId: string, input: { intent: ReviewIntent; dailyBudget?: number }): Promise<Review>;
  listReviews(signal?: AbortSignal): Promise<Review[]>;
  listProposals(signal?: AbortSignal): Promise<Proposal[]>;
  decide(proposalId: string, decision: 'approve' | 'reject'): Promise<Proposal>;
  getCreative(goalId: string, signal?: AbortSignal): Promise<CreativeRecord>;
  listGoalCreatives?(goalId: string, signal?: AbortSignal): Promise<CreativeVariantRecord[]>;
  enhanceGoalCreative?(
    goalId: string,
    variantId: string,
    input: {
      mode: 'ab_test' | 'replace';
      headline?: string;
      body?: string;
      imageUrl?: string;
      videoUrl?: string;
      ctaType?: string;
      changeReason?: string;
    }
  ): Promise<CreativeVariantRecord>;
  promoteGoalCreative?(goalId: string, variantId: string): Promise<CreativeVariantRecord>;
  /** Goal page: Now / Next / Spend vs cap / Progress / Recent decisions (audited numbers; unknown is null). */
  getGoalStatus(goalId: string, signal?: AbortSignal): Promise<GoalStatus>;
  pauseGoal?(goalId: string): Promise<{ paused: number; failed: number }>;
  resumeGoal?(goalId: string): Promise<{ resumed: number; failed: number }>;
  cancelGoal?(goalId: string): Promise<{ goalId: string; status: string; paused: number; failed: number; proposalsCancelled: number }>;
  pauseCampaign?(campaignId: string): Promise<{ paused: number; failed: number }>;
  resumeCampaign?(campaignId: string): Promise<{ resumed: number; failed: number }>;
  cancelCampaign?(campaignId: string): Promise<{ probaCampaignId: string; paused: number; failed: number; proposalsCancelled: number }>;
  saveCreative(goalId: string, creative: ApprovedCreative, targeting?: Record<string, unknown>): Promise<CreativeRecord>;
  /** Marketing: ad platform connections for this workspace (Hub keeps all provider secrets). */
  listConnections(signal?: AbortSignal): Promise<ConnectionsState>;
  startConnection(provider: string): Promise<{ authorizeUrl: string; expiresAt: string }>;
  completeConnection(provider: string, params: OAuthCallbackParams): Promise<PlatformConnection>;
  selectConnectionAccount(provider: string, accountId: string): Promise<PlatformConnection>;
  disconnectConnection(provider: string): Promise<PlatformConnection>;
  getMetaPixels?(signal?: AbortSignal): Promise<MetaPixel[]>;
  selectMetaPixel?(pixelId: string | null): Promise<PlatformConnection | void>;
  getBillingSummary?(signal?: AbortSignal): Promise<BillingSummary>;
  listAssets(
    params?: { kind?: 'image' | 'video'; curationStatus?: 'approved' | 'candidate' | 'do_not_use'; q?: string; goalId?: string; limit?: number },
    signal?: AbortSignal
  ): Promise<CreativeAsset[]>;
  createAsset(input: {
    kind: 'image' | 'video';
    url: string;
    title?: string;
    description?: string;
    tags?: string[];
    visualStyle?: string;
    useCases?: string[];
    aspectRatio?: string;
    curationStatus?: 'approved' | 'candidate' | 'do_not_use';
    goalId?: string;
  }): Promise<CreativeAsset>;
  updateAsset(
    id: string,
    patch: { title?: string; description?: string; tags?: string[]; curationStatus?: 'approved' | 'candidate' | 'do_not_use' }
  ): Promise<CreativeAsset>;
  deleteAsset(id: string): Promise<void>;
  planGoalAsync?(goalId: string, reason?: string): Promise<{ queued: boolean; streamId: string; goalId: string; threadId: string }>;
}

/** Plain-language messages for Hub error codes the owner can act on. */
const CODE_MESSAGES: Record<string, string> = {
  analytics_unavailable: 'Reviews are not set up on this Hub yet.',
  execution_paused: 'Activity is paused. Resume operations before approving an action.',
  proposal_expired: 'This proposal’s review window has passed. Request a new review.',
  proposal_not_pending: 'This proposal has already been decided or replaced.',
  cap_not_decrease: 'A budget cap must be lower than the current daily budget.',
  budget_unknown: 'Set the current daily budget before proposing a cap.',
  campaign_exists: 'That campaign is already registered for review.',
  goal_not_found: 'That goal was not found.',
  campaign_not_found: 'That campaign was not found.',
  review_disabled: 'Scheduled reviews are turned off for this campaign.',
  connections_unavailable: 'Ad platform connections are not set up on this Hub yet.',
  provider_unavailable: 'That ad platform cannot be reached right now. Try again shortly.',
  connected_by_other: 'Another member connected this platform. They need to disconnect it first.',
  invalid_state: 'This sign-in link expired or was already used. Start Connect again.',
  access_denied: 'Access was not granted on the platform, so nothing was connected.',
  invalid_grant: 'The platform did not accept the sign-in. Start Connect again.',
  insufficient_scope: 'The platform did not grant the ad permissions Proba needs.',
  needs_reconnect: 'This connection needs to be reconnected.',
  not_connected: 'This platform is not connected.',
  unknown_account: 'That ad account is not available on this connection.',
};

export interface HubActionsClientOptions {
  apiBaseUrl: string;
  token: string;
  onUnauthorized?: () => void;
  fetchImpl?: typeof fetch;
}

export class HubActionsClient implements ActionsClient {
  constructor(private readonly options: HubActionsClientOptions) {}

  async listCampaigns(signal?: AbortSignal) {
    const body = await this.request('GET', '/v1/analytics/campaigns', undefined, signal);
    return this.parse(z.object({ campaigns: z.array(campaignSchema) }), body).campaigns;
  }

  async registerCampaign(input: RegisterCampaignInput) {
    const body = await this.request('POST', '/v1/analytics/campaigns', input);
    return this.parse(z.object({ campaign: campaignSchema }), body).campaign;
  }

  async updateCampaign(
    probaCampaignId: string,
    patch: { reviewEnabled?: boolean; currentDailyBudget?: number | null; rules?: ReviewRules }
  ) {
    const body = await this.request('PATCH', `/v1/analytics/campaigns/${encodeURIComponent(probaCampaignId)}`, patch);
    return this.parse(z.object({ campaign: campaignSchema }), body).campaign;
  }

  async requestReview(probaCampaignId: string, input: { intent: ReviewIntent; dailyBudget?: number }) {
    const body = await this.request('POST', `/v1/analytics/campaigns/${encodeURIComponent(probaCampaignId)}/review`, input);
    return this.parse(z.object({ review: reviewSchema }), body).review;
  }

  async listReviews(signal?: AbortSignal) {
    const body = await this.request('GET', '/v1/analytics/reviews', undefined, signal);
    return this.parse(z.object({ reviews: z.array(reviewSchema) }), body).reviews;
  }

  async listProposals(signal?: AbortSignal) {
    const body = await this.request('GET', '/v1/analytics/proposals', undefined, signal);
    return this.parse(z.object({ proposals: z.array(proposalSchema) }), body).proposals;
  }

  async decide(proposalId: string, decision: 'approve' | 'reject') {
    const body = await this.request('POST', `/v1/analytics/proposals/${encodeURIComponent(proposalId)}/decision`, { decision });
    return this.parse(z.object({ proposal: proposalSchema }), body).proposal;
  }

  async getCreative(goalId: string, signal?: AbortSignal) {
    const body = await this.request('GET', `/v1/goals/${encodeURIComponent(goalId)}/creative`, undefined, signal);
    return this.parse(creativeResponseSchema, body);
  }

  async listGoalCreatives(goalId: string, signal?: AbortSignal): Promise<CreativeVariantRecord[]> {
    const body = await this.request('GET', `/v1/goals/${encodeURIComponent(goalId)}/creatives`, undefined, signal);
    return this.parse(z.object({ variants: z.array(creativeVariantSchema) }), body).variants;
  }

  async enhanceGoalCreative(
    goalId: string,
    variantId: string,
    input: {
      mode: 'ab_test' | 'replace';
      headline?: string;
      body?: string;
      imageUrl?: string;
      videoUrl?: string;
      ctaType?: string;
      changeReason?: string;
    }
  ): Promise<CreativeVariantRecord> {
    const body = await this.request(
      'POST',
      `/v1/goals/${encodeURIComponent(goalId)}/creatives/${encodeURIComponent(variantId)}/enhance`,
      input
    );
    return this.parse(z.object({ variant: creativeVariantSchema }), body).variant;
  }

  async promoteGoalCreative(goalId: string, variantId: string): Promise<CreativeVariantRecord> {
    const body = await this.request(
      'POST',
      `/v1/goals/${encodeURIComponent(goalId)}/creatives/${encodeURIComponent(variantId)}/promote`,
      {}
    );
    return this.parse(z.object({ variant: creativeVariantSchema }), body).variant;
  }

  async getGoalStatus(goalId: string, signal?: AbortSignal) {
    const body = await this.request('GET', `/v1/goals/${encodeURIComponent(goalId)}/status`, undefined, signal);
    return this.parse(goalStatusSchema, body);
  }

  async pauseGoal(goalId: string) {
    const body = await this.request('POST', `/v1/goals/${encodeURIComponent(goalId)}/pause`, {});
    return this.parse(z.object({ paused: z.number(), failed: z.number() }), body);
  }

  async resumeGoal(goalId: string) {
    const body = await this.request('POST', `/v1/goals/${encodeURIComponent(goalId)}/resume`, {});
    return this.parse(z.object({ resumed: z.number(), failed: z.number() }), body);
  }

  async cancelGoal(goalId: string) {
    const body = await this.request('POST', `/v1/goals/${encodeURIComponent(goalId)}/cancel`, {});
    return this.parse(
      z.object({
        goalId: z.string(),
        status: z.string(),
        paused: z.number(),
        failed: z.number(),
        proposalsCancelled: z.number(),
      }),
      body
    );
  }

  async pauseCampaign(campaignId: string) {
    const body = await this.request('POST', `/v1/campaigns/${encodeURIComponent(campaignId)}/pause`, {});
    return this.parse(z.object({ paused: z.number(), failed: z.number() }), body);
  }

  async resumeCampaign(campaignId: string) {
    const body = await this.request('POST', `/v1/campaigns/${encodeURIComponent(campaignId)}/resume`, {});
    return this.parse(z.object({ resumed: z.number(), failed: z.number() }), body);
  }

  async cancelCampaign(campaignId: string) {
    const body = await this.request('POST', `/v1/campaigns/${encodeURIComponent(campaignId)}/cancel`, {});
    return this.parse(
      z.object({
        probaCampaignId: z.string(),
        paused: z.number(),
        failed: z.number(),
        proposalsCancelled: z.number(),
      }),
      body
    );
  }

  async saveCreative(goalId: string, creative: ApprovedCreative, targeting?: Record<string, unknown>) {
    const body = await this.request('PUT', `/v1/goals/${encodeURIComponent(goalId)}/creative`, {
      creative,
      ...(targeting ? { targeting } : {}),
    });
    return this.parse(creativeResponseSchema, body);
  }

  async listConnections(signal?: AbortSignal) {
    return this.parse(connectionsResponseSchema, await this.request('GET', '/v1/connections', undefined, signal));
  }

  async startConnection(provider: string) {
    const body = await this.request('POST', `/v1/connections/${encodeURIComponent(provider)}/start`, {});
    return this.parse(z.object({ authorizeUrl: z.string().url(), expiresAt: z.string() }), body);
  }

  async completeConnection(provider: string, params: OAuthCallbackParams) {
    const body = await this.request('POST', `/v1/connections/${encodeURIComponent(provider)}/callback`, params);
    return this.parse(z.object({ connection: connectionSchema }), body).connection;
  }

  async selectConnectionAccount(provider: string, accountId: string) {
    const body = await this.request('PUT', `/v1/connections/${encodeURIComponent(provider)}/account`, { accountId });
    return this.parse(z.object({ connection: connectionSchema }), body).connection;
  }

  async disconnectConnection(provider: string) {
    const body = await this.request('DELETE', `/v1/connections/${encodeURIComponent(provider)}`);
    return this.parse(z.object({ connection: connectionSchema }), body).connection;
  }

  async getMetaPixels(signal?: AbortSignal): Promise<MetaPixel[]> {
    const body = await this.request('GET', '/v1/connections/meta/pixels', undefined, signal);
    if (Array.isArray(body)) {
      return this.parse(z.array(metaPixelSchema), body);
    }
    return this.parse(z.object({ pixels: z.array(metaPixelSchema) }), body).pixels;
  }

  async selectMetaPixel(pixelId: string | null): Promise<void> {
    await this.request('PUT', '/v1/connections/meta/pixel', { pixelId });
  }

  async getBillingSummary(signal?: AbortSignal): Promise<BillingSummary> {
    const body = await this.request('GET', '/v1/billing/summary', undefined, signal);
    const raw =
      body && typeof body === 'object' && 'summary' in body && (body as { summary?: unknown }).summary && typeof (body as { summary: unknown }).summary === 'object'
        ? (body as { summary: unknown }).summary
        : body;
    return this.parse(billingSummarySchema, raw);
  }

  async listAssets(
    params: { kind?: 'image' | 'video'; curationStatus?: 'approved' | 'candidate' | 'do_not_use'; q?: string; goalId?: string; limit?: number } = {},
    signal?: AbortSignal
  ): Promise<CreativeAsset[]> {
    const qs = new URLSearchParams();
    if (params.kind) qs.set('kind', params.kind);
    if (params.curationStatus) qs.set('curationStatus', params.curationStatus);
    if (params.q) qs.set('q', params.q);
    if (params.goalId) qs.set('goalId', params.goalId);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const body = await this.request('GET', `/v1/assets${suffix}`, undefined, signal);
    return this.parse(z.object({ assets: z.array(creativeAssetSchema) }), body).assets;
  }

  async createAsset(input: {
    kind: 'image' | 'video';
    url: string;
    title?: string;
    description?: string;
    tags?: string[];
    visualStyle?: string;
    useCases?: string[];
    aspectRatio?: string;
    curationStatus?: 'approved' | 'candidate' | 'do_not_use';
    goalId?: string;
  }): Promise<CreativeAsset> {
    const body = await this.request('POST', '/v1/assets', { provider: 'manual', ...input });
    return this.parse(z.object({ asset: creativeAssetSchema }), body).asset;
  }

  async updateAsset(
    id: string,
    patch: {
      title?: string;
      description?: string;
      tags?: string[];
      curationStatus?: 'approved' | 'candidate' | 'do_not_use';
    }
  ): Promise<CreativeAsset> {
    const body = await this.request('PATCH', `/v1/assets/${encodeURIComponent(id)}`, patch);
    return this.parse(z.object({ asset: creativeAssetSchema }), body).asset;
  }

  async deleteAsset(id: string): Promise<void> {
    await this.request('DELETE', `/v1/assets/${encodeURIComponent(id)}`);
  }

  async killSwitch(): Promise<{ ok: boolean; paused: number; failed: number }> {
    const body = await this.request('POST', '/v1/kill-switch', {});
    return this.parse(z.object({ ok: z.boolean(), paused: z.number(), failed: z.number() }), body);
  }

  async getGoalCosts(
    goalId: string,
    signal?: AbortSignal
  ): Promise<{ goalId: string; totalUsd: number; count: number }> {
    const body = await this.request('GET', `/v1/goals/${encodeURIComponent(goalId)}/costs`, undefined, signal);
    return this.parse(
      z.object({ goalId: z.string(), totalUsd: z.number(), count: z.number() }),
      body
    );
  }

  async planGoalAsync(
    goalId: string,
    reason = 'user_consented_async_plan'
  ): Promise<{ queued: boolean; streamId: string; goalId: string; threadId: string }> {
    const body = await this.request('POST', `/v1/goals/${encodeURIComponent(goalId)}/plan-async`, {
      consent: true,
      reason,
    });
    return this.parse(
      z.object({ queued: z.boolean(), streamId: z.string(), goalId: z.string(), threadId: z.string() }),
      body
    );
  }

  private parse<T>(schema: z.ZodType<T>, body: unknown): T {
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ActionsError('bad_response', 'The Hub returned a response we could not read.');
    return parsed.data;
  }

  private async request(method: string, path: string, payload?: unknown, signal?: AbortSignal): Promise<unknown> {
    const url = new URL(path, this.options.apiBaseUrl).toString();
    let response: Response;
    try {
      const doFetch = this.options.fetchImpl ?? fetch;
      response = await doFetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.options.token}`,
          Accept: 'application/json',
          ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
        signal,
      });
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') throw error;
      throw new ActionsError('unavailable', 'The Hub is not reachable right now.');
    }
    let json: unknown = null;
    try {
      json = await response.json();
    } catch {
      json = null;
    }
    if (response.ok) return json;
    const code = typeof (json as { error?: unknown } | null)?.error === 'string' ? (json as { error: string }).error : undefined;
    const serverMessage =
      typeof (json as { message?: unknown } | null)?.message === 'string' ? (json as { message: string }).message : undefined;
    const message = (code && CODE_MESSAGES[code]) ?? serverMessage ?? 'The Hub could not complete this request.';
    if (response.status === 401) {
      this.options.onUnauthorized?.();
      throw new ActionsError('unauthenticated', 'Your session is no longer valid.', code);
    }
    if (response.status === 404) throw new ActionsError('not_found', message, code);
    if (response.status === 409) throw new ActionsError('conflict', message, code);
    if (response.status === 400) throw new ActionsError('invalid', message, code);
    throw new ActionsError('unavailable', message, code);
  }
}

/** Cost per conversion; undefined whenever spend or conversions is unknown or zero conversions. */
export function costPerConversion(row: MetricRow): number | undefined {
  return typeof row.spend === 'number' && typeof row.conversions === 'number' && row.conversions > 0
    ? row.spend / row.conversions
    : undefined;
}

/** Totals across rows; any unknown value makes that total unknown (never zero). */
export function metricTotals(rows: MetricRow[]): Record<'impressions' | 'clicks' | 'spend' | 'conversions', number | 'unknown'> {
  const keys = ['impressions', 'clicks', 'spend', 'conversions'] as const;
  const out = {} as Record<(typeof keys)[number], number | 'unknown'>;
  for (const key of keys) {
    out[key] = rows.length === 0 ? 'unknown' : rows.reduce<number | 'unknown'>((acc, row) => {
      const v = row[key];
      return acc === 'unknown' || v === 'unknown' ? 'unknown' : acc + v;
    }, 0);
  }
  return out;
}

/** Owner-facing description of a proposal's action. */
export function describeProposal(p: Pick<Proposal, 'verb' | 'args'>): string {
  if (p.verb === 'ads.pause_campaign') return 'Pause this campaign';
  if (p.verb === 'ads.update_campaign' && typeof p.args.dailyBudget === 'number') {
    const currency = typeof p.args.currency === 'string' ? ` ${p.args.currency}` : '';
    return `Lower the daily budget cap to ${p.args.dailyBudget}${currency}`;
  }
  return 'Change this campaign';
}
