import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { buildTravelerCard } from "@/lib/traveler";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { plan, language } = body ?? {};

    if (!plan || !language) {
      return NextResponse.json({ error: "Missing plan or language." }, { status: 400 });
    }

    const card = await buildTravelerCard(plan, language);
    return NextResponse.json(card);
  } catch (err) {
    if (err instanceof Anthropic.APIError) {
      console.error(`[/api/traveler-card] Anthropic ${err.status}:`, err.message);
    } else {
      console.error("[/api/traveler-card] failed:", err);
    }
    return NextResponse.json(
      { error: "Could not build the card right now. Please try again." },
      { status: 500 }
    );
  }
}
