"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  History,
  MessageCircle,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  RESPONSE_STYLES,
  type StoredAnalysis,
} from "@/lib/domain";

type HistoryListProps = {
  initialAnalyses: StoredAnalysis[];
};

const DATE_FORMATTER = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function HistoryList({ initialAnalyses }: HistoryListProps) {
  const [analyses, setAnalyses] = useState(initialAnalyses);
  const [deleting, setDeleting] = useState("");
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");

  async function handleCopy(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    window.setTimeout(() => setCopied(""), 1_500);
  }

  async function deleteOne(id: string) {
    if (!window.confirm("¿Borrar esta respuesta del historial?")) return;
    setDeleting(id);
    setError("");
    try {
      const response = await fetch(`/api/history?id=${id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("No pudimos borrar esta respuesta.");
      setAnalyses((current) => current.filter((item) => item.id !== id));
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "No pudimos borrar esta respuesta.",
      );
    } finally {
      setDeleting("");
    }
  }

  async function deleteAll() {
    if (
      !analyses.length ||
      !window.confirm("¿Borrar todo tu historial? Esta acción no se puede deshacer.")
    ) {
      return;
    }

    setDeleting("all");
    setError("");
    try {
      const response = await fetch("/api/history?all=true", {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("No pudimos borrar el historial.");
      setAnalyses([]);
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "No pudimos borrar el historial.",
      );
    } finally {
      setDeleting("");
    }
  }

  if (!analyses.length) {
    return (
      <section className="history-empty">
        <span>
          <History size={31} aria-hidden="true" />
        </span>
        <h2>Todavía no hay respuestas guardadas.</h2>
        <p>Tu primer análisis va a aparecer acá automáticamente.</p>
        <Link className="button button-primary button-small" href="/crear">
          Crear una respuesta
        </Link>
      </section>
    );
  }

  return (
    <section>
      <div className="history-toolbar">
        <p>{analyses.length} análisis guardados</p>
        <button
          type="button"
          className="danger-link"
          onClick={deleteAll}
          disabled={deleting === "all"}
        >
          <Trash2 size={16} aria-hidden="true" />
          {deleting === "all" ? "Borrando…" : "Borrar todo"}
        </button>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="history-list">
        {analyses.map((analysis) => {
          const style = RESPONSE_STYLES.find(
            (item) => item.id === analysis.style,
          );
          return (
            <article className="history-card" key={analysis.id}>
              <div className="history-card-head">
                <span className="history-mode">
                  {analysis.mode === "chat" ? (
                    <MessageCircle size={18} aria-hidden="true" />
                  ) : (
                    <Sparkles size={18} aria-hidden="true" />
                  )}
                </span>
                <div className="history-title">
                  <div>
                    <span>{style?.emoji}</span>
                    <strong>{style?.label ?? analysis.style}</strong>
                    <small>
                      {analysis.mode === "chat" ? "Chat" : "Insta Story"}
                    </small>
                  </div>
                  <time dateTime={analysis.created_at}>
                    {DATE_FORMATTER.format(new Date(analysis.created_at))}
                  </time>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => void deleteOne(analysis.id)}
                  disabled={deleting === analysis.id}
                  aria-label="Borrar este análisis"
                >
                  <Trash2 size={17} aria-hidden="true" />
                </button>
              </div>

              <p className="history-situation">{analysis.situation}</p>
              {analysis.goal && (
                <p className="history-goal">
                  <strong>Objetivo:</strong> {analysis.goal}
                </p>
              )}

              <div className="history-alternatives">
                {analysis.alternatives.map((alternative, index) => {
                  const text = alternative.messages.join("\n");
                  const key = `${analysis.id}-${index}`;
                  return (
                    <div className="history-alternative" key={text}>
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      <div>
                        {alternative.messages.map((message) => (
                          <p key={message}>{message}</p>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="copy-part"
                        onClick={() => void handleCopy(key, text)}
                        aria-label={`Copiar opción ${index + 1}`}
                      >
                        {copied === key ? (
                          <Check size={16} aria-hidden="true" />
                        ) : (
                          <Copy size={16} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
