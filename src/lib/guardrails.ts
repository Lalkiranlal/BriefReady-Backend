import type {
  AnalysisResponse,
  AuditDimension,
  AuditStatus,
  PerspectiveAuditItem,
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
  return normalizeForQuote(rawRequest).includes(normalizedQuote);
}

export function applyZeroAssumptionGuardrails(
  rawRequest: string,
  payload: Partial<
    Omit<AnalysisResponse, 'rawRequest' | 'readinessScore' | 'readinessLabel' | 'meta'>
  >,
  meta: { model: string; mode: 'gemini' | 'demo' }
): AnalysisResponse {
  let downgradedCount = 0;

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
    if (item.status === 'NOT_APPLICABLE') {
      return {
        ...item,
        exactQuote: null,
        briefFieldValue: item.briefFieldValue || 'Not applicable',
      };
    }

    if (item.status === 'MISSING') {
      return {
        ...item,
        exactQuote: null,
        briefFieldValue: 'To be confirmed',
      };
    }

    const quoteValid = isVerbatimQuote(rawRequest, item.exactQuote);
    if (!quoteValid) {
      downgradedCount += 1;
      return {
        ...item,
        exactQuote: null,
        status: 'MISSING',
        roadblockImpact:
          item.roadblockImpact ||
          'Cited evidence was not verbatim in the client request; locked until confirmed.',
        briefFieldValue: 'To be confirmed',
      };
    }

    if (item.status === 'UNCLEAR') {
      return {
        ...item,
        briefFieldValue: 'To be confirmed',
      };
    }

    return item;
  });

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
    activeLenses: Array.isArray(payload.activeLenses) ? payload.activeLenses : [],
    readinessScore,
    readinessLabel,
    auditItems: verifiedAuditItems,
    roadblockers: Array.isArray(payload.roadblockers) ? payload.roadblockers : [],
    questions: Array.isArray(payload.questions) ? payload.questions : [],
    projectPlan: Array.isArray(payload.projectPlan) ? payload.projectPlan : [],
    brief: {
      projectTitle: briefInput.projectTitle || 'Untitled Client Brief',
      summary: briefInput.summary || 'To be confirmed',
      deliverables: verifiedDeliverables,
      timeline: briefInput.timeline || 'To be confirmed',
      budgetOrTier: briefInput.budgetOrTier || 'To be confirmed',
      constraintsOrFormats: briefInput.constraintsOrFormats || 'To be confirmed',
      signOffOwner: briefInput.signOffOwner || 'To be confirmed',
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
