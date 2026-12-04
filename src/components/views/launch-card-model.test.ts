import { describe, expect, it } from 'vitest';
import type { AskPayload } from '../../lib/protocol';
import { feedAspectRatio, formatMinimumField, formatMinimumSource, formatPlanEvidenceParts, planGrounding, SAFETY_FOOTER, cardDailyBudget, cardDestination, ctaLabelOf, goalLandingPageUrlFromAsks, isLaunchAsk, oneClickBinding, planLaunchOf, primaryActionLabel, sanitizeCustomerText, targetingLabel, customerFacingText, hasInternalDetails, MANAGED_RESEARCH_FALLBACK, MANAGED_GENERIC_FALLBACK } from './launch-card-model';

const ask = (extra: Record<string, unknown> = {}) => ({ askId: 'a1', askType: 'action_approval', title: 't', ...extra }) as unknown as AskPayload;
const URL = 'https://example.com/post/1';

describe('plan/launch card invariants (any destination)', () => {
  it('shows the destination: card prop, else the plan URL, else the goal URL; never invented', () => {
    expect(cardDestination({ landingPageUrl: URL }, {}, 'https://goal.example/x')).toBe(URL);
    expect(cardDestination({}, { landingPageUrl: URL }, 'https://goal.example/x')).toBe(URL);
    expect(cardDestination({}, {}, URL)).toBe(URL);
    expect(cardDestination({}, {}, undefined)).toBeUndefined();
  });

  it('the plan card says Approve plan; only the create card says Approve Spend & Launch', () => {
    const planProps = { creativeDraft: { headline: 'h', landingPageUrl: URL }, plan: { successMetric: 'clicks' } };
    expect(isLaunchAsk(ask(), planProps)).toBe(false);
    expect(primaryActionLabel(ask(), planProps, '£5.00', false)).toBe('Approve plan');
    expect(primaryActionLabel(ask({ askType: 'plan_approval', costEffect: { proposed: 5 } }), {}, '£5.00', false)).toBe('Approve plan');
    const launchProps = { toolName: 'ads.create_campaign' };
    expect(isLaunchAsk(ask(), launchProps)).toBe(true);
    expect(primaryActionLabel(ask(), launchProps, '£5.00', false)).toBe('Approve Spend & Launch (£5.00)');
    expect(isLaunchAsk(ask({ costEffect: { proposed: 5, currency: 'GBP' } }), {})).toBe(true);
    expect(isLaunchAsk(ask(), {})).toBe(false);
  });

  it('shows the planned daily budget when the ask carries no cost', () => {
    expect(cardDailyBudget({}, {}, { dailyBudget: 5 }, 10)).toBe(5);
    expect(cardDailyBudget({ proposed: 4 }, {}, { dailyBudget: 5 }, 10)).toBe(4);
    expect(cardDailyBudget({}, {}, {}, 10)).toBe(10);
  });

  it('reads the goal URL from the research card', () => {
    expect(goalLandingPageUrlFromAsks([null, ask({ research: { landingPageUrl: URL } })])).toBe(URL);
    expect(goalLandingPageUrlFromAsks([ask()])).toBeUndefined();
  });
});

