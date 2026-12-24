import type { Metadata } from "next";
import { ProfileBuilder } from "@/components/profile-builder";
import { createClient } from "@/lib/supabase/server";
import { WritingStyleRulesSchema } from "@/lib/domain";

export const metadata: Metadata = {
  title: "Mi estilo",
};

export default async function ProfilePage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("writing_profiles")
    .select(
      "display_name, version, source_message_count, style_rules, updated_at",
    )
    .maybeSingle();

  const styleRules = data
    ? WritingStyleRulesSchema.safeParse(data.style_rules)
    : null;
  const profile =
    data && styleRules?.success
      ? {
          displayName: data.display_name,
          version: data.version,
          sourceMessageCount: data.source_message_count,
          styleRules: styleRules.data,
          updatedAt: data.updated_at,
        }
      : null;

  return (
    <main className="dashboard page-width profile-page" id="main-content">
      <div className="dashboard-heading">
        <div>
          <span className="eyebrow">Perfil individual</span>
          <h1>Enseñale cómo hablás.</h1>
          <p>
            Importá tus chats una sola vez. ModoVos aprende patrones, no guarda
            conversaciones.
          </p>
        </div>
      </div>
      <ProfileBuilder initialProfile={profile} />
    </main>
  );
}
