import { createHash } from 'node:crypto';
import { Router } from 'express';
import { applyZeroAssumptionGuardrails } from '../lib/guardrails.js';
import {
  hasAnyConfiguredProvider,
  runWithMultiProviderFailover,
  type ProviderPreference,
} from '../lib/providers.js';
import { DEMO_ANALYSES, SAMPLE_PRESETS } from '../data/samples.js';
import type { AnalysisResponse, DomainPreset } from '../types/brief.js';

export const analyzeRouter = Router();

const DOMAIN_HINTS: Record<DomainPreset, string> = {
  AUTO: 'Automatically detect the freelance vertical from the client request.',
  SOFTWARE_WEB:
    'Lock domain to "Software & Web Development" with 4 specialist lenses (UI/UX Designer, Frontend Dev, Backend Dev, Project Manager) + Roadblocker Finder.',
  VIDEO_PRODUCTION:
    'Lock domain to "Video & Content Production" with 4 specialist lenses (Creative Director, Video Editor / Colorist, Sound & Motion Designer, Producer) + Roadblocker Finder.',
  GRAPHIC_BRAND:
    'Lock domain to "Graphic & Brand Design" with 4 specialist lenses (Brand Strategist, Visual Identity Designer, Print / Packaging Lead, Account Manager) + Roadblocker Finder.',
  COPYWRITING_MARKETING:
    'Lock domain to "Copywriting & Marketing" with 4 specialist lenses (Content Strategist, Conversion Copywriter, SEO / Channel Lead, Editorial PM) + Roadblocker Finder.',
  ARCHITECTURE_EVENTS:
    'Lock domain to "Architecture, Events & Custom Goods" with 4 specialist lenses (Concept / Spatial Designer, Materials & Sourcing Lead, Execution / Vendor Lead, Cost & Schedule PM) + Roadblocker Finder.',
};

const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_MAX_ENTRIES = 100;
const analysisCache = new Map<string, { expiresAt: number; data: AnalysisResponse }>();

function getCacheKey(
  rawRequest: string,
  domainMode: DomainPreset,
  customDomainHint: string,
  providerPreference: ProviderPreference
): string {
  return createHash('sha256')
    .update(`${domainMode}::${customDomainHint}::${providerPreference}::${rawRequest}`)
    .digest('hex');
}

function buildSystemInstruction(domainMode: DomainPreset, customDomainHint?: string): string {
  const trimmedHint = customDomainHint?.trim();
  const domainDirective =
    domainMode === 'AUTO' && trimmedHint
      ? `Lock domain to "${trimmedHint}" and choose 4 specialist lenses tailored to "${trimmedHint}" + Roadblocker Finder.`
      : DOMAIN_HINTS[domainMode];

  return `You are BriefReady's Adaptive Virtual Review Board. Evaluate any unstructured freelance client inquiry in ONE pass while strictly enforcing the Zero-Assumption Rule.

DOMAIN, ENGAGEMENT TYPE & ROLE DETECTION:
- ${domainDirective}
- Classify engagementType as:
  - FIXED_PROJECT: one-off deliverables or milestone project
  - RETAINER_ONGOING: recurring monthly/weekly work
  - HOURLY_ADVISORY: open-ended consulting or hourly support
- Populate activeLenses with EXACTLY 5 lenses: 4 domain-accurate specialist roles + 1 Roadblocker Finder (id: "ROADBLOCKER_FINDER", roleTitle: "Roadblocker Finder", shortTitle: "Roadblockers", isRoadblocker: true).
- Every auditItem, roadblocker, question, projectPlan task, and vagueTerm must reference valid IDs from activeLenses.

7 UNIVERSAL AUDIT DIMENSIONS (include at least 1 auditItem for EACH of the 7 dimensions):
1. DELIVERABLES — Quantity, pages/screens, video runtime & aspect ratios, word count, logo variations, physical units, or recurring cadence (e.g. "4 articles/month").
2. SCOPE — Functional or creative scope (what the deliverable or ongoing engagement must accomplish).
3. CLIENT_INPUTS — Client-supplied inputs & assets (copy, raw footage, brand guidelines, product photos, measurements, data access).
4. STYLE_DIRECTION — Concrete moodboards, reference links, or style guides vs. subjective adjectives.
5. TIMELINE — First-draft review date, feedback turnaround windows, recurring cadence, or hard launch/event deadlines vs. "ASAP".
6. CONSTRAINTS — Revision rounds, source-file handoff (.fig, .prproj, raw files, repo), commercial usage/licensing, budget/hourly rate caps.
7. DONE_CRITERIA — Final delivery format, resolution/specs, and final sign-off authority.

ZERO-ASSUMPTION RULE:
1. Never invent confirmed requirements, quantities, deadlines, budgets, or technical/creative specs.
2. Extract exactQuote FIRST as an exact verbatim substring from the client's raw request (copy characters verbatim, no "...").
3. Only mark status as CONFIRMED when exactQuote explicitly and unambiguously confirms that requirement.
4. Mark vague domain buzzwords ("modern", "cinematic", "make it pop", "catchy", "turnkey", "ASAP", "quickly") as UNCLEAR with briefFieldValue = "To be confirmed".
5. If not mentioned, set exactQuote to null, status to MISSING, and briefFieldValue = "To be confirmed".
6. For RETAINER_ONGOING or HOURLY_ADVISORY requests, if a dimension genuinely does not apply (e.g. a one-time final sign-off or fixed end date), set status to NOT_APPLICABLE, exactQuote to null, and briefFieldValue to "Not applicable".
7. Deduplicate clientQuestions (P1, P2, P3) tagged with originating lensIds.
8. Surface top 2-3 critical blockers in roadblockers linked to unblockingQuestionId.
9. Split projectPlan into READY tasks (strictly from CONFIRMED items) and BLOCKED tasks (linked to blockedByQuestionId).
10. Keep every finding, roadblockImpact, and whyItMatters concise (1 crisp sentence) for low-latency output.`;
}

