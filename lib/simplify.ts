// Plain-language simplification. Takes the grounded care plan and rewrites the
// human-readable text fields at ~6th-grade reading level, using forced tool use
// so we get back the exact same shape (no JSON parsing risk).
//
// What we DO simplify: diagnosis summary, medication purpose, follow-up reason,
// activity restrictions, warning signs.
// What we NEVER touch: drug names, doses, frequencies, dates, phone numbers,
// rxcui, verified flags. Those must stay byte-for-byte exact for safety.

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
};

// The simplifier only rewrites free-text fields. We send Claude just those,
// get simplified versions back, then merge them onto the original plan so the
// exact fields (doses, dates) are never at risk.
const simplifyTool: Anthropic.Tool = {
  name: "return_simplified_text",
  description: "Return plain-language, 6th-grade-reading-level versions of the provided care-plan text.",
  input_schema: {
    type: "object",
    properties: {
      diagnosis_summary: { type: "string" },
      medication_purposes: {
        type: "array",
        items: { type: "string" },
        description: "One simplified purpose per medication, in the SAME ORDER as given.",
      },
      follow_up_reasons: {
        type: "array",
        items: { type: "string" },
        description: "One simplified reason per follow-up, in the SAME ORDER as given.",
      },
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

const SYSTEM_PROMPT = `You rewrite hospital discharge information into plain, calm, reassuring language a worried patient with no medical background can easily understand.

Rules:
- Aim for a 6th-grade reading level. Short sentences. Common everyday words. No jargon.
- Keep every medical FACT identical in meaning. Do not soften or drop any warning sign.
- Never add medical advice, diagnoses, or instructions that were not in the input.
- Return the SAME NUMBER of items in each array, in the SAME ORDER as the input.
- For warning signs, keep them urgent and clear about when to seek help.
- Do NOT restate drug names, doses, dates, or phone numbers — those are handled separately. Only simplify the descriptive text.`;

export async function simplifyPlan(plan: CarePlan): Promise<CarePlan> {
  // Assemble just the text we want simplified, preserving order.
  const payload = {
    diagnosis_summary: plan.diagnosis.summary,
    medication_purposes: plan.medications.map((m) => m.purpose),
    follow_up_reasons: plan.follow_ups.map((f) => f.reason),
    activity_restrictions: plan.activity_restrictions,
    warning_signs: plan.warning_signs,
  };

  try {
    const message = await anthropic.messages.create({
      model: "claude-sonnet-5",
      max_tokens: 2048,
      system: SYSTEM_PROMPT,
      tools: [simplifyTool],
      tool_choice: { type: "tool", name: "return_simplified_text" },
      messages: [
        {
          role: "user",
          content: `Simplify the descriptive text in this care plan:\n\n${JSON.stringify(payload, null, 2)}`,
        },
      ],
    });

    const toolUse = message.content.find(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use"
    );
    if (!toolUse) return plan; // fail safe: return original if simplification fails

    const s = toolUse.input as {
      diagnosis_summary: string;
      medication_purposes: string[];
      follow_up_reasons: string[];
      activity_restrictions: string[];
      warning_signs: string[];
    };

    // Merge simplified text back, keeping every exact field untouched.
    // Guard array lengths — if the model returned a wrong count, fall back
    // to the original item rather than shifting everything out of alignment.
    return {
      diagnosis: {
        ...plan.diagnosis,
        summary: s.diagnosis_summary || plan.diagnosis.summary,
      },
      medications: plan.medications.map((m, i) => ({
        ...m,
        purpose: s.medication_purposes?.[i] ?? m.purpose,
      })),
      follow_ups: plan.follow_ups.map((f, i) => ({
        ...f,
        reason: s.follow_up_reasons?.[i] ?? f.reason,
      })),
      activity_restrictions:
        s.activity_restrictions?.length === plan.activity_restrictions.length
          ? s.activity_restrictions
          : plan.activity_restrictions,
      warning_signs:
        s.warning_signs?.length === plan.warning_signs.length
          ? s.warning_signs
          : plan.warning_signs,
    };
  } catch (err) {
    console.error("[simplify] failed, returning original plan:", err);
    return plan; // never block the response on simplification
  }
}
