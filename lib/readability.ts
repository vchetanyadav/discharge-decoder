// Flesch-Kincaid Grade Level scorer. No dependencies — the formula is simple
// and avoids adding a library. It estimates the US school grade needed to read
// a text. We run it on the ORIGINAL extracted plan and again on the SIMPLIFIED
// plan to produce the "before vs after" number that headlines the demo.
//
// Formula: 0.39*(words/sentences) + 11.8*(syllables/words) - 15.59

// Rough English syllable counter. Not perfect, but consistent — and since we
// compare before vs after with the SAME counter, the delta is meaningful.
function countSyllables(word: string): number {
  word = word.toLowerCase().replace(/[^a-z]/g, "");
  if (word.length <= 3) return word.length > 0 ? 1 : 0;

  // drop common silent endings
  word = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "");
  word = word.replace(/^y/, "");

  const groups = word.match(/[aeiouy]{1,2}/g);
  return groups ? groups.length : 1;
}

export function fleschKincaidGrade(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;

  const sentences = clean.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  const words = clean.split(/\s+/).filter((w) => w.replace(/[^a-z]/gi, "").length > 0);

  const sentenceCount = Math.max(sentences.length, 1);
  const wordCount = Math.max(words.length, 1);
  const syllableCount = words.reduce((sum, w) => sum + countSyllables(w), 0);

  const grade =
    0.39 * (wordCount / sentenceCount) +
    11.8 * (syllableCount / wordCount) -
    15.59;

  // clamp to a sane range and round to one decimal
  return Math.max(0, Math.round(grade * 10) / 10);
}

// Flatten a care-plan object into one plain string so we can score the whole
// thing as a body of text (this is what a patient actually has to read).
type ScorablePlan = {
  diagnosis?: { summary?: string; original_text?: string };
  medications?: Array<{ name?: string; dose?: string; frequency?: string; purpose?: string }>;
  follow_ups?: Array<{ with?: string; when?: string; reason?: string }>;
  activity_restrictions?: string[];
  warning_signs?: string[];
};

export function planToText(plan: ScorablePlan, useOriginalDiagnosis = false): string {
  const parts: string[] = [];

  if (plan.diagnosis) {
    parts.push(
      useOriginalDiagnosis
        ? plan.diagnosis.original_text ?? ""
        : plan.diagnosis.summary ?? ""
    );
  }
  (plan.medications ?? []).forEach((m) => {
    parts.push(`${m.name}. ${m.dose}. ${m.frequency}. ${m.purpose}.`);
  });
  (plan.follow_ups ?? []).forEach((f) => {
    parts.push(`${f.with}. ${f.when}. ${f.reason}.`);
  });
  parts.push(...(plan.activity_restrictions ?? []));
  parts.push(...(plan.warning_signs ?? []));

  return parts.filter(Boolean).join(" ");
}