analyzeRouter.post('/analyze', async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      rawRequest?: string;
      domainMode?: DomainPreset;
      customDomainHint?: string;
      providerPreference?: ProviderPreference;
      sampleId?: string;
      forceRefresh?: boolean;
    };

    const rawRequest = (body.rawRequest ?? '').trim();
    if (!rawRequest) {
      res.status(400).json({ error: 'Please paste a client request or upload a document to analyze.' });
      return;
    }

    const domainMode: DomainPreset = body.domainMode ?? 'AUTO';
    const customDomainHint = (body.customDomainHint ?? '').trim();
    const providerPreference: ProviderPreference = body.providerPreference ?? 'auto';
    const cacheKey = getCacheKey(rawRequest, domainMode, customDomainHint, providerPreference);

    if (!body.forceRefresh) {
      const cached = analysisCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.json({
          ...cached.data,
          meta: { ...cached.data.meta, cached: true },
        });
        return;
      }
    }

    if (!hasAnyConfiguredProvider()) {
      const matchedSample =
        (body.sampleId && DEMO_ANALYSES[body.sampleId] ? body.sampleId : null) ??
        SAMPLE_PRESETS.find((s) => s.text.trim() === rawRequest)?.id ??
        null;

      if (matchedSample && DEMO_ANALYSES[matchedSample]) {
        const verified = applyZeroAssumptionGuardrails(rawRequest, DEMO_ANALYSES[matchedSample], {
          model: 'Demo Mode',
          mode: 'demo',
        });
        res.json(verified);
        return;
      }

      res.status(503).json({
        error:
          'No AI provider keys configured in backend/.env. Add GEMINI_API_KEY and/or GROQ_API_KEY for live analysis.',
      });
      return;
    }

    const { parsed, model, provider } = await runWithMultiProviderFailover(
      providerPreference,
      buildSystemInstruction(domainMode, customDomainHint),
      rawRequest
    );

    const verified = applyZeroAssumptionGuardrails(
      rawRequest,
      parsed as unknown as Omit<
        AnalysisResponse,
        'rawRequest' | 'readinessScore' | 'readinessLabel' | 'meta'
      >,
      {
        model: `${provider}:${model}`,
        mode: 'gemini',
      }
    );

    if (analysisCache.size >= CACHE_MAX_ENTRIES) {
      const firstKey = analysisCache.keys().next().value;
      if (firstKey) analysisCache.delete(firstKey);
    }
    analysisCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: verified });

    res.json(verified);
  } catch (err) {
    console.error('Analyze API error:', err);
    const message = err instanceof Error ? err.message : 'Unexpected analysis error';
    res.status(500).json({ error: message });
  }
});
