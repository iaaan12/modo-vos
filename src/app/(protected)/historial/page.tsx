import type { Metadata } from "next";
import { HistoryList } from "@/components/history-list";
import { StoredAnalysisSchema, type StoredAnalysis } from "@/lib/domain";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Historial",
};

export default async function HistoryPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("analyses")
    .select(
      "id, mode, style, goal, situation, alternatives, model, profile_version, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  const analyses = (data ?? []).reduce<StoredAnalysis[]>((valid, row) => {
    const parsed = StoredAnalysisSchema.safeParse(row);
    if (parsed.success) valid.push(parsed.data);
    return valid;
  }, []);

  return (
    <main className="dashboard page-width history-page" id="main-content">
      <div className="dashboard-heading">
        <div>
          <span className="eyebrow">Tu biblioteca</span>
          <h1>Respuestas guardadas.</h1>
          <p>
            Solo conservamos el resultado. Las capturas nunca aparecen acá.
          </p>
        </div>
      </div>
      <HistoryList initialAnalyses={analyses} />
    </main>
  );
}
