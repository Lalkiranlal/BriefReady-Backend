import type {
  AnalysisResponse,
  AuditDimension,
  AuditStatus,
  ClientQuestion,
  DynamicRoleLens,
  PerspectiveAuditItem,
  ProjectTask,
  RoadblockerAlert,
  VagueTermHighlight,
} from '../types/brief.js';

const ALL_DIMENSIONS: AuditDimension[] = [
  'DELIVERABLES',
  'SCOPE',
  'CLIENT_INPUTS',
  'STYLE_DIRECTION',
  'TIMELINE',
  'CONSTRAINTS',
  'DONE_CRITERIA',
];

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
  if (upper.includes('CONSTRAINT') || upper.includes('BUDGET') || upper.includes('REVISION')) return 'CONSTRAINTS';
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
  const DETERMINISTIC_VAGUE_RULES: Array<{ pattern: RegExp; reason: string }> = [
    { pattern: /\b(asap|as soon as possible|urgent|urgently|immediately)\b/gi, reason: 'Unbounded urgency without a concrete target date or milestone.' },
    { pattern: /\b(quickly|fast|rapidly|soon)\b/gi, reason: 'Subjective timeline term without an explicit deadline.' },
    { pattern: /\b(modern|sleek|clean|minimalist|catchy|cinematic|professional|high[- ]quality|user[- ]friendly|seamless|scalable|turnkey)\b/gi, reason: 'Subjective quality adjective without concrete references or acceptance criteria.' },
    { pattern: /\b(make it pop|wow factor|next level|best in class)\b/gi, reason: 'Ambiguous creative direction; requires concrete visual/reference examples.' },
    { pattern: /\b(simple|basic|lightweight|easy)\b/gi, reason: 'Relative scope term that can hide unstated features or edge cases.' },
    { pattern: /\b(tbd|to be decided|flexible|negotiable|approx\.?|approximately|roughly|around)\b/gi, reason: 'Open-ended placeholder; confirm exact figure or constraint before quoting.' },
    { pattern: /\b(etc\.?|and more|and so on|a few|some|several)\b/gi, reason: 'Open-ended quantity that risks unbounded scope creep.' },
  ];

  const existingVagueLower = new Set(verifiedVagueTerms.map((v) => v.phrase.toLowerCase()));
  for (const rule of DETERMINISTIC_VAGUE_RULES) {
    let match: RegExpExecArray | null;
    while ((match = rule.pattern.exec(rawRequest)) !== null) {
      const phrase = match[0];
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

  const readinessScore = calculateReadinessScore(verifiedAuditItems);
  const readinessLabel =
    readinessScore >= 75
      ? 'Ready to Quote'
      : readinessScore >= 40
        ? 'Needs Clarification'
        : 'High Risk — Do Not Start';

  return {
    rawRequest,
    detectedDomain: payload.detectedDomain || 'General Freelance Project',
    engagementType: payload.engagementType || 'FIXED_PROJECT',
    activeLenses,
    readinessScore,
    readinessLabel,
    auditItems: verifiedAuditItems,
    roadblockers: normalizedRoadblockers,
    questions: normalizedQuestions,
    projectPlan: normalizedPlan,
    brief: {
      projectTitle: briefInput.projectTitle || 'Untitled Client Brief',
      summary: briefInput.summary || 'To be confirmed',
      deliverables: verifiedDeliverables,
      timeline: syncBriefField('TIMELINE', briefInput.timeline),
      budgetOrTier: briefInput.budgetOrTier || 'To be confirmed',
      constraintsOrFormats: syncBriefField('CONSTRAINTS', briefInput.constraintsOrFormats),
      signOffOwner: syncBriefField('DONE_CRITERIA', briefInput.signOffOwner),
    },
    vagueTerms: verifiedVagueTerms,
    meta: {
      model: meta.model,
      mode: meta.mode,
      guardrailsDowngradedCount: downgradedCount,
    },
  };
}

const STATUS_PRIORITY: Record<AuditStatus, number> = {
  CONFIRMED: 3,
  UNCLEAR: 2,
  MISSING: 1,
  NOT_APPLICABLE: 0,
};

export function calculateReadinessScore(items: PerspectiveAuditItem[]): number {
  if (items.length === 0) return 0;

  const bestByDimension = new Map<AuditDimension, AuditStatus>();
  for (const item of items) {
    const current = bestByDimension.get(item.dimension);
    if (!current || STATUS_PRIORITY[item.status] > STATUS_PRIORITY[current]) {
      bestByDimension.set(item.dimension, item.status);
    }
  }

  let total = 0;
  let applicableCount = 0;

  for (const dim of ALL_DIMENSIONS) {
    const status = bestByDimension.get(dim);
    if (!status || status === 'NOT_APPLICABLE') continue;
    applicableCount += 1;
    if (status === 'CONFIRMED') total += 100;
    else if (status === 'UNCLEAR') total += 35;
  }

  if (applicableCount === 0) return 0;
  return Math.round(total / applicableCount);
}
