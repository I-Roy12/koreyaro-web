import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import type { PublicUser } from "@/lib/auth/store";

declare global {
  // eslint-disable-next-line no-var
  var __koreyaroTestAuthUser: PublicUser | null | undefined;
}

export async function requireUser(): Promise<{ user: PublicUser } | { response: NextResponse }> {
  if (process.env.NODE_ENV === "test" && globalThis.__koreyaroTestAuthUser !== undefined) {
    const user = globalThis.__koreyaroTestAuthUser;
    if (!user) {
      return {
        response: NextResponse.json(
          {
            error: {
              code: "UNAUTHORIZED",
              message: "login required"
            }
          },
          { status: 401 }
        )
      };
    }

    return { user };
  }

  const user = await getCurrentUser();
  if (!user) {
    return {
      response: NextResponse.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "login required"
          }
        },
        { status: 401 }
      )
    };
  }

  return { user };
}
