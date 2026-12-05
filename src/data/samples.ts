import type { AnalysisResponse } from '../types/brief.js';

export interface SamplePreset {
  id: string;
  label: string;
  channel: string;
  text: string;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'vague-chat',
    label: 'Vague Chat Message',
    channel: 'WhatsApp',
    text: `Hey! We need to build a modern website quickly for our new consulting brand. Nothing too complicated, just clean design, mobile friendly, maybe a contact form so leads can reach us. Can you share a quote ASAP?`,
  },
  {
    id: 'partial-email',
    label: 'Partial Client Email',
    channel: 'Email',
    text: `Hi team,

We are launching an online storefront for our specialty coffee roastery next month and need a redesign of our current site. We want a Home page, Shop page with product filters, About page, and a Wholesale inquiry form.

We already have our logo and product photos, though copy is still being drafted by our founder. We'd like Stripe checkout and ideally something easy for our staff to update prices. Budget is around $4k-$6k. Let us know what you need from us to kick off.`,
  },
  {
    id: 'detailed-spec',
    label: 'Detailed Spec',
    channel: 'Slack / Brief',
    text: `Project: B2B SaaS Marketing Site + Docs Portal
Deliverables: 6 marketing pages (Home, Pricing, Product, Security, About, Contact) in Next.js + Tailwind CSS, plus an MDX documentation section.
Design & Assets: Figma design system, brand guidelines, and final copy for all 6 pages are ready and will be shared upon kickoff.
Features: Interactive pricing calculator, HubSpot lead capture form, WCAG AA accessibility, and smooth scroll animations.
Hosting & Auth: Deploy to Vercel under our company account. No user login or database required for Phase 1.
Timeline & Sign-off: Kickoff May 5, staging review May 19, final launch June 2. Includes 2 revision rounds. Final sign-off by Sarah Chen (VP Marketing).`,
  },
];

type DemoPayload = Omit<AnalysisResponse, 'rawRequest' | 'readinessScore' | 'readinessLabel' | 'meta'>;

