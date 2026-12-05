import type { AskPayload } from '../../lib/protocol';

type Props = Record<string, unknown>;

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

/**
 * The URL people land on when they click the ad: the card's own prop, else the drafted plan's
 * landingPageUrl (always the operator-entered URL), else the goal's URL. Never invented.
 */
export function cardDestination(uiProps: Props, draft: Props, goalLandingPageUrl?: string): string | undefined {
  return str(uiProps.landingPageUrl) ?? str(draft.landingPageUrl) ?? str(goalLandingPageUrl);
}

/** Only the card that creates the campaign spends; the plan card just saves copy, targeting and metric. */
export function isLaunchAsk(ask: AskPayload | undefined, uiProps: Props): boolean {
  if (!ask) return false;
  if (uiProps.toolName === 'ads.create_campaign') return true;
  if (uiProps.creativeDraft || uiProps.toolName === 'creative.draft_post' || ask.askType === 'plan_approval') return false;
  const proposed = (ask as { costEffect?: { proposed?: unknown } }).costEffect?.proposed;
  return typeof proposed === 'number' && Number.isFinite(proposed);
}

export function primaryActionLabel(ask: AskPayload | undefined, uiProps: Props, budgetText: string, submitting: boolean, oneClick = false): string {
  if (uiProps.rebalancePermission === true) {
    return submitting ? 'Rebalancing…' : 'Run Background Rebalance';
  }
  const launch = isLaunchAsk(ask, uiProps);
  const oneClickLaunch = oneClick && !launch && planLaunchOf(uiProps) !== null;
  if (submitting) return launch || oneClickLaunch ? 'Launching…' : 'Approving…';
  if (oneClickLaunch) return `Approve & Launch (${budgetText})`;
  return launch ? `Approve Spend & Launch (${budgetText})` : 'Approve plan';
}

/** Daily budget shown on the card: the ask's proposed cost, else the brain's planned daily budget, else the goal's. */
export function cardDailyBudget(costImpact: Props, uiProps: Props, plan: Props, goalDailyBudget: number): number {
  for (const v of [costImpact.proposed, uiProps.dailyBudget, plan.dailyBudget]) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  }
  return goalDailyBudget;
}

/** The user-entered URL the goal was researched on (the research card binds it), for the destination fallback. */
export function goalLandingPageUrlFromAsks(asks: ReadonlyArray<AskPayload | null | undefined>): string | undefined {
  for (const a of asks) {
    const url = str((a as { research?: { landingPageUrl?: unknown } } | null | undefined)?.research?.landingPageUrl);
    if (url) return url;
  }
  return undefined;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);

export interface PlanLaunch {
  dailyBudget: number;
  currency: string;
  goalDailyBudget?: number;
  goalTotalBudget?: number;
  cappedBelowGoal: boolean;
  runDays: number;
  lifetimeBudget: number;
  endDate: string;
  platform: 'meta' | 'reddit';
  landingPageUrl: string;
  /** One campaign per cell (platform, daily, lifetime); a single cell for a one-platform plan. */
  cells: Array<{ platform: 'meta' | 'reddit'; dailyBudget: number; lifetimeBudget: number; stage?: 2 }>;
  /** staged = later cells launch only after an approved expansion on the first stage's results. */
  rollout: 'all_at_once' | 'staged';
}

function cellsOf(raw: unknown): PlanLaunch['cells'] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: PlanLaunch['cells'] = [];
  for (const c of raw) {
    const r = c as Props;
    const platform = r?.platform === 'meta' || r?.platform === 'reddit' ? r.platform : null;
    const d = num(r?.dailyBudget);
    const lt = num(r?.lifetimeBudget);
    if (!platform || !d || !lt || out.some((x) => x.platform === platform)) return null;
    out.push({ platform, dailyBudget: d, lifetimeBudget: lt, ...(r?.stage === 2 ? { stage: 2 as const } : {}) });
  }
  return out;
}

