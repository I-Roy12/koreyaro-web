import { NextResponse } from "next/server";
import { ensureProjectRoom, getProjectRoom } from "@/lib/projects/mock-room-store";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Params) {
  const { id } = await params;
  const room = (await getProjectRoom(id)) ?? (await ensureProjectRoom(id));
  return NextResponse.json(room, { status: 200 });
}
