import { createHash } from 'node:crypto';
import { Type, type Schema } from '@google/genai';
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

DOMAIN, ENGAGEMENT TYPE & BRIEF VALIDITY:
- ${domainDirective}
- Check if the input text actually relates to any deliverable, service, or project brief. Set isValidBrief = true if it does; set isValidBrief = false and nonBriefReason = a short friendly description (e.g. "a personal resume", "an unrelated essay", "a restaurant menu") if it clearly does not describe any project or deliverable work.
- Classify engagementType as:
  - FIXED_PROJECT: one-off deliverables or milestone project
  - RETAINER_ONGOING: recurring monthly/weekly work
  - HOURLY_ADVISORY: open-ended consulting or hourly support
- Populate activeLenses with EXACTLY 5 lenses: 4 domain-accurate specialist roles + 1 Roadblocker Finder (id: "ROADBLOCKER_FINDER", roleTitle: "Roadblocker Finder", shortTitle: "Roadblockers", isRoadblocker: true).
- Every auditItem, roadblocker, question, projectPlan task, and vagueTerm must reference valid IDs from activeLenses.

8 UNIVERSAL AUDIT DIMENSIONS (include at least 1 auditItem for EACH of the 8 dimensions):
1. DELIVERABLES — Quantity, pages/screens, video runtime & aspect ratios, word count, logo variations, physical units, or recurring cadence (e.g. "4 articles/month").
2. SCOPE — Functional or creative scope (what the deliverable or ongoing engagement must accomplish).
3. CLIENT_INPUTS — Client-supplied inputs & assets (copy, raw footage, brand guidelines, product photos, measurements, data access).
4. STYLE_DIRECTION — Concrete moodboards, reference links, or style guides vs. subjective adjectives.
5. TIMELINE — First-draft review date, feedback turnaround windows, recurring cadence, or hard launch/event deadlines vs. "ASAP".
6. BUDGET — Stated budget, hourly/retainer rate, pricing tier, or payment terms.
7. CONSTRAINTS — Revision rounds, source-file handoff (.fig, .prproj, raw files, repo), commercial usage/licensing, technical constraints.
8. DONE_CRITERIA — Final delivery format, resolution/specs, and final sign-off authority.

ZERO-ASSUMPTION RULE:
1. Never invent confirmed requirements, quantities, deadlines, budgets, or technical/creative specs.
2. Extract exactQuote FIRST as an exact verbatim substring from the client's raw request (copy characters verbatim, no "...").
3. Only mark status as CONFIRMED when exactQuote explicitly and unambiguously confirms that requirement.
4. Mark vague domain buzzwords ("modern", "cinematic", "make it pop", "catchy", "turnkey", "ASAP", "quickly") and contradictions/impossible asks/risky assumptions as UNCLEAR with a concise exactQuote (3-12 words) and briefFieldValue = "To be confirmed". Also list specific vague words in vagueTerms.
5. If not mentioned, set exactQuote to null, status to MISSING, and briefFieldValue = "To be confirmed".
6. For RETAINER_ONGOING or HOURLY_ADVISORY requests, if a dimension genuinely does not apply (e.g. a one-time final sign-off or fixed end date), set status to NOT_APPLICABLE, exactQuote to null, and briefFieldValue to "Not applicable".
7. Deduplicate questions (P1, P2, P3) tagged with originating lensIds (from activeLenses[].id).
8. Surface top 2-3 critical blockers in roadblockers, each linked to an existing question id in questions via unblockingQuestionId (e.g. "q1").
9. Split projectPlan into READY tasks (strictly from CONFIRMED items) and BLOCKED tasks (linked to blockedByQuestionId from questions).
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

const CHAT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  propertyOrdering: ['reply', 'shouldReanalyze', 'reanalyzeMode'],
  required: ['reply', 'shouldReanalyze', 'reanalyzeMode'],
  properties: {
    reply: {
      type: Type.STRING,
      description:
        'Warm, friendly, emoji-expressive reply as BriefReady Virtual Review Board bot, grounded strictly in the client brief and Zero-Assumption Rule.',
    },
    shouldReanalyze: {
      type: Type.BOOLEAN,
      description:
        'True if the user provided new project facts OR explicitly asked to re-evaluate / recheck the brief with the chat.',
    },
    reanalyzeMode: {
      type: Type.STRING,
      enum: ['none', 'append', 'full_chat'],
      description:
        '"full_chat" if the user asks to re-evaluate/recheck the whole brief using the chat; "append" if the user added new project facts in this message; "none" otherwise.',
    },
  },
};

const CHAT_JSON_HINT = `Return ONLY valid JSON:
{
  "reply": "string",
  "shouldReanalyze": false,
  "reanalyzeMode": "none"
}`;