/** The plan card's launch props (Hub-computed): exact amounts one click would stand for. Null when incomplete. */
export function planLaunchOf(uiProps: Props): PlanLaunch | null {
  const l = uiProps.launch as Props | undefined;
  if (!l || typeof l !== 'object') return null;
  const daily = num(l.dailyBudget);
  const lifetime = num(l.lifetimeBudget);
  const runDays = num(l.runDays);
  const currency = str(l.currency);
  const url = str(l.landingPageUrl);
  const endDate = str(l.endDate);
  const platform = l.platform === 'meta' || l.platform === 'reddit' ? l.platform : null;
  if (!daily || !lifetime || !runDays || !currency || !url || !endDate || !platform) return null;
  const cells: PlanLaunch['cells'] | null = l.cells === undefined ? [{ platform, dailyBudget: daily, lifetimeBudget: lifetime }] : cellsOf(l.cells);
  if (!cells) return null;
  const goalDailyBudget = num(l.goalDailyBudget);
  const goalTotalBudget = num(l.goalTotalBudget) ?? (goalDailyBudget ? goalDailyBudget * runDays : undefined);
  return {
    cells,
    rollout: cells.some((c) => c.stage === 2) ? 'staged' : 'all_at_once',
    dailyBudget: daily,
    currency,
    ...(goalDailyBudget ? { goalDailyBudget } : {}),
    ...(goalTotalBudget ? { goalTotalBudget } : {}),
    cappedBelowGoal: l.cappedBelowGoal === true,
    runDays,
    lifetimeBudget: lifetime,
    endDate,
    platform,
    landingPageUrl: url,
  };
}

/** The binding the one click sends; the Hub refuses it unless it equals the approved plan. */
export function oneClickBinding(launch: PlanLaunch) {
  return {
    cells: launch.cells.map((c) => ({ platform: c.platform, dailyBudget: c.dailyBudget, lifetimeBudget: c.lifetimeBudget, ...(c.stage === 2 ? { stage: 2 as const } : {}) })),
    currency: launch.currency,
    landingPageUrl: launch.landingPageUrl,
    activate: true,
  };
}

const LANGUAGE_NAMES: Record<string, string> = { EN: 'English', ES: 'Spanish', FR: 'French', DE: 'German', IT: 'Italian', PT: 'Portuguese', NL: 'Dutch', HI: 'Hindi' };

/** The plan's real targeting in words (geo, language, age, gender, interests/communities). Never a template. */
export function targetingLabel(targeting: Props): string | null {
  const parts: string[] = [];
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []);
  const geos = list(targeting.geolocations);
  if (geos.length) parts.push(geos.slice(0, 4).join(', '));
  const langs = list(targeting.languages).map((l) => LANGUAGE_NAMES[l.toUpperCase()] ?? l);
  if (langs.length) parts.push(langs.slice(0, 3).join('/'));
  const min = num(targeting.ageMin);
  const max = num(targeting.ageMax);
  if (min || max) parts.push(`age ${min ?? 18}–${max ?? '65+'}`);
  const genders = list(targeting.genders);
  if (genders.length === 1) parts.push(genders[0].toLowerCase());
  const extra = list(targeting.communities).length ? list(targeting.communities) : list(targeting.interests);
  if (extra.length) parts.push(extra.slice(0, 4).join(', '));
  return parts.length ? parts.join(' · ') : null;
}

const CTA_LABEL: Record<string, string> = {
  LEARN_MORE: 'Learn More', WATCH_NOW: 'Watch Now', VIEW_MORE: 'View More', SIGN_UP: 'Sign Up', SHOP_NOW: 'Shop Now',
  GET_QUOTE: 'Get Quote', DOWNLOAD: 'Download', SUBSCRIBE: 'Subscribe', APPLY_NOW: 'Apply Now',
};

/** The preview button shows the CTA the plan chose (draft.ctaType), else the launch args', else Learn More. */
export function ctaLabelOf(draft: Props, uiProps: Props): string {
  const v = str(draft.ctaType) ?? str(uiProps.ctaType);
  return v ? CTA_LABEL[v.toUpperCase()] ?? v.replace(/_/g, ' ') : 'Learn More';
}

/** The safety line states what the system really does. */
export const SAFETY_FOOTER =
  "Hard lifetime budget and end date enforced by Meta/Reddit and Proba's 5-minute spend guard.";

const URL_RE = /\bhttps?:\/\/[^\s)>\]]+/gi;

