import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ProfileRequestSchema } from "@/lib/domain";
import { generateWritingProfile } from "@/lib/nvidia";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const input = ProfileRequestSchema.parse(await request.json());
    const { supabase, user } = await requireUser();
    const { data: current, error: currentError } = await supabase
      .from("writing_profiles")
      .select("version")
      .eq("user_id", user.id)
      .maybeSingle();

    if (currentError) throw currentError;

    const nextVersion = (current?.version ?? 0) + 1;
    const generated = await generateWritingProfile(input);
    const { data, error } = await supabase
      .from("writing_profiles")
      .upsert(
        {
          user_id: user.id,
          display_name: input.displayName,
          version: nextVersion,
          source_message_count: input.metrics.totalMessages,
          style_rules: generated.data,
        },
        { onConflict: "user_id" },
      )
      .select(
        "id, display_name, version, source_message_count, style_rules, updated_at",
      )
      .single();

    if (error) throw error;

    return NextResponse.json({
      profile: data,
      model: generated.model,
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE() {
  try {
    const { supabase, user } = await requireUser();
    const { error } = await supabase
      .from("writing_profiles")
      .delete()
      .eq("user_id", user.id);

    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
