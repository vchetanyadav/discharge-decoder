// Traveler Emergency Card.
//
// Produces a compact, screenshot-ready medical card in a destination language,
// containing only what a foreign pharmacist or ER needs: condition, current
// medications (with GENERIC names so they're findable abroad), doses, allergies,
// and short emergency phrases.
//
// Why generic names matter: brand names differ country to country, but the
// RxNorm concept does not. We already grounded each drug against RxNorm, so we
// carry the normalized/generic name onto the card.
//
// As always: doses, numbers, and drug names are preserved exactly; only the
// surrounding labels and the condition line are translated.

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

export type TravelerCard = {
  language: string;
  // Localized UI labels so the card reads natively.
  labels: {
    title: string; // "Medical Card"
    condition: string; // "Condition"
    medications: string; // "Medications"
    allergies: string; // "Allergies"
    emergency: string; // "In an emergency"
    disclaimer: string; // short disclaimer
  };
  conditionLine: string; // one plain sentence naming the condition, translated
  medications: Array<{ genericName: string; dose: string; frequency: string }>;
  emergencyPhrases: string[]; // 2–4 short phrases, translated
  allergiesNote: string; // translated "None listed on document" or a placeholder prompt
};

const cardTool: Anthropic.Tool = {
  name: "build_traveler_card",
  description: "Return the localized labels, condition line, emergency phrases, and allergies note for a traveler medical card.",
  input_schema: {
    type: "object",
    properties: {
      labels: {
        type: "object",
        properties: {
          title: { type: "string" },
          condition: { type: "string" },
          medications: { type: "string" },
          allergies: { type: "string" },
          emergency: { type: "string" },
          disclaimer: { type: "string" },
        },
        required: ["title", "condition", "medications", "allergies", "emergency", "disclaimer"],
      },
      conditionLine: { type: "string", description: "One short sentence naming the condition, in the target language." },
      emergencyPhrases: {
        type: "array",
        items: { type: "string" },
        description: "2 to 4 short first-person phrases a traveler could show, in the target language (e.g. 'I have diabetes', 'I need a doctor').",
      },
      allergiesNote: { type: "string", description: "Short translated note; if no allergies are known, say so in the target language." },
    },
    required: ["labels", "conditionLine", "emergencyPhrases", "allergiesNote"],
  },
};

// Prefer the RxNorm-matched generic name; fall back to the extracted name.
function genericName(m: Medication): string {
  return m.matchedName?.trim() || m.name;
}

export async function buildTravelerCard(
  plan: CarePlan,
  language: string
): Promise<TravelerCard> {
  const meds = plan.medications.map((m) => ({
    genericName: genericName(m),
    dose: m.dose,
    frequency: m.frequency,
  }));

  const message = await anthropic.messages.create({
    model: "claude-sonnet-5",
    max_tokens: 1024,
    system: `You localize a compact traveler medical card into ${language}. A traveler will show this to a pharmacist or emergency doctor abroad.
- Translate ONLY the labels, the one-line condition sentence, the emergency phrases, and the allergies note.
- Do NOT translate or alter drug names, doses, or numbers — those are handled separately and must stay exactly as given.
- Keep everything short and clear. Emergency phrases should be simple first-person statements.
- If the destination language uses a non-Latin script, write naturally in that script.`,
    tools: [cardTool],
    tool_choice: { type: "tool", name: "build_traveler_card" },
    messages: [
      {
        role: "user",
        content: `Destination language: ${language}
Condition (English): ${plan.diagnosis.summary}
Medications (generic names, do not translate): ${meds.map((m) => m.genericName).join(", ") || "none listed"}

Build the localized card fields.`,
      },
    ],
  });

  const blocks = message.content as Anthropic.ContentBlock[];
  const toolUse = blocks.find(
    (b): b is Anthropic.ToolUseBlock => b.type === "tool_use"
  );
  if (!toolUse) throw new Error("traveler card returned no tool_use");

  const out = toolUse.input as Omit<TravelerCard, "language" | "medications">;

  return {
    language,
    ...out,
    medications: meds, // exact, untouched drug data
  };
}
