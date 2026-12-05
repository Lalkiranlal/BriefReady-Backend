import type {
  AnalysisResponse,
  PerspectiveAuditItem,
  VagueTermHighlight,
} from '../types/brief.js';

export function isVerbatimQuote(rawRequest: string, quote: string | null | undefined): boolean {
  if (!quote) return false;
  const trimmed = quote.trim();
  if (trimmed.length === 0) return false;
  return rawRequest.toLowerCase().includes(trimmed.toLowerCase());
}

export function applyZeroAssumptionGuardrails(
  rawRequest: string,
  payload: Omit<AnalysisResponse, 'rawRequest' | 'readinessScore' | 'readinessLabel' | 'meta'>,
  meta: { model: string; mode: 'gemini' | 'demo' }
): AnalysisResponse {
  let downgradedCount = 0;

  const verifiedAuditItems: PerspectiveAuditItem[] = payload.auditItems.map((item) => {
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

  const verifiedDeliverables = payload.brief.deliverables.map((d) => {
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

  const verifiedVagueTerms: VagueTermHighlight[] = payload.vagueTerms.filter((v) =>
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
    readinessScore,
    readinessLabel,
    auditItems: verifiedAuditItems,
    roadblockers: payload.roadblockers,
    questions: payload.questions,
    projectPlan: payload.projectPlan,
    brief: {
      ...payload.brief,
      deliverables: verifiedDeliverables,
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
