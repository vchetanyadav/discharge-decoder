// Canonical CarePlan shape, shared by every route/lib/component that reads or
// writes a care plan. Previously duplicated ad hoc across lib/simplify.ts,
// lib/translate.ts, lib/traveler.ts, app/app/page.tsx, and
// app/components/MedicationTimeline.tsx — kept here as the single source of
// truth so a plan saved under a HAP ID and read back later can't drift out of
// sync with the shape the write path produced.

export type Medication = {
  name: string;
  dose: string;
  frequency: string;
  purpose: string;
  verified: boolean;
  rxcui: string | null;
  matchedName?: string;
};

export type FollowUp = { with: string; when: string; reason: string };

export type ReadingLevelScore = {
  original_grade: number | null;
  simplified_grade: number | null;
};

// The fields present before reading-level scoring is attached (this is what
// lib/simplify.ts operates on and returns).
export type CarePlanCore = {
  diagnosis: { summary: string; original_text: string };
  medications: Medication[];
  follow_ups: FollowUp[];
  activity_restrictions: string[];
  warning_signs: string[];
};

export type CarePlan = CarePlanCore & {
  source?: { kind: string; name?: string };
  reading_level: ReadingLevelScore;
};
