import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { simplifyPlan, type ReadingLevel } from "@/lib/simplify";
import { fleschKincaidGrade, planToText } from "@/lib/readability";

export const runtime = "nodejs";
export const maxDuration = 60;

const VALID: ReadingLevel[] = ["simplest", "balanced", "detailed"];

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { plan, level } = body ?? {};

    if (!plan) {
      return NextResponse.json({ error: "Missing plan." }, { status: 400 });
    }
    const lvl: ReadingLevel = VALID.includes(level) ? level : "balanced";

    // `plan` here is the ORIGINAL grounded plan (pre-simplification), so we can
    // re-write it at any level without losing information.
    const originalGrade = fleschKincaidGrade(planToText(plan));
    const simplified = await simplifyPlan(plan, lvl);
    const simplifiedGrade = fleschKincaidGrade(planToText(simplified));

    return NextResponse.json({
      ...simplified,
      reading_level: {
        original_grade: originalGrade,
        simplified_grade: simplifiedGrade,
      },
    });
  } catch (err) {
    if (err instanceof Anthropic.APIError) {
      console.error(`[/api/resimplify] Anthropic ${err.status}:`, err.message);
    } else {
      console.error("[/api/resimplify] failed:", err);
    }
    return NextResponse.json(
      { error: "Could not adjust the reading level right now. Please try again." },
      { status: 500 }
    );
  }
}
