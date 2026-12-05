import type {
  AnalysisResponse,
  PerspectiveAuditItem,
  VagueTermHighlight,
} from '../types/brief.js';

export function isVerbatimQuote(rawRequest: string, quote: string | null | undefined): boolean {
  if (!quote) return false;
  const normalize = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  const normalizedQuote = normalize(quote);
  if (normalizedQuote.length === 0) return false;
  return normalize(rawRequest).includes(normalizedQuote);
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

export function calculateReadinessScore(items: PerspectiveAuditItem[]): number {
  if (items.length === 0) return 0;
  const total = items.reduce((acc, item) => {
    if (item.status === 'CONFIRMED') return acc + 100;
    if (item.status === 'UNCLEAR') return acc + 35;
    return acc;
  }, 0);
  return Math.round(total / items.length);
}
