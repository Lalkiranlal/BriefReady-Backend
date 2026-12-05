import { Type, type Schema } from '@google/genai';

const ROLE_ENUM = ['UI_UX', 'FRONTEND', 'BACKEND', 'PROJECT_MANAGER', 'ROADBLOCKER'];
const DIMENSION_ENUM = [
  'DELIVERABLES',
  'FEATURES',
  'CONTENT',
  'DESIGN',
  'TIMELINE',
  'CONSTRAINTS',
  'DONE_CRITERIA',
];

export const ANALYSIS_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  propertyOrdering: [
    'auditItems',
    'roadblockers',
    'questions',
    'projectPlan',
    'brief',
    'vagueTerms',
  ],
  required: ['auditItems', 'roadblockers', 'questions', 'projectPlan', 'brief', 'vagueTerms'],
  properties: {
    auditItems: {
      type: Type.ARRAY,
      description:
        'Multi-perspective audit items covering all 7 dimensions across the active Virtual Review Board roles.',
      items: {
        type: Type.OBJECT,
        propertyOrdering: [
          'dimension',
          'perspective',
          'exactQuote',
          'status',
          'finding',
          'roadblockImpact',
          'briefFieldValue',
        ],
        required: ['dimension', 'perspective', 'exactQuote', 'status', 'finding', 'briefFieldValue'],
        properties: {
          dimension: { type: Type.STRING, enum: DIMENSION_ENUM },
          perspective: { type: Type.STRING, enum: ROLE_ENUM },
          exactQuote: {
            type: Type.STRING,
            nullable: true,
            description:
              'Exact verbatim substring from rawRequest. Must be null if status is MISSING.',
          },
          status: {
            type: Type.STRING,
            enum: ['CONFIRMED', 'UNCLEAR', 'MISSING'],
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
      description: 'Top 2-3 critical blockers surfaced by the Problem Solver & Roadblocker Finder.',
      items: {
        type: Type.OBJECT,
        propertyOrdering: [
          'title',
          'severity',
          'blockedRoles',
          'whyItStallsWork',
          'unblockingQuestionId',
        ],
        required: ['title', 'severity', 'blockedRoles', 'whyItStallsWork', 'unblockingQuestionId'],
        properties: {
          title: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ['HIGH', 'MEDIUM'] },
          blockedRoles: {
            type: Type.ARRAY,
            items: { type: Type.STRING, enum: ROLE_ENUM },
          },
          whyItStallsWork: { type: Type.STRING },
          unblockingQuestionId: { type: Type.STRING },
        },
      },
    },
    questions: {
      type: Type.ARRAY,
      description: 'Deduplicated, prioritized client questions tagged with originating perspectives.',
      items: {
        type: Type.OBJECT,
        propertyOrdering: [
          'id',
          'priority',
          'question',
          'whyItMatters',
          'perspectives',
          'unlocksPhase',
        ],
        required: ['id', 'priority', 'question', 'whyItMatters', 'perspectives', 'unlocksPhase'],
        properties: {
          id: { type: Type.STRING },
          priority: { type: Type.STRING, enum: ['P1', 'P2', 'P3'] },
          question: { type: Type.STRING },
          whyItMatters: { type: Type.STRING },
          perspectives: {
            type: Type.ARRAY,
            items: { type: Type.STRING, enum: ROLE_ENUM },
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
          'perspectives',
          'status',
          'blockedByQuestionId',
        ],
        required: ['id', 'title', 'phase', 'perspectives', 'status', 'blockedByQuestionId'],
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          phase: { type: Type.STRING },
          perspectives: {
            type: Type.ARRAY,
            items: { type: Type.STRING, enum: ROLE_ENUM },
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
        'techStackOrConstraints',
        'signOffOwner',
      ],
      required: [
        'projectTitle',
        'summary',
        'deliverables',
        'timeline',
        'budgetOrTier',
        'techStackOrConstraints',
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
        techStackOrConstraints: { type: Type.STRING },
        signOffOwner: { type: Type.STRING },
      },
    },
    vagueTerms: {
      type: Type.ARRAY,
      description: 'Vague buzzwords or ambiguous phrases found verbatim in rawRequest.',
      items: {
        type: Type.OBJECT,
        propertyOrdering: ['phrase', 'reason', 'perspective'],
        required: ['phrase', 'reason', 'perspective'],
        properties: {
          phrase: { type: Type.STRING },
          reason: { type: Type.STRING },
          perspective: { type: Type.STRING, enum: ROLE_ENUM },
        },
      },
    },
  },
};
