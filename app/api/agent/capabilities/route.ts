import { NextResponse } from "next/server";
import { AGENT_CAPABILITIES } from "@/lib/domain/agent-actions";

export async function GET() {
  return NextResponse.json(AGENT_CAPABILITIES);
}
