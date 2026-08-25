import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { groundMedications } from "@/lib/rxnorm";
import { simplifyPlan } from "@/lib/simplify";
import { fleschKincaidGrade, planToText } from "@/lib/readability";
import type { CarePlanCore } from "@/types/care-plan";

export const runtime = "nodejs";
export const maxDuration = 60;

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY from the environment

// Images Claude can read. Phone photos are usually jpeg; HEIC is NOT supported,
// so we tell the user to convert or paste text instead.
const SUPPORTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

// The extraction tool. Its input_schema IS our data contract — forcing Claude to
// "call" this tool guarantees a parsed object in exactly this shape.
// Note: we do NOT ask Claude for `verified`, `rxcui`, or `reading_level`.
// Those are computed later (Block 2A grounding, Block 2B scoring), so asking the
// model to invent them would be wrong. We add them as defaults after extraction.
const extractionTool: Anthropic.Tool = {
  name: "record_discharge_summary",
  description:
    "Record the structured contents of a hospital discharge summary exactly as written in the document.",
  input_schema: {
    type: "object",
    properties: {
      diagnosis: {
        type: "object",
        properties: {
          summary: { type: "string", description: "The main condition in plain terms." },
          original_text: { type: "string", description: "The diagnosis as written in the document." },
        },
        required: ["summary", "original_text"],
      },
      medications: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            dose: { type: "string", description: "e.g. '875 mg'. Empty string if not stated." },
            frequency: { type: "string", description: "e.g. 'Twice daily for 7 days'. Empty string if not stated." },
            purpose: { type: "string", description: "What the drug is for, in plain language. Empty string if unknown." },
          },
          required: ["name", "dose", "frequency", "purpose"],
        },
      },
      follow_ups: {
        type: "array",
        items: {
          type: "object",
          properties: {
            with: { type: "string", description: "Provider or clinic." },
            when: { type: "string", description: "Date or timeframe as written." },
            reason: { type: "string" },
          },
          required: ["with", "when", "reason"],
        },
      },
      activity_restrictions: {
        type: "array",
        items: { type: "string" },
        description: "One restriction per item, plain language.",
      },
      warning_signs: {
        type: "array",
        items: { type: "string" },
        description: "One red-flag symptom per item; when to seek care.",
      },
    },
    required: ["diagnosis", "medications", "follow_ups", "activity_restrictions", "warning_signs"],
  },
};

const SYSTEM_PROMPT = `You are a careful medical-document parser. You will be given a hospital discharge summary as an image, a PDF, or text. Extract its contents using the record_discharge_summary tool.

Rules:
- Extract ONLY what is present in the document. Never invent, infer, or add medications, doses, appointments, or instructions that are not written there.
- If a field is not stated, use an empty string or an empty array. Never guess.
- Preserve all numbers, doses, and drug names EXACTLY as written.
- For each medication's "purpose", you may add a brief plain-language description of what that type of drug is generally for, but never invent a dose or frequency.
- Keep warning signs specific and actionable.`;

async function fileToBase64(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  return Buffer.from(bytes).toString("base64");
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const text = formData.get("text");

    const hasFile = file instanceof File && file.size > 0;
    const hasText = typeof text === "string" && text.trim().length > 0;

    if (!hasFile && !hasText) {
      return NextResponse.json(
        { error: "Add a document or paste the text to continue." },
        { status: 400 }
      );
    }

    // Build the content blocks Claude will read.
    const content: Anthropic.ContentBlockParam[] = [];
    let source: Record<string, unknown>;

    if (hasFile) {
      const f = file as File;
      const base64 = await fileToBase64(f);

      if (f.type === "application/pdf") {
        content.push({
          type: "document",
          source: { type: "base64", media_type: "application/pdf", data: base64 },
        });
      } else if (SUPPORTED_IMAGE_TYPES.includes(f.type)) {
        content.push({
          type: "image",
          source: {
            type: "base64",
            media_type: f.type as "image/jpeg" | "image/png" | "image/gif" | "image/webp",
            data: base64,
          },
        });
      } else {
        return NextResponse.json(
          {
            error:
              "That file type is not supported. Upload a PDF or a JPG/PNG photo, or paste the text instead. (iPhone HEIC photos need to be saved as JPG first.)",
          },
          { status: 400 }
        );
      }

      content.push({ type: "text", text: "Extract this discharge summary." });
      source = { kind: "file", name: f.name, type: f.type, sizeKb: Math.round(f.size / 1024) };
    } else {
      const t = (text as string).trim();
      content.push({ type: "text", text: `Extract this discharge summary:\n\n${t}` });
      source = { kind: "text", characters: t.length };
    }

    const message = await anthropic.messages.create({
      model: "claude-sonnet-5",
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      tools: [extractionTool],
      tool_choice: { type: "tool", name: "record_discharge_summary" },
      messages: [{ role: "user", content }],
    });

    // With forced tool use, Claude's reply contains a tool_use block whose
    // `input` is already a parsed object matching our schema.
    const toolUse = message.content.find(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
    );

    if (!toolUse) {
      console.error("[/api/analyze] no tool_use block:", JSON.stringify(message.content));
      return NextResponse.json(
        { error: "Could not read that document clearly. Try a sharper photo, or paste the text." },
        { status: 502 }
      );
    }

    const extracted = toolUse.input as {
      diagnosis: { summary: string; original_text: string };
      medications: Array<{ name: string; dose: string; frequency: string; purpose: string }>;
      follow_ups: Array<{ with: string; when: string; reason: string }>;
      activity_restrictions: string[];
      warning_signs: string[];
    };

    // Re-attach the fields we compute downstream, so the shape stays identical
    // to the stub the frontend already understands.
    const groundedMeds = await groundMedications(extracted.medications);

    // Build the grounded plan (original wording, verified meds).
    const groundedPlan: CarePlanCore = {
      diagnosis: extracted.diagnosis,
      medications: groundedMeds,
      follow_ups: extracted.follow_ups,
      activity_restrictions: extracted.activity_restrictions,
      warning_signs: extracted.warning_signs,
    };

    // Score BEFORE simplifying.
    const originalGrade = fleschKincaidGrade(planToText(groundedPlan));

    // Simplify the descriptive text to ~6th-grade level.
    const simplifiedPlan = await simplifyPlan(groundedPlan);

    // Score AFTER simplifying.
    const simplifiedGrade = fleschKincaidGrade(planToText(simplifiedPlan));

    const result = {
      ...simplifiedPlan,
      reading_level: {
        original_grade: originalGrade,
        simplified_grade: simplifiedGrade,
      },
    };

    return NextResponse.json({ source, stub: false, originalPlan: groundedPlan ,  ...result });
  } catch (err) {
    // Surface the useful part of Anthropic API errors in your server logs.
    if (err instanceof Anthropic.APIError) {
      console.error(`[/api/analyze] Anthropic ${err.status}:`, err.message);
      if (err.status === 401) {
        return NextResponse.json(
          { error: "The AI service key is missing or invalid. Check your ANTHROPIC_API_KEY." },
          { status: 500 }
        );
      }
      if (err.status === 429) {
        return NextResponse.json(
          { error: "The AI service is rate limited or out of credit. Try again shortly." },
          { status: 503 }
        );
      }
    } else {
      console.error("[/api/analyze] failed:", err);
    }
    return NextResponse.json(
      { error: "That document could not be read. Try a clearer photo, or paste the text instead." },
      { status: 500 }
    );
  }
}