describe('one-click plan card (what one click stands for)', () => {
  const launch = { dailyBudget: 5, currency: 'GBP', goalDailyBudget: 10, cappedBelowGoal: true, runDays: 7, lifetimeBudget: 35, endDate: '2026-12-05T17:00:00.000Z', platform: 'meta', landingPageUrl: 'https://www.instagram.com/reel/x/' };
  it('sends exactly the amounts the card shows, and only when the Hub supplied all of them', () => {
    const l = planLaunchOf({ launch });
    expect(l).not.toBeNull();
    expect(oneClickBinding(l!)).toEqual({ cells: [{ platform: 'meta', dailyBudget: 5, lifetimeBudget: 35 }], currency: 'GBP', landingPageUrl: 'https://www.instagram.com/reel/x/', activate: true });
    expect(planLaunchOf({ launch: { ...launch, lifetimeBudget: undefined } })).toBeNull();
    expect(planLaunchOf({})).toBeNull();
  });
  it('a multi-platform plan binds every cell exactly as shown; a malformed cell list makes the card not one-click', () => {
    const cells = [{ platform: 'meta', dailyBudget: 5, lifetimeBudget: 35 }, { platform: 'reddit', dailyBudget: 5, lifetimeBudget: 35 }];
    const l = planLaunchOf({ launch: { ...launch, dailyBudget: 10, lifetimeBudget: 70, cells } });
    expect(oneClickBinding(l!)).toEqual({ cells, currency: 'GBP', landingPageUrl: 'https://www.instagram.com/reel/x/', activate: true });
    expect(planLaunchOf({ launch: { ...launch, cells: [cells[0], cells[0]] } })).toBeNull();
    expect(planLaunchOf({ launch: { ...launch, cells: [{ platform: 'reddit', dailyBudget: 5 }] } })).toBeNull();
  });
  it('a staged plan binds each cell with its stage, so the click stands for the rollout shown', () => {
    const cells = [{ platform: 'meta', dailyBudget: 5, lifetimeBudget: 35 }, { platform: 'reddit', dailyBudget: 5, lifetimeBudget: 35, stage: 2 }];
    const l = planLaunchOf({ launch: { ...launch, dailyBudget: 10, lifetimeBudget: 70, cells } })!;
    expect(l.rollout).toBe('staged');
    expect(oneClickBinding(l).cells).toEqual(cells);
  });
  it('labels the button as a launch only in one-click mode on a complete plan card', () => {
    const ask = { askId: 'a', askType: 'action_approval' } as never;
    expect(primaryActionLabel(ask, { launch, creativeDraft: {} }, '£5', false, true)).toBe('Approve & Launch (£5)');
    expect(primaryActionLabel(ask, { launch, creativeDraft: {} }, '£5', false, false)).toBe('Approve plan');
    expect(primaryActionLabel(ask, { creativeDraft: {} }, '£5', false, true)).toBe('Approve plan');
  });
  it('describes the real targeting and the chosen CTA, never a template', () => {
    expect(targetingLabel({ geolocations: ['GB'], languages: ['EN'], ageMin: 18, ageMax: 34 })).toBe('GB · English · age 18–34');
    expect(targetingLabel({})).toBeNull();
    expect(ctaLabelOf({ ctaType: 'WATCH_NOW' }, {})).toBe('Watch Now');
    expect(ctaLabelOf({}, {})).toBe('Learn More');
    expect(SAFETY_FOOTER).toBe("Hard lifetime budget and end date enforced by Meta/Reddit and Proba's 5-minute spend guard.");
    expect(SAFETY_FOOTER).not.toMatch(/3×|enforced by Ads|performance drops/);
  });
});

