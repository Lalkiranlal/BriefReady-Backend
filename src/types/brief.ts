export type DomainPreset =
  | 'AUTO'
  | 'SOFTWARE_WEB'
  | 'VIDEO_PRODUCTION'
  | 'GRAPHIC_BRAND'
  | 'COPYWRITING_MARKETING'
  | 'ARCHITECTURE_EVENTS';

export interface DynamicRoleLens {
  id: string;
  roleTitle: string;
  shortTitle: string;
  focusSummary: string;
  isRoadblocker?: boolean;
}

export type AuditDimension =
  | 'DELIVERABLES'
  | 'SCOPE'
  | 'CLIENT_INPUTS'
  | 'STYLE_DIRECTION'
  | 'TIMELINE'
  | 'BUDGET'
  | 'CONSTRAINTS'
  | 'DONE_CRITERIA';

export type EngagementType = 'FIXED_PROJECT' | 'RETAINER_ONGOING' | 'HOURLY_ADVISORY';

export type AuditStatus = 'CONFIRMED' | 'UNCLEAR' | 'MISSING' | 'NOT_APPLICABLE';

export interface PerspectiveAuditItem {
  dimension: AuditDimension;
  lensId: string;
  exactQuote: string | null;
  status: AuditStatus;
  finding: string;
  roadblockImpact?: string;
  briefFieldValue: string;
}

export interface RoadblockerAlert {
  title: string;
  severity: 'HIGH' | 'MEDIUM';
  blockedLensIds: string[];
  whyItStallsWork: string;
  unblockingQuestionId: string;
}

export type QuestionPriority = 'P1' | 'P2' | 'P3';

export interface ClientQuestion {
  id: string;
  priority: QuestionPriority;
  question: string;
  whyItMatters: string;
  lensIds: string[];
  unlocksPhase: string;
}

export interface ProjectTask {
  id: string;
  title: string;
  phase: string;
  lensIds: string[];
  status: 'READY' | 'BLOCKED';
  blockedByQuestionId: string | null;
}

export interface DeliverableItem {
  id: string;
  label: string;
  confirmed: boolean;
  exactQuote: string | null;
}

export interface EditableBrief {
  projectTitle: string;
  summary: string;
  deliverables: DeliverableItem[];
  timeline: string;
  budgetOrTier: string;
  constraintsOrFormats: string;
  signOffOwner: string;
}

export interface VagueTermHighlight {
  phrase: string;
  reason: string;
  lensId: string;
}

export interface ReadinessDimensionBreakdown {
  dimension: AuditDimension;
  weight: number;
  score: number;
  status: AuditStatus;
  pointsEarned: number;
}

export interface ReadinessBreakdown {
  dimensions: ReadinessDimensionBreakdown[];
  highBlockerPenalty: number;
  vagueTermPenalty: number;
  missingGates: string[];
  rawWeightedScore: number;
}

export interface AnalysisResponse {
  rawRequest: string;
  detectedDomain: string;
  engagementType?: EngagementType;
  isValidBrief?: boolean;
  nonBriefReason?: string;
  activeLenses: DynamicRoleLens[];
  readinessScore: number;
  readinessLabel: 'Ready to Quote' | 'Needs Clarification' | 'High Risk — Do Not Start';
  readinessBreakdown?: ReadinessBreakdown;
  auditItems: PerspectiveAuditItem[];
  roadblockers: RoadblockerAlert[];
  questions: ClientQuestion[];
  projectPlan: ProjectTask[];
  brief: EditableBrief;
  vagueTerms: VagueTermHighlight[];
  meta: {
    model: string;
    mode: 'gemini' | 'demo';
    guardrailsDowngradedCount: number;
    cached?: boolean;
  };
}
