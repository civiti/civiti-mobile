import type { IssueCategory, UrgencyLevel } from '@/constants/enums';

export type Confidence = 'low' | 'medium' | 'high';

export type AutofillRequest = {
  photos: { mediaType: 'image/jpeg'; data: string }[];
};

/** A report proposed from photos. Any field can be null when the server is not sure. */
export type AutofillResponse = {
  isCivicIssue: boolean | null;
  problemType: string | null;
  category: IssueCategory | null;
  urgency: UrgencyLevel | null;
  title: string | null;
  description: string | null;
  desiredOutcome: string | null;
  communityImpact: string | null;
  confidence: Record<
    'problemType' | 'category' | 'urgency' | 'title' | 'description' | 'desiredOutcome' | 'communityImpact',
    Confidence
  >;
  privacy: { facesVisible: boolean; licensePlatesVisible: boolean; photoIndexes: number[] };
  usedFallback: boolean;
  /** Romanian, ready to show. */
  warning: string | null;
};