/** Strip internal engineering tokens and format known platform API fields for customer-facing UI. */
export function sanitizeCustomerText(text: string): string {
  const held: string[] = [];
  let s = text.replace(URL_RE, (url) => {
    held.push(url);
    return `\0URL${held.length - 1}\0`;
  });
  for (const [code, label] of Object.entries(CTA_LABEL)) {
    s = s.replace(new RegExp(`\\b${code}\\b`, 'g'), label);
  }
  s = s
    .replace(/\bmin_daily_budget_high_freq\b/g, 'Meta click-delivery minimum')
    .replace(/\bmin_daily_budget_imp\b/g, 'Meta impressions minimum')
    .replace(/\bnot_exposed_by_platform_api\b/g, 'not exposed by platform API')
    .replace(/\bplatform_api\b/g, 'Meta API')
    .replace(/\bads\.platform_minimums:meta\b/gi, 'Meta platform minimums')
    .replace(/\bads\.platform_minimums:reddit\b/gi, 'Reddit platform minimums')
    .replace(/\bads\.platform_minimums(?::[a-zA-Z0-9_-]+)?\b/gi, 'platform minimums')
    .replace(/\bplan\.minimums\b/g, 'platform minimums')
    .replace(/\bOUTCOME_TRAFFIC\b/g, 'Traffic')
    .replace(/\bLINK_CLICKS\b/g, 'Link Clicks')
    .replace(/(?:\bGET\s+)?\/(?:v\d+\.\d+\/)?act_[a-zA-Z0-9_-]+\/minimum_budgets\b/gi, 'Meta minimum budgets API')
    .replace(/\b(?:hub\.task|proba-audit):[a-zA-Z0-9_.-]+\b/g, '')
    .replace(/\bast_[a-zA-Z0-9_-]{6,}\b/g, '')
    .replace(/\(case:[a-zA-Z0-9_.-]+\)/gi, '(case study)')
    .replace(/\bcase:[a-zA-Z0-9_.-]+/gi, 'a case study')
    .replace(/\bfindings?\s+(?:`?f\d+`?|f\d+)(?:\s*(?:and|,)\s*`?brand-\d+`?)*/gi, 'page research')
    .replace(/\bresearch[\s/]+(?:f\d+|brand-\d+)(?:\s*,\s*(?:f\d+|brand-\d+))*\b/gi, 'research')
    .replace(/\(\s*(?:f\d+|brand-\d+)(?:\s*,\s*(?:f\d+|brand-\d+))*\s*\)/gi, '')
    .replace(/\bGoal caps are [\d.]+\/day and [\d.]+ total [A-Z]{3}[;,.]?\s*/gi, '')
    // Metric names such as landing_page_views, not env/error codes (those stay so hasInternalDetails can catch real failures).
    .replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g, (word) => word.replace(/_/g, ' '))
    .replace(/\(\s*\)/g, '')
    .replace(/[^\S\n]{2,}/g, ' ')
    .replace(/[^\S\n]+([,.;:!?])/g, '$1')
    .trim();
  return s.replace(/\0URL(\d+)\0/g, (_, i) => held[Number(i)] ?? '');
}

/** Engineering details a one-click (managed) user must never see: env/config names, error codes, tool verbs. */
const INTERNAL_DETAIL_RES: RegExp[] = [
  /\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/, // ENV_VAR / CONFIG_FLAG names
  /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/, // snake_case error codes (research_unconfigured, web_lookup_budget_reached)
  /\b(?:creative|research|ads|web|plan|page|geo|fx|hub|memory|context|media|run|goal|audit)\.[a-z][a-z_]*\b/, // tool verbs
  /\b(?:hub card|gateway|operator\.env|env(?:ironment)? var(?:iable)?s?|stack trace|tool call|HTTP \d{3})\b/i,
];

export const MANAGED_RESEARCH_FALLBACK =
  "We couldn't finish reading your page to prepare the ad. This is a problem on our side, so there is nothing you need to change. Nothing has been launched or charged. Please try again in a few minutes, or use a different link.";
export const MANAGED_GENERIC_FALLBACK =
  'Something went wrong on our side while preparing your campaign. Nothing has been launched or charged. Please try again in a few minutes. If it keeps happening, try a different link or describe your product below.';

/** True when text (after the usual sanitization, URLs ignored) still carries engineering details. */
export function hasInternalDetails(text: string): boolean {
  const probe = sanitizeCustomerText(text).replace(URL_RE, ' ');
  return INTERNAL_DETAIL_RES.some((re) => re.test(probe));
}

/**
 * Customer-facing text for a card. Operators get the sanitized text (internals stay visible to them).
 * Managed (one-click) users never see config names, error codes or tool verbs: any such reply is
 * replaced with a plain, actionable message; the raw text stays in operator views and logs.
 */
export function customerFacingText(text: string, opts: { managed?: boolean } = {}): string {
  const cleaned = sanitizeCustomerText(text);
  if (!opts.managed || !hasInternalDetails(text)) return cleaned;
  return /research|landing page|your page|citation/i.test(text) ? MANAGED_RESEARCH_FALLBACK : MANAGED_GENERIC_FALLBACK;
}