export const DEMO_ANALYSES: Record<string, DemoPayload> = {
  'vague-chat': {
    auditItems: [
      {
        dimension: 'DELIVERABLES',
        perspective: 'UI_UX',
        exactQuote: 'a modern website',
        status: 'UNCLEAR',
        finding: 'Client requested "a modern website" without specifying page count, sitemap, or key user flows.',
        roadblockImpact: 'Cannot estimate layout design hours or wireframe scope without knowing the exact page inventory.',
        briefFieldValue: 'To be confirmed',
      },
      {
        dimension: 'DESIGN',
        perspective: 'UI_UX',
        exactQuote: 'clean design, mobile friendly',
        status: 'UNCLEAR',
        finding: '"Modern" and "clean design" are subjective; no brand guidelines, color palette, or reference sites provided.',
        roadblockImpact: 'High risk of subjective design revisions if visual direction is not anchored before UI work.',
        briefFieldValue: 'To be confirmed',
      },
      {
        dimension: 'CONTENT',
        perspective: 'UI_UX',
        exactQuote: null,
        status: 'MISSING',
        finding: 'No mention of who is writing copy or supplying photography/brand assets.',
        roadblockImpact: 'Building page layouts before knowing copy length and asset ownership risks major rework.',
        briefFieldValue: 'To be confirmed',
      },
      {
        dimension: 'FEATURES',
        perspective: 'FRONTEND',
        exactQuote: 'maybe a contact form',
        status: 'UNCLEAR',
        finding: 'Contact form is tentative ("maybe") and CMS vs. static content editing is completely unspecified.',
        roadblockImpact: 'Unclear whether frontend needs client-side validation only or dynamic CMS integration.',
        briefFieldValue: 'To be confirmed',
      },
      {
        dimension: 'CONSTRAINTS',
        perspective: 'BACKEND',
        exactQuote: null,
        status: 'MISSING',
        finding: 'No mention of hosting environment, domain, form email routing, spam protection, or auth/database needs.',
        roadblockImpact: 'Cannot provision backend form handler or deployment pipeline without hosting and routing decisions.',
        briefFieldValue: 'To be confirmed',
      },
      {
        dimension: 'TIMELINE',
        perspective: 'PROJECT_MANAGER',
        exactQuote: 'quickly',
        status: 'UNCLEAR',
        finding: 'Client asked to build "quickly" and wants a quote "ASAP" with no target launch date or milestone dates.',
        roadblockImpact: 'Impossible to commit sprint capacity or quote rush pricing without a concrete deadline.',
        briefFieldValue: 'To be confirmed',
      },
      {
        dimension: 'DONE_CRITERIA',
        perspective: 'PROJECT_MANAGER',
        exactQuote: null,
        status: 'MISSING',
        finding: 'No budget range, revision round limit, or final sign-off owner is specified.',
        roadblockImpact: 'Uncapped revisions and missing acceptance criteria create severe scope-creep exposure.',
        briefFieldValue: 'To be confirmed',
      },
    ],
    roadblockers: [
      {
        title: 'Undefined Page Count & Copy Ownership',
        severity: 'HIGH',
        blockedRoles: ['UI_UX', 'FRONTEND', 'PROJECT_MANAGER'],
        whyItStallsWork:
          'Building page layouts before knowing page count and who provides final copy risks complete structural rework.',
        unblockingQuestionId: 'q1',
      },
      {
        title: 'No Target Launch Date or Budget Tier',
        severity: 'HIGH',
        blockedRoles: ['PROJECT_MANAGER', 'BACKEND'],
        whyItStallsWork:
          '"Quickly" and "nothing too complicated" hide whether this is a 1-week landing page or a multi-week custom build.',
        unblockingQuestionId: 'q2',
      },
      {
        title: 'Unspecified Form Routing & Hosting Stack',
        severity: 'MEDIUM',
        blockedRoles: ['BACKEND', 'FRONTEND'],
        whyItStallsWork:
          'Even a simple contact form requires a delivery endpoint, spam protection, and an agreed hosting environment.',
        unblockingQuestionId: 'q3',
      },
    ],
    questions: [
      {
        id: 'q1',
        priority: 'P1',
        question: 'How many pages/sections do you need, and will your team provide final copy and brand assets?',
        whyItMatters: 'Locks down sitemap, wireframe effort, and prevents layout rework.',
        perspectives: ['UI_UX', 'ROADBLOCKER'],
        unlocksPhase: 'Discovery & Wireframing',
      },
      {
        id: 'q2',
        priority: 'P1',
        question: 'What target launch date does "quickly" mean, and what budget range are you targeting?',
        whyItMatters: 'Determines feasible scope tier and sprint allocation.',
        perspectives: ['PROJECT_MANAGER', 'ROADBLOCKER'],
        unlocksPhase: 'Proposal & Schedule',
      },
      {
        id: 'q3',
        priority: 'P1',
        question: 'Do you need a CMS to edit content yourself, and do you have an existing hosting/domain setup?',
        whyItMatters: 'Decides static vs. CMS architecture and contact form backend.',
        perspectives: ['FRONTEND', 'BACKEND'],
        unlocksPhase: 'Technical Architecture',
      },
      {
        id: 'q4',
        priority: 'P2',
        question: 'Can you share 2–3 reference sites you consider "modern" and confirm who will sign off on deliverables?',
        whyItMatters: 'Aligns visual expectations and caps revision cycles.',
        perspectives: ['UI_UX', 'PROJECT_MANAGER'],
        unlocksPhase: 'Visual Design & QA',
      },
    ],
    projectPlan: [
      {
        id: 't1',
        title: 'Audit requirements & prepare discovery questionnaire',
        phase: 'Phase 0: Discovery',
        perspectives: ['PROJECT_MANAGER', 'ROADBLOCKER'],
        status: 'READY',
        blockedByQuestionId: null,
      },
      {
        id: 't2',
        title: 'Define sitemap, wireframes & mobile-first layout system',
        phase: 'Phase 1: UX & Design',
        perspectives: ['UI_UX'],
        status: 'BLOCKED',
        blockedByQuestionId: 'q1',
      },
      {
        id: 't3',
        title: 'Configure hosting, form endpoint & static/CMS architecture',
        phase: 'Phase 2: Engineering',
        perspectives: ['FRONTEND', 'BACKEND'],
        status: 'BLOCKED',
        blockedByQuestionId: 'q3',
      },
      {
        id: 't4',
        title: 'Lock milestone schedule, revision cap & sign-off gate',
        phase: 'Phase 3: Delivery',
        perspectives: ['PROJECT_MANAGER'],
        status: 'BLOCKED',
        blockedByQuestionId: 'q2',
      },
    ],
    brief: {
      projectTitle: 'Consulting Brand Website (Draft)',
      summary: 'A mobile-friendly website for a new consulting brand with a potential contact form.',
      deliverables: [
        { id: 'd1', label: 'Mobile-friendly website', confirmed: true, exactQuote: 'mobile friendly' },
        { id: 'd2', label: 'Contact form (tentative)', confirmed: false, exactQuote: 'maybe a contact form' },
        { id: 'd3', label: 'Page count & sitemap', confirmed: false, exactQuote: null },
      ],
      timeline: 'To be confirmed ("quickly" / "ASAP")',
      budgetOrTier: 'To be confirmed',
      techStackOrConstraints: 'To be confirmed',
      signOffOwner: 'To be confirmed',
    },
    vagueTerms: [
      { phrase: 'modern website', reason: 'Subjective aesthetic; needs reference sites & brand guidelines.', perspective: 'UI_UX' },
      { phrase: 'quickly', reason: 'No concrete launch date or milestone schedule.', perspective: 'PROJECT_MANAGER' },
      { phrase: 'Nothing too complicated', reason: 'Hides unstated assumptions about CMS, animations, or integrations.', perspective: 'ROADBLOCKER' },
      { phrase: 'maybe a contact form', reason: 'Tentative scope; backend routing and spam protection unclear.', perspective: 'BACKEND' },
    ],
  },
  'partial-email': {
    auditItems: [
      {
        dimension: 'DELIVERABLES',
        perspective: 'UI_UX',
        exactQuote: 'Home page, Shop page with product filters, About page, and a Wholesale inquiry form',
        status: 'CONFIRMED',
        finding: 'Four core deliverables are explicitly named.',
        briefFieldValue: 'Home, Shop (with filters), About, Wholesale inquiry form',
      },
      {
        dimension: 'CONTENT',
        perspective: 'UI_UX',
        exactQuote: 'copy is still being drafted by our founder',
        status: 'UNCLEAR',
        finding: 'Logo and product photos exist, but final copy is not ready yet.',
        roadblockImpact: 'Unfinished founder copy frequently delays launch dates if no content freeze deadline is set.',
        briefFieldValue: 'To be confirmed',
      },
      {
        dimension: 'FEATURES',
        perspective: 'FRONTEND',
        exactQuote: 'easy for our staff to update prices',
        status: 'UNCLEAR',
        finding: 'Requires a CMS or e-commerce admin (e.g., Shopify/Sanity), but platform choice is not specified.',
        roadblockImpact: 'Frontend architecture differs drastically between headless Next.js + Stripe vs. Shopify.',
        briefFieldValue: 'To be confirmed',
      },
      {
        dimension: 'CONSTRAINTS',
        perspective: 'BACKEND',
        exactQuote: 'Stripe checkout',
        status: 'CONFIRMED',
        finding: 'Stripe checkout is confirmed, though webhook, tax/shipping, and inventory sync details are missing.',
        briefFieldValue: 'Stripe checkout',
      },
      {
        dimension: 'TIMELINE',
        perspective: 'PROJECT_MANAGER',
        exactQuote: 'next month',
        status: 'UNCLEAR',
        finding: '"Next month" is an imprecise target for an e-commerce build with Stripe and product filtering.',
        roadblockImpact: 'Without a fixed launch date and copy deadline, next-month delivery is at high risk.',
        briefFieldValue: 'To be confirmed',
      },
      {
        dimension: 'DONE_CRITERIA',
        perspective: 'PROJECT_MANAGER',
        exactQuote: 'Budget is around $4k-$6k',
        status: 'CONFIRMED',
        finding: 'Budget range is stated, but revision rounds and final sign-off owner are missing.',
        briefFieldValue: '$4k–$6k (sign-off & revisions To be confirmed)',
      },
    ],
    roadblockers: [
      {
        title: 'Platform Choice vs. $4k–$6k Budget & "Next Month" Timeline',
        severity: 'HIGH',
        blockedRoles: ['BACKEND', 'FRONTEND', 'PROJECT_MANAGER'],
        whyItStallsWork:
          'Custom Stripe checkout + staff price editing + product filters may exceed $4k–$6k unless built on a managed e-commerce platform.',
        unblockingQuestionId: 'q1',
      },
      {
        title: 'Founder Copy Still in Draft',
        severity: 'MEDIUM',
        blockedRoles: ['UI_UX', 'PROJECT_MANAGER'],
        whyItStallsWork:
          'Missing copy blocks final page layout and QA sign-off for next-month launch.',
        unblockingQuestionId: 'q2',
      },
    ],
    questions: [
      {
        id: 'q1',
        priority: 'P1',
        question: 'Are you open to Shopify/headless templates to fit the $4k–$6k budget and next-month launch, and how many SKUs do you have?',
        whyItMatters: 'Aligns e-commerce architecture with budget and staff price-editing needs.',
        perspectives: ['BACKEND', 'FRONTEND', 'ROADBLOCKER'],
        unlocksPhase: 'Architecture & Platform Selection',
      },
      {
        id: 'q2',
        priority: 'P1',
        question: 'What is the exact target launch date next month, and when will the founder deliver final copy?',
        whyItMatters: 'Establishes content freeze and launch critical path.',
        perspectives: ['PROJECT_MANAGER', 'UI_UX'],
        unlocksPhase: 'Schedule & Content Freeze',
      },
      {
        id: 'q3',
        priority: 'P2',
        question: 'Does Stripe checkout need shipping rate calculation, tax automation, or subscription/recurring coffee orders?',
        whyItMatters: 'Prevents hidden backend complexity during checkout implementation.',
        perspectives: ['BACKEND'],
        unlocksPhase: 'Checkout & Payments',
      },
    ],
    projectPlan: [
      {
        id: 't1',
        title: 'Review existing logo & product photography assets',
        phase: 'Phase 1: Discovery',
        perspectives: ['UI_UX'],
        status: 'READY',
        blockedByQuestionId: null,
      },
      {
        id: 't2',
        title: 'Design Home, Shop, About & Wholesale inquiry layouts',
        phase: 'Phase 1: Discovery',
        perspectives: ['UI_UX'],
        status: 'READY',
        blockedByQuestionId: null,
      },
      {
        id: 't3',
        title: 'Implement product filters & staff price-management admin',
        phase: 'Phase 2: Build',
        perspectives: ['FRONTEND', 'BACKEND'],
        status: 'BLOCKED',
        blockedByQuestionId: 'q1',
      },
      {
        id: 't4',
        title: 'Configure Stripe checkout, shipping & tax rules',
        phase: 'Phase 2: Build',
        perspectives: ['BACKEND'],
        status: 'BLOCKED',
        blockedByQuestionId: 'q3',
      },
    ],
    brief: {
      projectTitle: 'Specialty Coffee Roastery Storefront Redesign',
      summary: 'E-commerce storefront redesign with Home, Shop (filters), About, Wholesale form, and Stripe checkout.',
      deliverables: [
        { id: 'd1', label: 'Home page', confirmed: true, exactQuote: 'Home page' },
        { id: 'd2', label: 'Shop page with product filters', confirmed: true, exactQuote: 'Shop page with product filters' },
        { id: 'd3', label: 'About page', confirmed: true, exactQuote: 'About page' },
        { id: 'd4', label: 'Wholesale inquiry form', confirmed: true, exactQuote: 'Wholesale inquiry form' },
        { id: 'd5', label: 'Stripe checkout', confirmed: true, exactQuote: 'Stripe checkout' },
      ],
      timeline: 'To be confirmed ("next month")',
      budgetOrTier: '$4k-$6k',
      techStackOrConstraints: 'Stripe checkout; staff price editing (platform To be confirmed)',
      signOffOwner: 'To be confirmed',
    },
    vagueTerms: [
      { phrase: 'next month', reason: 'Exact launch date and content freeze milestone not specified.', perspective: 'PROJECT_MANAGER' },
      { phrase: 'easy for our staff to update prices', reason: 'CMS/e-commerce platform choice is open.', perspective: 'FRONTEND' },
    ],
  },
  'detailed-spec': {
    auditItems: [
      {
        dimension: 'DELIVERABLES',
        perspective: 'UI_UX',
        exactQuote: '6 marketing pages (Home, Pricing, Product, Security, About, Contact) in Next.js + Tailwind CSS, plus an MDX documentation section',
        status: 'CONFIRMED',
        finding: 'Exact page count, page names, tech stack, and MDX docs section are confirmed.',
        briefFieldValue: '6 marketing pages + MDX docs section (Next.js + Tailwind CSS)',
      },
      {
        dimension: 'CONTENT',
        perspective: 'UI_UX',
        exactQuote: 'Figma design system, brand guidelines, and final copy for all 6 pages are ready',
        status: 'CONFIRMED',
        finding: 'Design system, brand guidelines, and final copy are ready at kickoff.',
        briefFieldValue: 'Figma design system, brand guidelines & final copy ready',
      },
      {
        dimension: 'FEATURES',
        perspective: 'FRONTEND',
        exactQuote: 'Interactive pricing calculator, HubSpot lead capture form, WCAG AA accessibility, and smooth scroll animations',
        status: 'CONFIRMED',
        finding: 'All frontend interactive features and WCAG AA accessibility target are clearly specified.',
        briefFieldValue: 'Pricing calculator, HubSpot form, WCAG AA, scroll animations',
      },
      {
        dimension: 'CONSTRAINTS',
        perspective: 'BACKEND',
        exactQuote: 'Deploy to Vercel under our company account. No user login or database required for Phase 1.',
        status: 'CONFIRMED',
        finding: 'Hosting target and lack of auth/DB for Phase 1 are explicitly confirmed.',
        briefFieldValue: 'Vercel (client account); no auth/DB in Phase 1',
      },
      {
        dimension: 'TIMELINE',
        perspective: 'PROJECT_MANAGER',
        exactQuote: 'Kickoff May 5, staging review May 19, final launch June 2.',
        status: 'CONFIRMED',
        finding: 'All three key milestone dates are locked.',
        briefFieldValue: 'Kickoff May 5 · Staging May 19 · Launch June 2',
      },
      {
        dimension: 'DONE_CRITERIA',
        perspective: 'PROJECT_MANAGER',
        exactQuote: 'Includes 2 revision rounds. Final sign-off by Sarah Chen (VP Marketing).',
        status: 'CONFIRMED',
        finding: 'Revision cap and sign-off owner are explicitly defined.',
        briefFieldValue: '2 revision rounds · Sign-off: Sarah Chen (VP Marketing)',
      },
      {
        dimension: 'DESIGN',
        perspective: 'ROADBLOCKER',
        exactQuote: 'MDX documentation section',
        status: 'UNCLEAR',
        finding: 'Copy is confirmed for the 6 marketing pages, but initial MDX docs content and HubSpot form field/API credentials are not yet confirmed.',
        roadblockImpact: 'Need HubSpot portal/form IDs and sample MDX docs structure before staging review.',
        briefFieldValue: 'To be confirmed',
      },
    ],
    roadblockers: [
      {
        title: 'MDX Docs Content & HubSpot Credentials',
        severity: 'MEDIUM',
        blockedRoles: ['FRONTEND', 'BACKEND'],
        whyItStallsWork:
          'Marketing copy is ready, but MDX docs sample pages and HubSpot form API keys are needed to complete integration before May 19 staging.',
        unblockingQuestionId: 'q1',
      },
    ],
    questions: [
      {
        id: 'q1',
        priority: 'P2',
        question: 'Can you share the HubSpot form/portal IDs and sample MDX documentation pages before Week 2?',
        whyItMatters: 'Ensures lead capture and docs routing work cleanly for the May 19 staging review.',
        perspectives: ['FRONTEND', 'BACKEND', 'ROADBLOCKER'],
        unlocksPhase: 'HubSpot & Docs Integration',
      },
      {
        id: 'q2',
        priority: 'P3',
        question: 'Should the interactive pricing calculator support custom enterprise quote tiers or annual/monthly toggles only?',
        whyItMatters: 'Confirms exact calculator state logic before implementation.',
        perspectives: ['FRONTEND', 'UI_UX'],
        unlocksPhase: 'Pricing Calculator Build',
      },
    ],
    projectPlan: [
      {
        id: 't1',
        title: 'Scaffold Next.js + Tailwind CSS repo & Vercel preview pipeline',
        phase: 'Phase 1: Setup (May 5)',
        perspectives: ['FRONTEND', 'BACKEND'],
        status: 'READY',
        blockedByQuestionId: null,
      },
      {
        id: 't2',
        title: 'Build 6 marketing pages from Figma design system with WCAG AA',
        phase: 'Phase 2: Core Pages',
        perspectives: ['UI_UX', 'FRONTEND'],
        status: 'READY',
        blockedByQuestionId: null,
      },
      {
        id: 't3',
        title: 'Integrate HubSpot lead capture & MDX documentation section',
        phase: 'Phase 3: Integrations',
        perspectives: ['FRONTEND', 'BACKEND'],
        status: 'BLOCKED',
        blockedByQuestionId: 'q1',
      },
      {
        id: 't4',
        title: 'Staging review (May 19), 2 revision rounds & June 2 launch',
        phase: 'Phase 4: Sign-Off',
        perspectives: ['PROJECT_MANAGER'],
        status: 'READY',
        blockedByQuestionId: null,
      },
    ],
    brief: {
      projectTitle: 'B2B SaaS Marketing Site + Docs Portal',
      summary: '6-page Next.js + Tailwind marketing site with MDX docs, pricing calculator, and HubSpot form.',
      deliverables: [
        { id: 'd1', label: '6 marketing pages (Home, Pricing, Product, Security, About, Contact)', confirmed: true, exactQuote: '6 marketing pages (Home, Pricing, Product, Security, About, Contact)' },
        { id: 'd2', label: 'MDX documentation section', confirmed: true, exactQuote: 'MDX documentation section' },
        { id: 'd3', label: 'Interactive pricing calculator', confirmed: true, exactQuote: 'Interactive pricing calculator' },
        { id: 'd4', label: 'HubSpot lead capture form', confirmed: true, exactQuote: 'HubSpot lead capture form' },
      ],
      timeline: 'Kickoff May 5 · Staging May 19 · Launch June 2',
      budgetOrTier: 'To be confirmed',
      techStackOrConstraints: 'Next.js, Tailwind CSS, MDX, Vercel (no auth/DB in Phase 1)',
      signOffOwner: 'Sarah Chen (VP Marketing)',
    },
    vagueTerms: [],
  },
};
