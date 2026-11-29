/** Brain-drafted Reddit post carried on an approval card (ui props.creativeDraft). */
export const CTA_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'LEARN_MORE', label: 'Learn More' },
  { value: 'WATCH_NOW', label: 'Watch Now' },
  { value: 'VIEW_MORE', label: 'View More' },
  { value: 'SIGN_UP', label: 'Sign Up' },
  { value: 'SHOP_NOW', label: 'Shop Now' },
  { value: 'GET_QUOTE', label: 'Get Quote' },
  { value: 'DOWNLOAD', label: 'Download' },
  { value: 'SUBSCRIBE', label: 'Subscribe' },
  { value: 'APPLY_NOW', label: 'Apply Now' },
];

export interface CreativeDraftProps {
  type: 'TEXT';
  headline: string;
  body: string;
  rationale?: string;
  claims?: Array<{ text: string; findingId: string }>;
  landingPageUrl?: string;
  imageUrl?: string;
  videoUrl?: string;
  ctaType?: string;
  visualBrief?: string;
  linkDescription?: string;
  placements?: string[];
}

export function isCreativeDraft(value: unknown): value is CreativeDraftProps {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return v.type === 'TEXT' && typeof v.headline === 'string' && typeof v.body === 'string';
}

export const HEADLINE_MAX = 300;
export const BODY_MAX = 10_000;

export const SUCCESS_METRICS: Array<{ value: string; label: string }> = [
  { value: 'clicks', label: 'Clicks' },
  { value: 'ctr', label: 'Click-through rate (%)' },
  { value: 'cpc', label: 'Cost per click' },
  { value: 'landing_page_views', label: 'Landing page views' },
  { value: 'signups', label: 'Sign-ups' },
  { value: 'conversions', label: 'Conversions' },
];

export interface DraftPlanProps {
  platform: 'reddit' | 'meta' | string;
  successMetric: string;
  successTarget?: number;
  durationDays?: number;
  dailyBudget?: number;
  cells?: Array<{ platform?: string; dailyBudget?: number; stage?: number }>;
  minimums?: Array<{ platform?: string; source?: string; minDailyBudget?: number; field?: string; note?: string }>;
  evidence?: Array<{ decision?: string; source?: string; ref?: string; note?: string }>;
  confidence?: 'low' | 'medium' | 'high' | string;
  reasons?: Record<string, string>;
}

export interface DraftTargetingProps {
  communities?: string[];
  geolocations?: string[];
  interests?: string[];
  keywords?: string[];
  platforms?: string[];
  languages?: string[];
}
