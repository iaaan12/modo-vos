"use client";

import { useState } from "react";
import { Check, Copy, ImagePlus, RefreshCw, Sparkles } from "lucide-react";
import type { StoredAnalysis } from "@/lib/domain";

type ResultCardsProps = {
  analysis: StoredAnalysis;
  onRegenerate?: () => void;
  onNewScreenshot?: () => void;
};

const ALTERNATIVE_LABELS = [
  { title: "Natural", detail: "fácil de mandar" },
  { title: "Más creativa", detail: "otro ángulo" },
  { title: "Con más juego", detail: "la que más arriesga" },
] as const;

async function copyText(text: string) {
  await navigator.clipboard.writeText(text);
}

export function ResultCards({
  analysis,
  onRegenerate,
  onNewScreenshot,
}: ResultCardsProps) {
  const [copied, setCopied] = useState("");

  async function handleCopy(key: string, text: string) {
    await copyText(text);
    setCopied(key);
    window.setTimeout(() => setCopied(""), 1_600);
  }

  return (
    <section className="results-panel" aria-live="polite">
      <p className="visually-hidden" role="status">
        {copied ? "Respuesta copiada" : ""}
      </p>
      <div className="results-heading">
        <span className="results-icon">
          <Sparkles size={21} aria-hidden="true" />
        </span>
        <div>
          <p>Lectura rápida</p>
          <h2>{analysis.situation}</h2>
        </div>
      </div>

      <div className="alternatives-list">
        {analysis.alternatives.map((alternative, alternativeIndex) => {
          const allText = alternative.messages.join("\n");
          const fullKey = `all-${alternativeIndex}`;
          const label = ALTERNATIVE_LABELS[alternativeIndex];

          return (
            <article
              className="alternative-card"
              key={`${analysis.id}-${allText}`}
            >
              <div className="alternative-topline">
                <div>
                  <span>{label?.title ?? `Opción ${alternativeIndex + 1}`}</span>
                  {label ? <small>{label.detail}</small> : null}
                </div>
                <button
                  type="button"
                  className="copy-full"
                  onClick={() => handleCopy(fullKey, allText)}
                >
                  {copied === fullKey ? (
                    <Check size={16} aria-hidden="true" />
                  ) : (
                    <Copy size={16} aria-hidden="true" />
                  )}
                  {copied === fullKey ? "Copiada" : "Copiar todo"}
                </button>
              </div>

              <div className="message-parts">
                {alternative.messages.map((message) => {
                  const messageKey = `${alternativeIndex}-${message}`;
                  return (
                    <div className="suggested-message" key={messageKey}>
                      <p>{message}</p>
                      <button
                        type="button"
                        className="copy-part"
                        onClick={() => handleCopy(messageKey, message)}
                        aria-label={`Copiar: ${message}`}
                      >
                        {copied === messageKey ? (
                          <Check size={15} aria-hidden="true" />
                        ) : (
                          <Copy size={15} aria-hidden="true" />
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

      {onRegenerate || onNewScreenshot ? (
        <div className="result-actions">
          {onRegenerate ? (
            <button type="button" className="result-action" onClick={onRegenerate}>
              <RefreshCw size={17} aria-hidden="true" />
              Generar otras
            </button>
          ) : null}
          {onNewScreenshot ? (
            <button
              type="button"
              className="result-action"
              onClick={onNewScreenshot}
            >
              <ImagePlus size={17} aria-hidden="true" />
              Otra captura
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
