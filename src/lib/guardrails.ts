import type {
  AnalysisResponse,
  AuditDimension,
  AuditStatus,
  ClientQuestion,
  DynamicRoleLens,
  PerspectiveAuditItem,
  ProjectTask,
  ReadinessBreakdown,
  ReadinessDimensionBreakdown,
  RoadblockerAlert,
  VagueTermHighlight,
} from '../types/brief.js';

const ALL_DIMENSIONS: AuditDimension[] = [
  'DELIVERABLES',
  'SCOPE',
  'CLIENT_INPUTS',
  'STYLE_DIRECTION',
  'TIMELINE',
  'BUDGET',
  'CONSTRAINTS',
  'DONE_CRITERIA',
];

const DIMENSION_WEIGHTS: Record<AuditDimension, number> = {
  SCOPE: 18,
  DELIVERABLES: 18,
  TIMELINE: 15,
  BUDGET: 15,
  CONSTRAINTS: 12,
  CLIENT_INPUTS: 10,
  STYLE_DIRECTION: 6,
  DONE_CRITERIA: 6,
};

function normalizeForQuote(s: string): string {
  return s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/-\r?\n\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function isVerbatimQuote(rawRequest: string, quote: string | null | undefined): boolean {
  if (!quote) return false;
  const cleanedQuote = quote.replace(/^[.…\s]+|[.…\s]+$/g, '');
  const normalizedQuote = normalizeForQuote(cleanedQuote);
  if (normalizedQuote.length === 0) return false;

  const normalizedSource = normalizeForQuote(rawRequest);
  if (normalizedSource.includes(normalizedQuote)) return true;

  // Fallback: strip punctuation/bullets for minor formatting diffs (e.g. colons, bullets, parens)
  const stripPunct = (s: string) => s.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const plainSource = stripPunct(normalizedSource);
  const plainQuote = stripPunct(normalizedQuote);
  if (plainQuote.length >= 4 && plainSource.includes(plainQuote)) return true;

  // Fallback: high-confidence ordered token overlap (>= 80% of 3+ words)
  const quoteWords = plainQuote.split(' ').filter((w) => w.length > 1);
  if (quoteWords.length >= 3) {
    let searchFrom = 0;
    let matched = 0;
    for (const word of quoteWords) {
      const idx = plainSource.indexOf(word, searchFrom);
      if (idx !== -1 && idx - searchFrom < 120) {
        matched += 1;
        searchFrom = idx + word.length;
      }
    }
    if (matched / quoteWords.length >= 0.8) return true;
  }

  return false;
}

function normalizeDimension(dim: string | undefined): AuditDimension {
  const upper = (dim ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  if (upper.includes('DELIVERABLE')) return 'DELIVERABLES';
  if (upper.includes('INPUT') || upper.includes('ASSET')) return 'CLIENT_INPUTS';
  if (upper.includes('STYLE') || upper.includes('DIRECTION') || upper.includes('DESIGN')) return 'STYLE_DIRECTION';
  if (upper.includes('TIMELINE') || upper.includes('SCHEDULE') || upper.includes('DEADLINE')) return 'TIMELINE';
  if (upper.includes('BUDGET') || upper.includes('PRICE') || upper.includes('COST') || upper.includes('RATE') || upper.includes('PAYMENT')) return 'BUDGET';
  if (upper.includes('CONSTRAINT') || upper.includes('REVISION') || upper.includes('FORMAT')) return 'CONSTRAINTS';
  if (upper.includes('DONE') || upper.includes('SIGNOFF') || upper.includes('HANDOFF')) return 'DONE_CRITERIA';
  return 'SCOPE';
}

function normalizeStatus(status: string | undefined): AuditStatus {
  const upper = (status ?? '').toUpperCase().replace(/[\s-]+/g, '_');
  if (upper === 'CONFIRMED') return 'CONFIRMED';
  if (upper === 'UNCLEAR' || upper === 'AMBIGUOUS' || upper === 'VAGUE') return 'UNCLEAR';
  if (upper === 'NOT_APPLICABLE' || upper === 'NA' || upper === 'N_A') return 'NOT_APPLICABLE';
  return 'MISSING';
}

export function applyZeroAssumptionGuardrails(
  rawRequest: string,
  payload: Partial<
    Omit<AnalysisResponse, 'rawRequest' | 'readinessScore' | 'readinessLabel' | 'meta'>
  >,
  meta: { model: string; mode: 'gemini' | 'demo' }
): AnalysisResponse {
  let downgradedCount = 0;

  const rawAny = payload as Record<string, unknown>;
  const activeLenses: DynamicRoleLens[] = Array.isArray(payload.activeLenses)
    ? payload.activeLenses
    : [];
  const validLensIds = new Set(activeLenses.map((l) => l.id));
  const fallbackLensId =
    activeLenses.find((l) => !l.isRoadblocker)?.id ?? activeLenses[0]?.id ?? 'ROADBLOCKER_FINDER';

  const normalizeLensId = (id: string | undefined): string => {
    if (id && validLensIds.has(id)) return id;
    if (id) {
      const lower = id.toLowerCase();
      const matched = activeLenses.find(
        (l) =>
          l.id.toLowerCase() === lower ||
          l.shortTitle.toLowerCase() === lower ||
          l.roleTitle.toLowerCase() === lower
      );
      if (matched) return matched.id;
    }
    return fallbackLensId;
  };

  const normalizeLensIds = (ids: string[] | undefined): string[] => {
    const arr = Array.isArray(ids) ? ids.map(normalizeLensId) : [];
    const deduped = Array.from(new Set(arr));
    return deduped.length > 0 ? deduped : [fallbackLensId];
  };

  const auditItemsInput = Array.isArray(payload.auditItems) ? payload.auditItems : [];
  const briefInput = payload.brief ?? {
    projectTitle: 'Untitled Client Brief',
    summary: 'To be confirmed',
    deliverables: [],
    timeline: 'To be confirmed',
    budgetOrTier: 'To be confirmed',
    constraintsOrFormats: 'To be confirmed',
    signOffOwner: 'To be confirmed',
  };
  const deliverablesInput = Array.isArray(briefInput.deliverables) ? briefInput.deliverables : [];
  const vagueTermsInput = Array.isArray(payload.vagueTerms) ? payload.vagueTerms : [];

  const verifiedAuditItems: PerspectiveAuditItem[] = auditItemsInput.map((item) => {
    const lensId = normalizeLensId(item.lensId);
    const dimension = normalizeDimension(item.dimension);
    const status = normalizeStatus(item.status);

    if (status === 'NOT_APPLICABLE') {
      return {
        ...item,
        dimension,
        status,
        lensId,
        exactQuote: null,
        briefFieldValue: item.briefFieldValue || 'Not applicable',
      };
    }

    if (status === 'MISSING') {
      return {
        ...item,
        dimension,
        status,
        lensId,
        exactQuote: null,
        briefFieldValue: 'To be confirmed',
      };
    }

    const quoteValid = isVerbatimQuote(rawRequest, item.exactQuote);
    if (!quoteValid) {
      downgradedCount += 1;
      return {
        ...item,
        dimension,
        lensId,
        exactQuote: null,
        status: 'MISSING',
        roadblockImpact:
          item.roadblockImpact ||
          'Cited evidence was not verbatim in the client request; locked until confirmed.',
        briefFieldValue: 'To be confirmed',
      };
    }

    if (status === 'UNCLEAR') {
      return {
        ...item,
        dimension,
        status,
        lensId,
        briefFieldValue: 'To be confirmed',
      };
    }

    return { ...item, dimension, status, lensId };
  });

  // Normalize roadblockers & questions (supporting alternate LLM keys like clientQuestions)
  const rawQuestionsInput = Array.isArray(payload.questions)
    ? payload.questions
    : Array.isArray(rawAny.clientQuestions)
      ? (rawAny.clientQuestions as ClientQuestion[])
      : [];

  const normalizedQuestions: ClientQuestion[] = rawQuestionsInput.map((q, idx) => ({
    ...q,
    id: (q.id || `q${idx + 1}`).toLowerCase(),
    priority: q.priority === 'P1' || q.priority === 'P2' || q.priority === 'P3' ? q.priority : 'P2',
    lensIds: normalizeLensIds(q.lensIds),
    unlocksPhase: q.unlocksPhase || 'Scope & Kickoff',
    whyItMatters: q.whyItMatters || 'Required to lock scope and avoid rework.',
  }));

  const normalizedRoadblockers: RoadblockerAlert[] = (
    Array.isArray(payload.roadblockers) ? payload.roadblockers : []
  ).map((r, idx) => ({
    ...r,
    severity: r.severity === 'HIGH' ? 'HIGH' : 'MEDIUM',
    blockedLensIds: normalizeLensIds(r.blockedLensIds),
    unblockingQuestionId: (r.unblockingQuestionId || `q${idx + 1}`).toLowerCase(),
  }));

  // Ensure every roadblocker's unblockingQuestionId exists in normalizedQuestions
  const questionIds = new Set(normalizedQuestions.map((q) => q.id));
  for (const blocker of normalizedRoadblockers) {
    if (blocker.unblockingQuestionId && !questionIds.has(blocker.unblockingQuestionId)) {
      questionIds.add(blocker.unblockingQuestionId);
      normalizedQuestions.push({
        id: blocker.unblockingQuestionId,
        priority: blocker.severity === 'HIGH' ? 'P1' : 'P2',
        question: `Can you clarify: ${blocker.title}?`,
        whyItMatters: blocker.whyItStallsWork,
        lensIds: blocker.blockedLensIds,
        unlocksPhase: 'Kickoff & Execution',
      });
    }
  }

  // If questions is still empty, synthesize questions from unresolved auditItems
  if (normalizedQuestions.length === 0) {
    const unresolved = verifiedAuditItems.filter(
      (item) => item.status === 'MISSING' || item.status === 'UNCLEAR'
    );
    unresolved.slice(0, 6).forEach((item, idx) => {
      const qId = `q${idx + 1}`;
      questionIds.add(qId);
      normalizedQuestions.push({
        id: qId,
        priority: item.dimension === 'DELIVERABLES' || item.dimension === 'SCOPE' || item.dimension === 'TIMELINE' ? 'P1' : 'P2',
        question: `Could you confirm ${item.dimension.toLowerCase().replace(/_/g, ' ')} details? (${item.finding})`,
        whyItMatters: item.roadblockImpact || 'Needed to finalize scope and delivery plan.',
        lensIds: [item.lensId],
        unlocksPhase: item.dimension === 'TIMELINE' ? 'Scheduling' : 'Execution',
      });
    });
  }

  // Normalize projectPlan (supporting alternate keys like tasks / plan)
  const rawPlanInput = Array.isArray(payload.projectPlan)
    ? payload.projectPlan
    : Array.isArray(rawAny.tasks)
      ? (rawAny.tasks as ProjectTask[])
      : Array.isArray(rawAny.plan)
        ? (rawAny.plan as ProjectTask[])
        : [];

  const normalizedPlan: ProjectTask[] = rawPlanInput.map((t, idx) => {
    const blockedId = t.blockedByQuestionId ? t.blockedByQuestionId.toLowerCase() : null;
    const validBlockedId = blockedId && questionIds.has(blockedId) ? blockedId : null;
    return {
      ...t,
      id: t.id || `t${idx + 1}`,
      lensIds: normalizeLensIds(t.lensIds),
      status: t.status === 'BLOCKED' && validBlockedId ? 'BLOCKED' : t.status === 'READY' ? 'READY' : validBlockedId ? 'BLOCKED' : 'READY',
      blockedByQuestionId: t.status === 'BLOCKED' ? validBlockedId : null,
    };
  });

  // Synthesize starter plan tasks if LLM returned an empty projectPlan
  if (normalizedPlan.length === 0) {
    const confirmedItems = verifiedAuditItems.filter((i) => i.status === 'CONFIRMED');
    if (confirmedItems.length > 0) {
      normalizedPlan.push({
        id: 't1',
        title: `Kick off confirmed scope (${confirmedItems[0].briefFieldValue})`,
        phase: 'Phase 1 · Confirmed Setup',
        lensIds: [confirmedItems[0].lensId],
        status: 'READY',
        blockedByQuestionId: null,
      });
    }
    normalizedQuestions.slice(0, 3).forEach((q, idx) => {
      normalizedPlan.push({
        id: `t${normalizedPlan.length + 1}`,
        title: `Finalize ${q.unlocksPhase.toLowerCase()} after client reply`,
        phase: `Phase ${idx + 2} · Clarification-Gated`,
        lensIds: q.lensIds,
        status: 'BLOCKED',
        blockedByQuestionId: q.id,
      });
    });
  }

  // Align EditableBrief fields with verifiedAuditItems
  const syncBriefField = (dim: AuditDimension, currentVal: string | undefined): string => {
    const dimItems = verifiedAuditItems.filter((i) => i.dimension === dim);
    const confirmed = dimItems.find(
      (i) => i.status === 'CONFIRMED' && i.briefFieldValue && i.briefFieldValue !== 'To be confirmed'
    );
    if (confirmed) {
      return !currentVal || currentVal === 'To be confirmed' ? confirmed.briefFieldValue : currentVal;
    }
    if (dimItems.length > 0 && dimItems.every((i) => i.status === 'NOT_APPLICABLE')) {
      return 'Not applicable';
    }
    if (dimItems.length > 0 && dimItems.every((i) => i.status === 'MISSING' || i.status === 'UNCLEAR')) {
      return 'To be confirmed';
    }
    return currentVal || 'To be confirmed';
  };

  const verifiedDeliverables = deliverablesInput.map((d) => {
    if (d.confirmed && !isVerbatimQuote(rawRequest, d.exactQuote)) {
      downgradedCount += 1;
      return {
        ...d,
        confirmed: false,
        exactQuote: null,
      };
    }
    return d;
  });

  const verifiedVagueTerms: VagueTermHighlight[] = vagueTermsInput.filter((v) =>
    isVerbatimQuote(rawRequest, v.phrase)
  );

  // Deterministic fallback scanner for high-signal ambiguous buzzwords/quantifiers
  const DETERMINISTIC_VAGUE_RULES: Array<{
    pattern: RegExp;
    reason: string;
    ignoreFollowing?: RegExp;
  }> = [
    {
      pattern: /\b(asap|as soon as possible|urgent|urgently|immediately)\b/gi,
      reason: 'Unbounded urgency without a concrete target date or milestone.',
    },
    {
      pattern: /\b(quickly|fast|rapidly|soon)\b/gi,
      reason: 'Subjective timeline term without an explicit deadline.',
      ignoreFollowing: /^\s*(load|loading|performance|turnaround\s*\(\d|\d)/i,
    },
    {
      pattern:
        /\b(modern|sleek|clean|minimalist|catchy|cinematic|professional|high[- ]quality|user[- ]friendly|seamless|scalable|turnkey)\b/gi,
      reason: 'Subjective quality adjective without concrete references or acceptance criteria.',
      ignoreFollowing: /^\s*(code|architecture|install|room|energy|slate)/i,
    },
    {
      pattern: /\b(make it pop|wow factor|next level|best in class)\b/gi,
      reason: 'Ambiguous creative direction; requires concrete visual/reference examples.',
    },
    {
      pattern: /\b(simple|basic|lightweight|easy)\b/gi,
      reason: 'Relative scope term that can hide unstated features or edge cases.',
      ignoreFollowing: /^\s*(auth|authentication|crud|plan|tier)/i,
    },
    {
      pattern: /\b(tbd|to be decided|flexible|negotiable|approx\.?|approximately|roughly|around)\b/gi,
      reason: 'Open-ended placeholder; confirm exact figure or constraint before quoting.',
      ignoreFollowing: /^\s*([$€£₹]?\s*\d+|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i,
    },
    {
      pattern: /\b(etc\.?|and more|and so on|a few|some|several)\b/gi,
      reason: 'Open-ended quantity that risks unbounded scope creep.',
    },
  ];

  const existingVagueLower = new Set(verifiedVagueTerms.map((v) => v.phrase.toLowerCase()));
  for (const rule of DETERMINISTIC_VAGUE_RULES) {
    let match: RegExpExecArray | null;
    while ((match = rule.pattern.exec(rawRequest)) !== null) {
      const phrase = match[0];
      const trailing = rawRequest.slice(match.index + phrase.length, match.index + phrase.length + 32);
      if (rule.ignoreFollowing && rule.ignoreFollowing.test(trailing)) {
        continue;
      }
      if (!existingVagueLower.has(phrase.toLowerCase())) {
        existingVagueLower.add(phrase.toLowerCase());
        verifiedVagueTerms.push({
          phrase,
          reason: rule.reason,
          lensId: fallbackLensId,
        });
      }
      if (verifiedVagueTerms.length >= 24) break;
    }
    if (verifiedVagueTerms.length >= 24) break;
  }

  const syncedBrief = {
    projectTitle: briefInput.projectTitle || 'Untitled Client Brief',
    summary: briefInput.summary || 'To be confirmed',
    deliverables: verifiedDeliverables,
    timeline: syncBriefField('TIMELINE', briefInput.timeline),
    budgetOrTier: syncBriefField('BUDGET', briefInput.budgetOrTier),
    constraintsOrFormats: syncBriefField('CONSTRAINTS', briefInput.constraintsOrFormats),
    signOffOwner: syncBriefField('DONE_CRITERIA', briefInput.signOffOwner),
  };

  const readiness = evaluateReadiness({
    rawRequest,
    items: verifiedAuditItems,
    roadblockers: normalizedRoadblockers,
    vagueTerms: verifiedVagueTerms,
    hasConfirmedDeliverable: verifiedDeliverables.some((d) => d.confirmed),
    brief: syncedBrief,
  });

  return {
    rawRequest,
    detectedDomain: payload.detectedDomain || 'General Freelance Project',
    engagementType: payload.engagementType || 'FIXED_PROJECT',
    isValidBrief: payload.isValidBrief !== false,
    nonBriefReason: payload.nonBriefReason || undefined,
    activeLenses,
    readinessScore: readiness.score,
    readinessLabel: readiness.label,
    readinessBreakdown: readiness.breakdown,
    auditItems: verifiedAuditItems,
    roadblockers: normalizedRoadblockers,
    questions: normalizedQuestions,
    projectPlan: normalizedPlan,
    brief: syncedBrief,
    vagueTerms: verifiedVagueTerms,
    meta: {
      model: meta.model,
      mode: meta.mode,
      guardrailsDowngradedCount: downgradedCount,
    },
  };
}

function statusPoints(status: AuditStatus): number {
  if (status === 'CONFIRMED') return 100;
  if (status === 'UNCLEAR') return 35;
  return 0;
}

function detectDeterministicDimensionFloor(
  rawRequest: string,
  brief?: {
    timeline?: string;
    budgetOrTier?: string;
    constraintsOrFormats?: string;
    signOffOwner?: string;
  }
): Partial<Record<AuditDimension, number>> {
  const floors: Partial<Record<AuditDimension, number>> = {};

  const hasBudgetSignal =
    /([$€£₹]\s*\d+[\d,.]*\s*k?|\b\d+[\d,.]*\s*k?\s*(usd|eur|gbp|inr|rs|aed|cad|aud|sgd|jpy)\b|\b(usd|eur|gbp|inr|aed|cad|aud|sgd)\s*\d+[\d,.]*\s*k?\b|\b(budget|retainer|rate|fee)\s*(is|of|:)?\s*[$€£₹]?\s*\d+[\d,.]*\s*k?\b|\b\d+\s*\/\s*(hr|hour|mo|month|week)\b)/i.test(
      rawRequest
    );
  if (hasBudgetSignal) floors.BUDGET = 65;

  const hasTimelineSignal =
    /(\b\d+\s*(day|days|week|weeks|month|months|hrs?|hours)\b|\b20\d{2}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b|\bby\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|next\s+week|next\s+month|end\s+of\s+(week|month))\b|\b(this\s+weekend|next\s+month|next\s+week)\b|\bq[1-4]\s*20\d{2}\b|\bday\s*1\b)/i.test(
      rawRequest
    );
  if (hasTimelineSignal) floors.TIMELINE = 65;

  const hasDeliverableSignal =
    /(\b\d+\s+(page|pages|screen|screens|banner|banners|video|videos|reel|reels|article|articles|post|posts|logo|logos|revision|revisions|version|versions|episode|episodes|slide|slides)\b|\b(landing\s+page|mobile\s+app|web\s+app|ad-blocker\s+app|pitch\s+deck|3d\s+model|floor\s+plan|brand\s+guidelines|podcast\s+episode|wedding\s+shoot|social\s+media\s+kit|deliverables)\b)/i.test(
      rawRequest
    );
  if (hasDeliverableSignal) floors.DELIVERABLES = 65;

  const hasFormatSignal =
    /(\.(png|pdf|jpg|jpeg|svg|fig|mp4|mov|docx|csv|md|zip|glb|gltf|txt|swift|kt|dart)\b|\b(png|pdf|svg|figma|4k|1080p|dpi|cmyk|rgb|ios|android|wcag|gdpr|nda|wordpress|shopify|react|next\.js|flutter|kotlin|swift|typescript)\b|\b\d+\s+(round|rounds)\s+of\s+revisions?\b)/i.test(
      rawRequest
    );
  if (hasFormatSignal) floors.CONSTRAINTS = 50;

  // Cross-check verified non-placeholder brief fields against rawRequest
  const isVerifiedField = (val?: string) =>
    Boolean(
      val &&
        val !== 'To be confirmed' &&
        val !== 'Not applicable' &&
        isVerbatimQuote(rawRequest, val)
    );
  if (isVerifiedField(brief?.timeline)) floors.TIMELINE = Math.max(floors.TIMELINE ?? 0, 75);
  if (isVerifiedField(brief?.budgetOrTier)) floors.BUDGET = Math.max(floors.BUDGET ?? 0, 75);
  if (isVerifiedField(brief?.constraintsOrFormats))
    floors.CONSTRAINTS = Math.max(floors.CONSTRAINTS ?? 0, 75);
  if (isVerifiedField(brief?.signOffOwner))
    floors.DONE_CRITERIA = Math.max(floors.DONE_CRITERIA ?? 0, 75);

  return floors;
}

export function evaluateReadiness(params: {
  rawRequest?: string;
  items: PerspectiveAuditItem[];
  roadblockers?: RoadblockerAlert[];
  vagueTerms?: VagueTermHighlight[];
  vagueTermsCount?: number;
  hasConfirmedDeliverable?: boolean;
  brief?: {
    timeline?: string;
    budgetOrTier?: string;
    constraintsOrFormats?: string;
    signOffOwner?: string;
  };
}): {
  score: number;
  label: AnalysisResponse['readinessLabel'];
  breakdown: ReadinessBreakdown;
} {
  const {
    rawRequest = '',
    items,
    roadblockers = [],
    vagueTerms = [],
    vagueTermsCount,
    hasConfirmedDeliverable = false,
    brief,
  } = params;

  const floors = rawRequest ? detectDeterministicDimensionFloor(rawRequest, brief) : {};

  const grouped = new Map<AuditDimension, AuditStatus[]>();
  for (const item of items) {
    const list = grouped.get(item.dimension) ?? [];
    list.push(item.status);
    grouped.set(item.dimension, list);
  }

  let weightedSum = 0;
  let totalApplicableWeight = 0;
  const dimensionBreakdowns: ReadinessDimensionBreakdown[] = [];
  const statusByDim = new Map<AuditDimension, AuditStatus>();

  for (const dim of ALL_DIMENSIONS) {
    const statuses = grouped.get(dim) ?? [];
    if (statuses.length > 0 && statuses.every((s) => s === 'NOT_APPLICABLE')) {
      dimensionBreakdowns.push({
        dimension: dim,
        weight: 0,
        score: 0,
        status: 'NOT_APPLICABLE',
        pointsEarned: 0,
      });
      statusByDim.set(dim, 'NOT_APPLICABLE');
      continue;
    }

    const applicableStatuses = statuses.filter((s) => s !== 'NOT_APPLICABLE');
    let dimScore = 0;
    if (applicableStatuses.length > 0) {
      const sum = applicableStatuses.reduce((acc, s) => acc + statusPoints(s), 0);
      dimScore = sum / applicableStatuses.length;
    }

    if (dim === 'DELIVERABLES' && dimScore === 0 && hasConfirmedDeliverable) {
      dimScore = 50;
    }

    const floor = floors[dim];
    if (floor !== undefined && dimScore < floor) {
      dimScore = floor;
    }

    const derivedStatus: AuditStatus =
      dimScore >= 75 ? 'CONFIRMED' : dimScore > 0 ? 'UNCLEAR' : 'MISSING';
    statusByDim.set(dim, derivedStatus);

    const weight = DIMENSION_WEIGHTS[dim];
    const roundedDimScore = Math.round(dimScore);
    weightedSum += roundedDimScore * weight;
    totalApplicableWeight += weight;

    dimensionBreakdowns.push({
      dimension: dim,
      weight,
      score: roundedDimScore,
      status: derivedStatus,
      pointsEarned: Math.round((roundedDimScore * weight) / 100),
    });
  }

  if (totalApplicableWeight === 0) {
    return {
      score: 0,
      label: 'High Risk — Do Not Start',
      breakdown: {
        dimensions: dimensionBreakdowns,
        highBlockerPenalty: 0,
        vagueTermPenalty: 0,
        missingGates: ['No applicable scope dimensions found'],
        rawWeightedScore: 0,
      },
    };
  }

  const rawWeightedScore = Math.round(weightedSum / totalApplicableWeight);
  const highBlockers = roadblockers.filter((b) => b.severity === 'HIGH').length;
  const highBlockerPenalty = Math.min(15, highBlockers * 5);

  // Avoid double-jeopardy: only penalize vague terms when their related dimension isn't already CONFIRMED,
  // and cap total vagueness penalty at 6% so well-specified briefs with benign adjectives aren't dragged down.
  const uncompensatedVagueCount =
    vagueTerms.length > 0
      ? vagueTerms.filter((v) => {
          const p = v.phrase.toLowerCase();
          if (/\b(asap|urgent|quickly|fast|soon)\b/.test(p)) {
            return statusByDim.get('TIMELINE') !== 'CONFIRMED';
          }
          if (/\b(approx|approximately|roughly|around|flexible|negotiable|tbd)\b/.test(p)) {
            return statusByDim.get('BUDGET') !== 'CONFIRMED';
          }
          if (/\b(modern|sleek|clean|minimalist|cinematic|catchy|pop)\b/.test(p)) {
            return statusByDim.get('STYLE_DIRECTION') !== 'CONFIRMED';
          }
          return true;
        }).length
      : vagueTermsCount ?? 0;

  const vagueTermPenalty = Math.min(6, uncompensatedVagueCount);

  let score = Math.max(0, rawWeightedScore - highBlockerPenalty - vagueTermPenalty);

  // PM Mandatory Go/No-Go Gates for "Ready to Quote"
  const missingGates: string[] = [];
  if (highBlockers > 0) {
    missingGates.push(`${highBlockers} unresolved HIGH roadblocker${highBlockers > 1 ? 's' : ''}`);
    score = Math.min(74, score);
  }
  if (statusByDim.get('SCOPE') === 'MISSING') {
    missingGates.push('Scope is missing');
  }
  if (statusByDim.get('DELIVERABLES') === 'MISSING') {
    missingGates.push('Deliverables are missing');
  }
  if (statusByDim.get('TIMELINE') === 'MISSING' && statusByDim.get('BUDGET') === 'MISSING') {
    missingGates.push('Both Timeline and Budget are missing');
  }

  const label: AnalysisResponse['readinessLabel'] =
    score >= 75 && missingGates.length === 0
      ? 'Ready to Quote'
      : score >= 40
        ? 'Needs Clarification'
        : 'High Risk — Do Not Start';

  return {
    score,
    label,
    breakdown: {
      dimensions: dimensionBreakdowns,
      highBlockerPenalty,
      vagueTermPenalty,
      missingGates,
      rawWeightedScore,
    },
  };
}

export function calculateReadinessScore(
  items: PerspectiveAuditItem[],
  roadblockers: RoadblockerAlert[] = [],
  hasConfirmedDeliverable = false
): number {
  return evaluateReadiness({ items, roadblockers, hasConfirmedDeliverable }).score;
}