describe('customer-facing text sanitization and goalTotalBudget', () => {
  it('strips internal ast_, hub.task:, proba-audit:, citation tags, and raw cap strings; formats Meta/Reddit API fields', () => {
    expect(sanitizeCustomerText('past outcome ast_550e8400-e29b-41d4-a716-446655440000')).toBe('past outcome');
    expect(sanitizeCustomerText('research hub.task:550e8400-e29b-41d4-a716-446655440000 (landing page)')).toBe('research (landing page)');
    expect(sanitizeCustomerText('checked proba-audit:550e8400-e29b-41d4-a716-446655440000')).toBe('checked');
    expect(sanitizeCustomerText('claim text (ast_1234567890)')).toBe('claim text');
    expect(sanitizeCustomerText('Based on research f1 and research brand-1 (f1) (f1, brand-1)')).toBe('Based on research and research');
    expect(sanitizeCustomerText('Checked ads.platform_minimums:meta and ads.platform_minimums:reddit via GET /act_123456789/minimum_budgets')).toBe(
      'Checked Meta platform minimums and Reddit platform minimums via Meta minimum budgets API'
    );
    expect(sanitizeCustomerText('Goal caps are 1.42/day and 10 total GBP; Meta requires at least £7.56/day.')).toBe(
      'Meta requires at least £7.56/day.'
    );
    expect(sanitizeCustomerText('Chose communities matching hikers (case:5cef68a5-96bd-41e9-9188-03e869bc0acf).')).toBe(
      'Chose communities matching hikers (case study).'
    );
    expect(sanitizeCustomerText('Grounded in prior work (case:5cef68a5).')).toBe('Grounded in prior work (case study).');
    expect(formatMinimumSource('platform_api', 'meta')).toBe('Meta API');
    expect(formatMinimumSource('platform_api', 'reddit')).toBe('Reddit API');
    expect(formatMinimumField('min_daily_budget_high_freq')).toBe('Meta click-delivery minimum');
    expect(formatMinimumField('min_daily_budget_imp')).toBe('Meta impressions minimum');
  });

  it('case example refs never show a raw uuid', () => {
    const withNote = formatPlanEvidenceParts({
      source: 'example',
      ref: 'case:5cef68a5-96bd-41e9-9188-03e869bc0acf',
      note: 'Similar boots offer converted well',
    });
    expect(withNote).toEqual({
      sourceLabel: 'Case study',
      refText: '',
      noteText: 'Similar boots offer converted well',
    });
    expect(`${withNote.sourceLabel}${withNote.refText} (${withNote.noteText})`).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|case:/i
    );
    expect(formatPlanEvidenceParts({ source: 'example', ref: 'case:5cef68a5' })).toEqual({
      sourceLabel: 'Case study',
      refText: '',
      noteText: 'verified case study',
    });
  });

  it('non-case example refs keep the past outcome label', () => {
    expect(
      formatPlanEvidenceParts({ source: 'example', ref: 'prior-campaign-42', note: 'CTR held' })
    ).toEqual({ sourceLabel: 'past outcome', refText: 'prior-campaign-42', noteText: 'CTR held' });
  });

  it('preserves goalTotalBudget when supplied or derived from goalDailyBudget * runDays', () => {
    const l = planLaunchOf({
      launch: {
        dailyBudget: 7.6,
        currency: 'GBP',
        goalTotalBudget: 10,
        cappedBelowGoal: true,
        runDays: 1,
        lifetimeBudget: 7.6,
        endDate: '2026-12-05T17:00:00.000Z',
        platform: 'meta',
        landingPageUrl: 'https://example.com',
      },
    });
    expect(l?.goalTotalBudget).toBe(10);
    expect(l?.lifetimeBudget).toBe(7.6);
  });
});

describe('plan grounding on the card', () => {
  it('shows only well-formed evidence and the brain confidence; nothing is invented when absent', () => {
    expect(planGrounding({})).toEqual({ confidence: null, evidence: [] });
    const g = planGrounding({ confidence: 'low', evidence: [{ decision: 'platforms', source: 'research', ref: 'f1' }, { decision: 'x', source: 'guess', ref: 'y' }] });
    expect(g).toEqual({ confidence: 'low', evidence: [{ decision: 'platforms', source: 'research', ref: 'f1' }] });
  });
});

