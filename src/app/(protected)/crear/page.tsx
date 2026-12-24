import type { Metadata } from "next";
import Link from "next/link";
import { CreateExperience } from "@/components/create-experience";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Crear respuesta",
};

export default async function CreatePage() {
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("writing_profiles")
    .select("display_name, version")
    .maybeSingle();

  return (
    <main className="dashboard page-width" id="main-content">
      <div className="dashboard-heading">
        <div>
          <span className="eyebrow">Nuevo análisis</span>
          <h1>¿Qué querés responder?</h1>
          <p>
            Una captura, una intención y tres formas de decirlo como vos.
          </p>
        </div>
        <Link className="profile-status" href="/perfil">
          <span aria-hidden="true">{profile ? "✓" : "＋"}</span>
          <div>
            <strong>{profile ? "Modo vos activo" : "Personalizá tu voz"}</strong>
            <small>
              {profile
                ? `${profile.display_name} · versión ${profile.version}`
                : "Importá tus chats una sola vez"}
            </small>
          </div>
        </Link>
      </div>

      <CreateExperience hasProfile={Boolean(profile)} />
    </main>
  );
}
