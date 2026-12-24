import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const DeleteQuerySchema = z.union([
  z.object({ all: z.literal("true"), id: z.null() }),
  z.object({ all: z.null(), id: z.string().uuid() }),
]);

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    const query = DeleteQuerySchema.parse({
      all: url.searchParams.get("all"),
      id: url.searchParams.get("id"),
    });
    const { supabase, user } = await requireUser();
    let deletion = supabase
      .from("analyses")
      .delete()
      .eq("user_id", user.id);

    if (query.id) {
      deletion = deletion.eq("id", query.id);
    }

    const { error } = await deletion;
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