export function formatMinimumSource(source: string | undefined, platform?: string): string | undefined {
  if (!source) return undefined;
  if (source === 'platform_api') return platform === 'reddit' ? 'Reddit API' : 'Meta API';
  const cleaned = sanitizeCustomerText(source);
  return cleaned || undefined;
}

export function formatMinimumField(field: string | undefined): string | undefined {
  if (!field) return undefined;
  if (field === 'min_daily_budget_high_freq') return 'Meta click-delivery minimum';
  if (field === 'min_daily_budget_imp') return 'Meta impressions minimum';
  const cleaned = sanitizeCustomerText(field).replace(/_/g, ' ');
  return cleaned || undefined;
}

export interface PlanEvidence {
  decision: string;
  source: 'example' | 'research' | 'metrics';
  ref: string;
  note?: string;
}

/** Customer-facing source label + optional ref/note for a plan evidence row. Case-study refs never expose a raw uuid. */
export function formatPlanEvidenceParts(
  e: { source?: string; ref?: string; note?: string },
  opts: { managed?: boolean } = {},
): { sourceLabel: string; refText: string; noteText: string } {
  const isCaseStudy = e.source === 'example' && typeof e.ref === 'string' && e.ref.startsWith('case:');
  const sourceLabel = isCaseStudy
    ? 'Case study'
    : e.source === 'example'
      ? 'past outcome'
      : e.source === 'research'
        ? 'research'
        : e.source === 'metrics'
          ? 'live metrics'
          : e.source ?? 'evidence';
  const refText = isCaseStudy ? '' : e.ref ? customerFacingText(e.ref, opts) : '';
  const cleanNote = e.note ? customerFacingText(e.note, opts) : '';
  const noteText = isCaseStudy ? cleanNote || 'verified case study' : cleanNote;
  return { sourceLabel, refText, noteText };
}

/** What drove the plan (examples, research findings, metrics) and how sure the brain is. Never invented here. */
export function planGrounding(plan: Props): { confidence: 'low' | 'medium' | 'high' | null; evidence: PlanEvidence[] } {
  const confidence = plan.confidence === 'low' || plan.confidence === 'medium' || plan.confidence === 'high' ? plan.confidence : null;
  const evidence = (Array.isArray(plan.evidence) ? plan.evidence : [])
    .map((e) => e as Props)
    .filter((e) => typeof e?.decision === 'string' && typeof e?.ref === 'string' && (e.source === 'example' || e.source === 'research' || e.source === 'metrics'))
    .slice(0, 8)
    .map((e) => ({ decision: String(e.decision), source: e.source as PlanEvidence['source'], ref: String(e.ref), ...(typeof e.note === 'string' ? { note: e.note } : {}) }));
  return { confidence, evidence };
}

/** Characters of primary text Meta shows before "… See more" in Feed. */
export const FEED_PRIMARY_TEXT_VISIBLE = 125;

/** The domain Meta prints in the link bar under the image: host only, no www, uppercase. Empty when the URL is not a URL. */
export function displayDomain(url: string | undefined): string {
  if (!url) return '';
  try {
    return new URL(url.trim()).hostname.replace(/^www\./i, '').toUpperCase();
  } catch {
    return '';
  }
}

/**
 * Splits primary text the way Feed collapses it: the visible part ends on a word boundary within `limit` characters and the
 * rest sits behind "See more". Nothing is dropped, so the full text is always one click away, and the visible part never ends
 * mid-word.
 */
export function splitPrimaryText(body: string, limit = FEED_PRIMARY_TEXT_VISIBLE): { visible: string; rest: string } {
  const text = body.trim();
  if (text.length <= limit) return { visible: text, rest: '' };
  const window = text.slice(0, limit + 1);
  const cut = window.search(/\s\S*$/);
  const end = cut > 0 ? cut : limit;
  const visible = text.slice(0, end).trimEnd();
  return { visible, rest: text.slice(visible.length).trimStart() };
}

/** A URL safe to put in an href: http(s) only (never javascript:, data: or relative), else undefined. */
export function safeHttpUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Meta Feed shows images at their own ratio between 1.91:1 (wide) and 4:5 (tall); anything beyond is cropped to that range. */
export const META_FEED_MIN_RATIO = 4 / 5;
export const META_FEED_MAX_RATIO = 1.91;

/** CSS aspect-ratio (width / height) the feed would show for an image of this size; 4:5 until the size is known. */
export function feedAspectRatio(width?: number, height?: number): number {
  if (!width || !height || width <= 0 || height <= 0) return META_FEED_MIN_RATIO;
  return Math.min(META_FEED_MAX_RATIO, Math.max(META_FEED_MIN_RATIO, width / height));
}