describe('customerFacingText (managed users never see internals)', () => {
  it('replaces env var names, error codes and tool verbs with plain language for managed users', () => {
    const out = customerFacingText('research.gather failed research_unconfigured (RESEARCH_HTTP_FETCH is off)', { managed: true });
    expect(out).toBe(MANAGED_RESEARCH_FALLBACK);
    expect(out).not.toMatch(/[A-Z]+_[A-Z_]+|[a-z]+_[a-z_]+|research\.gather/);
  });
  it('passes plain replies through and ignores underscores inside URLs', () => {
    const plain = 'What product does https://example.com/my_shop sell?';
    expect(hasInternalDetails(plain)).toBe(false);
    expect(customerFacingText(plain, { managed: true })).toBe(plain);
  });
  it('leaves operator text detailed', () => {
    expect(customerFacingText('RESEARCH_HTTP_FETCH is off')).toBe('RESEARCH_HTTP_FETCH is off');
  });
  it('does not turn plan rationale or evidence notes into the generic error (LEARN_MORE, landing_page_views, case ids)', () => {
    const rationale =
      "Traffic objective with no pixel: LEARN_MORE to the page is the honest ask. Mirrors case:5cef68a5's principle of specifics over hype.";
    const rationaleOut = customerFacingText(rationale, { managed: true });
    expect(rationaleOut).not.toBe(MANAGED_GENERIC_FALLBACK);
    expect(rationaleOut).not.toBe(MANAGED_RESEARCH_FALLBACK);
    expect(rationaleOut).toContain('Learn More');
    expect(rationaleOut).toMatch(/case study/i);
    expect(rationaleOut).not.toMatch(/case:5cef68a5|LEARN_MORE/);

    const note =
      'No verified conversion tracking on the destination, so landing_page_views/signups/conversions would read 0; clicks is the only measurable outcome.';
    const noteOut = customerFacingText(note, { managed: true });
    expect(noteOut).not.toBe(MANAGED_GENERIC_FALLBACK);
    expect(noteOut).not.toBe(MANAGED_RESEARCH_FALLBACK);
    expect(noteOut).toMatch(/landing page views/);
    expect(noteOut).not.toMatch(/Something went wrong/);

    const parts = formatPlanEvidenceParts(
      { source: 'research', ref: 'f1', note },
      { managed: true },
    );
    expect(parts.noteText).not.toMatch(/Something went wrong/);
    expect(parts.noteText).toMatch(/landing page views/);
  });
});

describe('Meta Feed preview model (invariants)', () => {
  it('prints the display domain upper-cased, host only, and nothing for a non-URL', async () => {
    const { displayDomain } = await import('./launch-card-model');
    expect(displayDomain('https://www.smallseedlabs.co.uk/path?x=1')).toBe('SMALLSEEDLABS.CO.UK');
    expect(displayDomain('nonsense')).toBe('');
    expect(displayDomain(undefined)).toBe('');
  });

  it('collapses primary text on a word boundary and never loses text', async () => {
    const { splitPrimaryText } = await import('./launch-card-model');
    const text = 'Still re-keying documents and chasing approvals by hand? Tell us where the busywork piles up, and try early prototypes as they become usable. Join the community today.';
    const { visible, rest } = splitPrimaryText(text, 125);
    expect(visible.length).toBeLessThanOrEqual(125);
    expect(`${visible} ${rest}`).toBe(text);
    expect(text.startsWith(visible)).toBe(true);
    expect(/\s/.test(text[visible.length] ?? ' ')).toBe(true);
    expect(splitPrimaryText('Short copy.', 125)).toEqual({ visible: 'Short copy.', rest: '' });
  });
});

describe('safeHttpUrl', () => {
  it('only lets http(s) URLs into an href', async () => {
    const { safeHttpUrl } = await import('./launch-card-model');
    expect(safeHttpUrl('https://smallseedlabs.co.uk/')).toBe('https://smallseedlabs.co.uk/');
    expect(safeHttpUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeHttpUrl('data:text/html,x')).toBeUndefined();
    expect(safeHttpUrl('/relative')).toBeUndefined();
    expect(safeHttpUrl(undefined)).toBeUndefined();
  });
});

describe('feedAspectRatio', () => {
  it('keeps 4:5 and 1.91:1 images at their own ratio and clamps beyond Meta Feed limits', () => {
    expect(feedAspectRatio(1024, 1280)).toBeCloseTo(0.8);
    expect(feedAspectRatio(1200, 630)).toBeCloseTo(1.905, 2);
    expect(feedAspectRatio(1080, 1080)).toBe(1);
    expect(feedAspectRatio(1080, 1920)).toBeCloseTo(0.8);
    expect(feedAspectRatio(3000, 1000)).toBeCloseTo(1.91);
    expect(feedAspectRatio()).toBeCloseTo(0.8);
  });
});
