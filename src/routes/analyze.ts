import { Router } from 'express';
import { GoogleGenAI } from '@google/genai';
import { ANALYSIS_RESPONSE_SCHEMA } from '../lib/schema.js';
import { applyZeroAssumptionGuardrails } from '../lib/guardrails.js';
import { DEMO_ANALYSES, SAMPLE_PRESETS } from '../data/samples.js';
import type { RolePerspective } from '../types/brief.js';

export const analyzeRouter = Router();

const ALL_ROLES: RolePerspective[] = [
  'UI_UX',
  'FRONTEND',
  'BACKEND',
  'PROJECT_MANAGER',
  'ROADBLOCKER',
];

function buildSystemInstruction(activeRoles: RolePerspective[]): string {
  const roleDescriptions: Record<RolePerspective, string> = {
    UI_UX:
      'UI_UX (UI/UX Designer): Audit page count, user flows, responsiveness, brand assets, copy/imagery ownership, design references.',
    FRONTEND:
      'FRONTEND (Frontend Developer): Audit interactive states, animations, browser/device targets, accessibility, CMS vs. static content.',
    BACKEND:
      'BACKEND (Backend Developer): Audit authentication, database needs, third-party APIs, form handling, hosting, security/compliance.',
    PROJECT_MANAGER:
      'PROJECT_MANAGER (Project Manager): Audit hard deadlines, milestones, budget/tier constraints, revision rounds, approval & definition of done.',
    ROADBLOCKER:
      'ROADBLOCKER (Problem Solver & Roadblocker Finder): Surface contradictions, critical-path bottlenecks, scope-creep traps, and missing prerequisites that stall work.',
  };

  const activeList = activeRoles.map((r) => `- ${roleDescriptions[r]}`).join('\n');

  return `You are BriefReady's Virtual Review Board. Evaluate the unstructured client request in ONE pass simultaneously through the active specialized lenses below, while strictly enforcing the Zero-Assumption Rule.

ACTIVE TEAM LENSES:
${activeList}

ZERO-ASSUMPTION RULE:
1. Never invent confirmed requirements, page counts, deadlines, budgets, or tech choices.
2. For every auditItem, extract exactQuote FIRST as a verbatim substring from the client's raw request.
3. Only mark status as CONFIRMED when the exactQuote explicitly and unambiguously confirms that requirement.
4. Mark vague terms ("modern", "clean", "quickly", "ASAP", "simple", "maybe") as UNCLEAR and set briefFieldValue to "To be confirmed".
5. If a requirement is not mentioned, set exactQuote to null, status to MISSING, and briefFieldValue to "To be confirmed".
6. Cover all 7 dimensions (DELIVERABLES, FEATURES, CONTENT, DESIGN, TIMELINE, CONSTRAINTS, DONE_CRITERIA) across the active roles.
7. Deduplicate client questions: merge overlapping concerns into one prioritized list (P1 Blocker, P2 Core, P3 Polish) tagged with all originating perspectives.
8. Surface the top 2-3 critical blockers in roadblockers, linking each to its unblockingQuestionId.
9. Split projectPlan into READY tasks (strictly from CONFIRMED items) and BLOCKED tasks (linked to blockedByQuestionId).`;
}

analyzeRouter.post('/analyze', async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      rawRequest?: string;
      activeRoles?: RolePerspective[];
      sampleId?: string;
    };

    const rawRequest = (body.rawRequest ?? '').trim();
    if (!rawRequest) {
      res.status(400).json({ error: 'Please paste a client request to analyze.' });
      return;
    }

    const activeRoles: RolePerspective[] =
      Array.isArray(body.activeRoles) && body.activeRoles.length > 0
        ? body.activeRoles
        : ALL_ROLES;

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash';

    if (!apiKey) {
      const matchedSample =
        (body.sampleId && DEMO_ANALYSES[body.sampleId] ? body.sampleId : null) ??
        SAMPLE_PRESETS.find((s) => s.text.trim() === rawRequest)?.id ??
        null;

      if (matchedSample && DEMO_ANALYSES[matchedSample]) {
        const verified = applyZeroAssumptionGuardrails(rawRequest, DEMO_ANALYSES[matchedSample], {
          model: `${model} (Demo)`,
          mode: 'demo',
        });
        res.json(verified);
        return;
      }

      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in backend/.env. Add GEMINI_API_KEY for live analysis, or load one of the 3 sample presets to test in Demo Mode.',
      });
      return;
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: `Analyze this client request:\n\n"""\n${rawRequest}\n"""`,
      config: {
        systemInstruction: buildSystemInstruction(activeRoles),
        responseMimeType: 'application/json',
        responseSchema: ANALYSIS_RESPONSE_SCHEMA,
        temperature: 0.1,
      },
    });

    const text = response.text;
    if (!text) {
      res.status(502).json({ error: 'Empty response from Gemini.' });
      return;
    }

    const parsed = JSON.parse(text);
    const verified = applyZeroAssumptionGuardrails(rawRequest, parsed, {
      model,
      mode: 'gemini',
    });

    res.json(verified);
  } catch (err) {
    console.error('Analyze API error:', err);
    const message = err instanceof Error ? err.message : 'Unexpected analysis error';
    res.status(500).json({ error: message });
  }
});