analyzeRouter.post('/chat', async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      message?: string;
      rawRequest?: string;
      uploadedFiles?: Array<{ filename: string; ext: string; charCount: number }>;
      blockerNotes?: Record<string, string>;
      pastSessionsContext?: Array<{
        title: string;
        domain: string;
        readinessScore: number;
        constraints?: string;
      }>;
      analysis?: Partial<AnalysisResponse> | null;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      providerPreference?: ProviderPreference;
    };

    const message = (body.message ?? '').trim();
    if (!message) {
      res.status(400).json({ error: 'Message is required.' });
      return;
    }

    const rawRequest = (body.rawRequest ?? '').trim();
    const providerPreference: ProviderPreference = body.providerPreference ?? 'auto';
    const recentHistory = (body.history ?? []).slice(-8);

    if (!hasAnyConfiguredProvider()) {
      const hasBrief = Boolean(rawRequest);
      res.json({
        reply: hasBrief
          ? '📝 Demo Mode: I noted your message! Add an AI provider key in `backend/.env` for live Q&A, or edit the brief directly. ✨'
          : '👋 Hey there! Paste a client inquiry or upload a `.docx`, `.pdf`, `.md`, or `.csv` file, then click **Run Review** — or ask me anything about scoping! 💡',
        shouldReanalyze: false,
        reanalyzeMode: 'none',
        model: 'Demo Mode',
      });
      return;
    }

    const analysisSummary = body.analysis
      ? `Current Audit Summary:
- Domain: ${body.analysis.detectedDomain ?? 'Unknown'}
- Valid Freelance Brief: ${body.analysis.isValidBrief === false ? `NO (${body.analysis.nonBriefReason ?? 'does not look like a client brief'})` : 'Yes'}
- Readiness: ${body.analysis.readinessScore ?? 0}% (${body.analysis.readinessLabel ?? 'N/A'})
- Roadblockers: ${(body.analysis.roadblockers ?? []).map((r) => r.title).join('; ') || 'None'}
- Open Questions: ${(body.analysis.questions ?? []).map((q) => `[${q.priority}] ${q.question}`).join(' | ') || 'None'}`
      : 'No audit has been run yet.';

    const filesText =
      Array.isArray(body.uploadedFiles) && body.uploadedFiles.length > 0
        ? body.uploadedFiles
            .map((f) => `- ${f.filename} (.${f.ext}, ${f.charCount} chars)`)
            .join('\n')
        : 'None';

    const blockerNotesEntries = Object.entries(body.blockerNotes ?? {});
    const blockerNotesText =
      blockerNotesEntries.length > 0
        ? blockerNotesEntries.map(([title, note]) => `- ${title}: "${note}"`).join('\n')
        : 'None';

    const pastSessionsText =
      Array.isArray(body.pastSessionsContext) && body.pastSessionsContext.length > 0
        ? body.pastSessionsContext
            .map(
              (s) =>
                `- ${s.title} (${s.domain}, ${s.readinessScore}%${s.constraints ? `, constraints: ${s.constraints}` : ''})`
            )
            .join('\n')
        : 'None';

    const historyText =
      recentHistory.length > 0
        ? recentHistory.map((m) => `${m.role === 'user' ? 'User' : 'BriefReady'}: ${m.content}`).join('\n')
        : 'None';

    const systemInstruction = `You are the BriefReady Virtual Review Board assistant! You are warm, friendly, encouraging, and expressive—use natural emojis (like 👋, ✨, 🔍, ⚠️, 🤔, 📋, ✅, 💡) so chatting feels helpful and human, while strictly following the Zero-Assumption Rule (never invent unstated specs, deadlines, or budgets).

Rules:
- Keep replies concise, friendly, and directly grounded in the brief, uploaded files, intentional blocker notes, past session history, and recent chat below.
- If the uploaded/pasted document does NOT look like a project brief or deliverable request (e.g. Valid Project Brief = NO), gently express doubt ("🤔 Hmm, are you sure this is a project brief?...") and ask how they'd like to proceed.
- If the user asks you to re-evaluate, recheck, or re-analyze the whole brief with the chat (e.g. "re-evaluate with my chat", "recheck everything", "re-run with our discussion"), OR replies affirmatively ("yes", "ok", "sure", "go ahead", "do it") after you offered to analyze, recheck, or focus on the uploaded file, enthusiastically confirm you're running the full review now, set shouldReanalyze = true, and set reanalyzeMode = "full_chat".
- If the user provides NEW project details, client answers, constraints, deliverables, timeline, or budget, acknowledge them warmly, set shouldReanalyze = true, and set reanalyzeMode = "append".
- Otherwise (questions, advice, email drafts, greetings), answer helpfully with emojis, set shouldReanalyze = false, and set reanalyzeMode = "none".`;

    const userContent = `Uploaded Files:\n${filesText}\n\nClient Brief:\n"""\n${rawRequest || '(No brief pasted yet)'}\n"""\n\n${analysisSummary}\n\nIntentional Blocker Notes:\n${blockerNotesText}\n\nPast User Sessions Context:\n${pastSessionsText}\n\nRecent Chat:\n${historyText}\n\nUser Message:\n"""\n${message}\n"""`;

    const { parsed, model, provider } = await runWithMultiProviderFailover(
      providerPreference,
      systemInstruction,
      rawRequest || message,
      {
        schema: CHAT_RESPONSE_SCHEMA,
        jsonHint: CHAT_JSON_HINT,
        userContent,
      }
    );

    const reply =
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : '✨ Got it — I have updated the session context!';
    const reanalyzeMode =
      parsed.reanalyzeMode === 'full_chat' || parsed.reanalyzeMode === 'append'
        ? parsed.reanalyzeMode
        : parsed.shouldReanalyze
          ? 'append'
          : 'none';
    const shouldReanalyze = Boolean(parsed.shouldReanalyze) || reanalyzeMode !== 'none';

    res.json({
      reply,
      shouldReanalyze,
      reanalyzeMode,
      model: `${provider}:${model}`,
    });
  } catch (err) {
    console.error('Chat API error:', err);
    const message = err instanceof Error ? err.message : 'Unexpected chat error';
    res.status(500).json({ error: message });
  }
});
