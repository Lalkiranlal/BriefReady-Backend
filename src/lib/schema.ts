import { Type, type Schema } from '@google/genai';

const DIMENSION_ENUM = [
  'DELIVERABLES',
  'SCOPE',
  'CLIENT_INPUTS',
  'STYLE_DIRECTION',
  'TIMELINE',
  'BUDGET',
  'CONSTRAINTS',
  'DONE_CRITERIA',
];

export const ANALYSIS_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  propertyOrdering: [
    'detectedDomain',
    'engagementType',
    'isValidBrief',
    'nonBriefReason',
    'activeLenses',
    'auditItems',
    'roadblockers',
    'questions',
    'projectPlan',
    'brief',
    'vagueTerms',
  ],
  required: [
    'detectedDomain',
    'engagementType',
    'isValidBrief',
    'activeLenses',
    'auditItems',
    'roadblockers',
    'questions',
    'projectPlan',
    'brief',
    'vagueTerms',
  ],
  properties: {
    detectedDomain: {
      type: Type.STRING,
      description:
        'Detected freelance discipline, e.g. "Software & Web Development", "Video Production & Editing", "Graphic & Brand Design", "Copywriting & Marketing", or "Architecture, Events & Custom Goods".',
    },
    engagementType: {
      type: Type.STRING,
      enum: ['FIXED_PROJECT', 'RETAINER_ONGOING', 'HOURLY_ADVISORY'],
      description:
        'Engagement model: FIXED_PROJECT for one-off deliverables, RETAINER_ONGOING for recurring monthly/weekly work, HOURLY_ADVISORY for open-ended consulting.',
    },
    isValidBrief: {
      type: Type.BOOLEAN,
      description:
        'True if the text looks like a freelance/client project inquiry or brief. False if it is unrelated (e.g. a resume, essay, report, recipe, or random non-project text).',
    },
    nonBriefReason: {
      type: Type.STRING,
      nullable: true,
      description:
        'Short explanation when isValidBrief is false (e.g. "this looks like a technical report rather than a client project request").',
    },
    activeLenses: {
      type: Type.ARRAY,
      description:
        'Exactly 5 lenses: 4 domain-accurate specialist roles plus 1 Roadblocker Finder lens (id: "ROADBLOCKER_FINDER", isRoadblocker: true).',
      items: {
        type: Type.OBJECT,
        propertyOrdering: ['id', 'roleTitle', 'shortTitle', 'focusSummary', 'isRoadblocker'],
        required: ['id', 'roleTitle', 'shortTitle', 'focusSummary', 'isRoadblocker'],
        properties: {
          id: { type: Type.STRING, description: 'Uppercase snake_case ID, e.g. CREATIVE_DIRECTOR' },
          roleTitle: { type: Type.STRING, description: 'Full specialist title, e.g. Creative Director' },
          shortTitle: { type: Type.STRING, description: 'Compact pill label (1-2 words), e.g. Creative Dir.' },
          focusSummary: { type: Type.STRING },
          isRoadblocker: { type: Type.BOOLEAN },
        },
      },
    },
    auditItems: {
      type: Type.ARRAY,
      description:
        'Multi-perspective audit items covering all 7 universal dimensions across the 5 activeLenses.',
      items: {
        type: Type.OBJECT,
        propertyOrdering: [
          'dimension',
          'lensId',
          'exactQuote',
          'status',
          'finding',
          'roadblockImpact',
          'briefFieldValue',
        ],
        required: ['dimension', 'lensId', 'exactQuote', 'status', 'finding', 'briefFieldValue'],
        properties: {
          dimension: { type: Type.STRING, enum: DIMENSION_ENUM },
          lensId: { type: Type.STRING, description: 'Must match one of activeLenses[].id' },
          exactQuote: {
            type: Type.STRING,
            nullable: true,
            description: 'Exact verbatim substring from rawRequest. Must be null if status is MISSING.',
          },
          status: {
            type: Type.STRING,
            enum: ['CONFIRMED', 'UNCLEAR', 'MISSING', 'NOT_APPLICABLE'],
          },
          finding: { type: Type.STRING },
          roadblockImpact: {
            type: Type.STRING,
            description: 'Required when status is UNCLEAR or MISSING.',
          },
          briefFieldValue: {
            type: Type.STRING,
            description: 'Confirmed value backed by exactQuote, OR "To be confirmed".',
          },
        },
      },
    },
    roadblockers: {
      type: Type.ARRAY,
      description: 'Top 2-3 critical blockers surfaced by the Roadblocker Finder lens.',
      items: {
        type: Type.OBJECT,
        propertyOrdering: [
          'title',
          'severity',
          'blockedLensIds',
          'whyItStallsWork',
          'unblockingQuestionId',
        ],
        required: ['title', 'severity', 'blockedLensIds', 'whyItStallsWork', 'unblockingQuestionId'],
        properties: {
          title: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ['HIGH', 'MEDIUM'] },
          blockedLensIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          whyItStallsWork: { type: Type.STRING },
          unblockingQuestionId: { type: Type.STRING },
        },
      },
    },
    questions: {
      type: Type.ARRAY,
      description: 'Deduplicated, prioritized client questions tagged with originating lensIds.',
      items: {
        type: Type.OBJECT,
        propertyOrdering: [
          'id',
          'priority',
          'question',
          'whyItMatters',
          'lensIds',
          'unlocksPhase',
        ],
        required: ['id', 'priority', 'question', 'whyItMatters', 'lensIds', 'unlocksPhase'],
        properties: {
          id: { type: Type.STRING },
          priority: { type: Type.STRING, enum: ['P1', 'P2', 'P3'] },
          question: { type: Type.STRING },
          whyItMatters: { type: Type.STRING },
          lensIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          unlocksPhase: { type: Type.STRING },
        },
      },
    },
    projectPlan: {
      type: Type.ARRAY,
      description: 'Conditional Work Breakdown Structure split into READY and BLOCKED tasks.',
      items: {
        type: Type.OBJECT,
        propertyOrdering: [
          'id',
          'title',
          'phase',
          'lensIds',
          'status',
          'blockedByQuestionId',
        ],
        required: ['id', 'title', 'phase', 'lensIds', 'status', 'blockedByQuestionId'],
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          phase: { type: Type.STRING },
          lensIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          status: { type: Type.STRING, enum: ['READY', 'BLOCKED'] },
          blockedByQuestionId: { type: Type.STRING, nullable: true },
        },
      },
    },
    brief: {
      type: Type.OBJECT,
      propertyOrdering: [
        'projectTitle',
        'summary',
        'deliverables',
        'timeline',
        'budgetOrTier',
        'constraintsOrFormats',
        'signOffOwner',
      ],
      required: [
        'projectTitle',
        'summary',
        'deliverables',
        'timeline',
        'budgetOrTier',
        'constraintsOrFormats',
        'signOffOwner',
      ],
      properties: {
        projectTitle: { type: Type.STRING },
        summary: { type: Type.STRING },
        deliverables: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            propertyOrdering: ['id', 'label', 'confirmed', 'exactQuote'],
            required: ['id', 'label', 'confirmed', 'exactQuote'],
            properties: {
              id: { type: Type.STRING },
              label: { type: Type.STRING },
              confirmed: { type: Type.BOOLEAN },
              exactQuote: { type: Type.STRING, nullable: true },
            },
          },
        },
        timeline: { type: Type.STRING },
        budgetOrTier: { type: Type.STRING },
        constraintsOrFormats: { type: Type.STRING },
        signOffOwner: { type: Type.STRING },
      },
    },
    vagueTerms: {
      type: Type.ARRAY,
      description: 'Domain-specific vague buzzwords or ambiguous phrases found verbatim in rawRequest.',
      items: {
        type: Type.OBJECT,
        propertyOrdering: ['phrase', 'reason', 'lensId'],
        required: ['phrase', 'reason', 'lensId'],
        properties: {
          phrase: { type: Type.STRING },
          reason: { type: Type.STRING },
          lensId: { type: Type.STRING },
        },
      },
    },
  },
};
