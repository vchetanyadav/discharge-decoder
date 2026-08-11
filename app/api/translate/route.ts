import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { translatePlan } from "@/lib/translate";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { plan, language } = body ?? {};

    if (!plan || !language) {
      return NextResponse.json(
        { error: "Missing plan or language." },
        { status: 400 }
      );
    }

    const result = await translatePlan(plan, language);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof Anthropic.APIError) {
      console.error(`[/api/translate] Anthropic ${err.status}:`, err.message);
    } else {
      console.error("[/api/translate] failed:", err);
    }
    return NextResponse.json(
      { error: "Could not translate right now. Please try again." },
      { status: 500 }
    );
  }
}
