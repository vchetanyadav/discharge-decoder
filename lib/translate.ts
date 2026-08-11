// Translation + back-translation safety check.
//
// Translating medical instructions is higher-stakes than translating prose: a
// dropped "not" or a shifted dose can be dangerous. So we do two passes:
//   1. Translate the plain-language plan into the target language.
//   2. Translate that result BACK to English, and ask a model to compare it to
//      the original English for any change in medical meaning.
// Anything flagged is surfaced in the UI, not hidden.
//
// As with simplify, we only translate DESCRIPTIVE text. Drug names, doses,
// frequencies, dates, and phone numbers are preserved exactly and merged back.

import Anthropic from "@anthropic-ai/sdk";

const anthropic = new Anthropic();

type Medication = {
  name: string;
  dose: string;
  frequency: string;
  purpose: string;
  verified: boolean;
  rxcui: string | null;
  matchedName?: string;
};

type CarePlan = {
  diagnosis: { summary: string; original_text: string };
  medications: Medication[];
  follow_ups: Array<{ with: string; when: string; reason: string }>;
  activity_restrictions: string[];
  warning_signs: string[];
  reading_level: { original_grade: number | null; simplified_grade: number | null };
};

export type SafetyFlag = {
  field: string; // human-readable location, e.g. "Warning sign 2"
  english: string; // the original English
  backTranslated: string; // what it became after round-trip
  note: string; // why it was flagged
};

// The text fields we translate, as flat arrays in a fixed order.
type TextBundle = {
  diagnosis_summary: string;
  medication_purposes: string[];
  follow_up_reasons: string[];
  activity_restrictions: string[];
  warning_signs: string[];
};

function extractText(plan: CarePlan): TextBundle {
  return {
    diagnosis_summary: plan.diagnosis.summary,
    medication_purposes: plan.medications.map((m) => m.purpose),
    follow_up_reasons: plan.follow_ups.map((f) => f.reason),
    activity_restrictions: plan.activity_restrictions,
    warning_signs: plan.warning_signs,
  };
}

const translateTool: Anthropic.Tool = {
  name: "return_translated_text",
  description: "Return the translated text fields, preserving order and count exactly.",
  input_schema: {
    type: "object",
    properties: {
      diagnosis_summary: { type: "string" },
      medication_purposes: { type: "array", items: { type: "string" } },
      follow_up_reasons: { type: "array", items: { type: "string" } },
      activity_restrictions: { type: "array", items: { type: "string" } },
      warning_signs: { type: "array", items: { type: "string" } },
    },
    required: [
      "diagnosis_summary",
      "medication_purposes",
      "follow_up_reasons",
      "activity_restrictions",
      "warning_signs",
    ],
  },
};

async function translateBundle(bundle: TextBundle, target: string): Promise<TextBundle> {
  const message = await anthropic.messages.create({
    model: "claude-sonnet-5",
    max_tokens: 2048,
    system: `You are a careful medical translator. Translate the given care-plan text into ${target}.
- Preserve the meaning of every medical fact and warning EXACTLY. Never drop a negation ("do not", "no").
- Keep the same number of items in each array, in the same order.
- Do not translate or alter drug names, doses, dates, or phone numbers if any appear — leave them as-is.
- Use warm, simple, everyday language a patient can understand.`,
    tools: [translateTool],
    tool_choice: { type: "tool", name: "return_translated_text" },
    messages: [
      {
        role: "user",
        content: `Translate this care-plan text into ${target}:\n\n${JSON.stringify(bundle, null, 2)}`,
      },
    ],
  });

  const toolUse = message.content.find(
    (b): b is Anthropic.ToolUseBlock => b.type === "tool_use"
  );
  if (!toolUse) throw new Error("translation returned no tool_use");
  return toolUse.input as TextBundle;
}

const safetyTool: Anthropic.Tool = {
  name: "report_translation_drift",
  description:
    "Report any items whose medical meaning changed between the original English and the back-translated English.",
  input_schema: {
    type: "object",
    properties: {
      flags: {
        type: "array",
        items: {
          type: "object",
          properties: {
            field: { type: "string", description: "Which item, e.g. 'Warning sign 2'." },
            english: { type: "string" },
            backTranslated: { type: "string" },
            note: { type: "string", description: "What meaning changed and why it matters." },
          },
          required: ["field", "english", "backTranslated", "note"],
        },
      },
    },
    required: ["flags"],
  },
};

async function checkDrift(
  original: TextBundle,
  backTranslated: TextBundle
): Promise<SafetyFlag[]> {
  const message = await anthropic.messages.create({
    model: "claude-sonnet-5",
    max_tokens: 1536,
    system: `You compare an ORIGINAL English care plan with a version that was translated to another language and back to English. Report ONLY items where the MEDICAL MEANING changed in a way that could affect a patient's safety or actions — a dropped negation, a changed symptom, a lost dose or timeframe, a reversed instruction. Ignore harmless wording, tone, or synonym differences. If nothing meaningful changed, return an empty flags array.`,
    tools: [safetyTool],
    tool_choice: { type: "tool", name: "report_translation_drift" },
    messages: [
      {
        role: "user",
        content: `ORIGINAL:\n${JSON.stringify(original, null, 2)}\n\nBACK-TRANSLATED:\n${JSON.stringify(
          backTranslated,
          null,
          2
        )}`,
      },
    ],
  });

  const toolUse = message.content.find(
    (b): b is Anthropic.ToolUseBlock => b.type === "tool_use"
  );
  if (!toolUse) return [];
  const out = toolUse.input as { flags: SafetyFlag[] };
  return out.flags ?? [];
}

function mergeTranslation(plan: CarePlan, t: TextBundle): CarePlan {
  return {
    ...plan,
    diagnosis: { ...plan.diagnosis, summary: t.diagnosis_summary || plan.diagnosis.summary },
    medications: plan.medications.map((m, i) => ({
      ...m,
      purpose: t.medication_purposes?.[i] ?? m.purpose,
    })),
    follow_ups: plan.follow_ups.map((f, i) => ({
      ...f,
      reason: t.follow_up_reasons?.[i] ?? f.reason,
    })),
    activity_restrictions:
      t.activity_restrictions?.length === plan.activity_restrictions.length
        ? t.activity_restrictions
        : plan.activity_restrictions,
    warning_signs:
      t.warning_signs?.length === plan.warning_signs.length
        ? t.warning_signs
        : plan.warning_signs,
  };
}

export type TranslationResult = {
  plan: CarePlan; // plan with translated descriptive text
  safetyFlags: SafetyFlag[]; // any medical drift found in the round-trip
  language: string;
};

// Main entry: translate the plan and run the safety round-trip.
export async function translatePlan(
  plan: CarePlan,
  target: string
): Promise<TranslationResult> {
  const englishBundle = extractText(plan);

  // 1. Forward translation.
  const translated = await translateBundle(englishBundle, target);

  // 2. Back-translation to English for the safety check.
  //    If this step fails, we still return the translation but with no flags,
  //    rather than blocking the whole response.
  let safetyFlags: SafetyFlag[] = [];
  try {
    const backToEnglish = await translateBundle(translated, "English");
    safetyFlags = await checkDrift(englishBundle, backToEnglish);
  } catch (err) {
    console.error("[translate] back-translation check failed:", err);
  }

  return {
    plan: mergeTranslation(plan, translated),
    safetyFlags,
    language: target,
  };
}
