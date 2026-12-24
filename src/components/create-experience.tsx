"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  MessageCircle,
  Sparkles,
  Trash2,
  WandSparkles,
} from "lucide-react";
import clsx from "clsx";
import {
  RESPONSE_STYLES,
  StoredAnalysisSchema,
  type Mode,
  type ResponseStyle,
  type StoredAnalysis,
} from "@/lib/domain";
import {
  compressScreenshot,
  type CompressedScreenshot,
} from "@/lib/image";
import { ResultCards } from "@/components/result-cards";

type CreateExperienceProps = {
  hasProfile: boolean;
};

export function CreateExperience({ hasProfile }: CreateExperienceProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLElement>(null);
  const [mode, setMode] = useState<Mode>("chat");
  const [style, setStyle] = useState<ResponseStyle>("divertido");
  const [goal, setGoal] = useState("");
  const [screenshot, setScreenshot] =
    useState<CompressedScreenshot | null>(null);
  const [fileName, setFileName] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [analysis, setAnalysis] = useState<StoredAnalysis | null>(null);

  useEffect(() => {
    function isEditableTarget(node: EventTarget | null): boolean {
      if (!(node instanceof Element)) return false;
      const element = node as HTMLElement;
      if (element.isContentEditable) return true;
      const tag = element.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    }

    function findImageIn(items: DataTransferItemList | null): File | null {
      if (!items) return null;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) return file;
        }
      }
      return null;
    }

    function handlePaste(event: ClipboardEvent) {
      const file = findImageIn(event.clipboardData?.items ?? null);
      if (!file) return;
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
      void prepareFile(file);
    }

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  useEffect(() => {
    if (!analysis || !window.matchMedia("(max-width: 940px)").matches) return;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.requestAnimationFrame(() => {
      resultRef.current?.scrollIntoView({
        behavior: reducedMotion ? "auto" : "smooth",
        block: "start",
      });
    });
  }, [analysis]);

  async function prepareFile(file: File | undefined) {
    if (!file) return;
    setPreparing(true);
    setError("");
    setAnalysis(null);

    try {
      const prepared = await compressScreenshot(file);
      setScreenshot(prepared);
      setFileName(file.name);
    } catch (fileError) {
      setScreenshot(null);
      setFileName("");
      setError(
        fileError instanceof Error
          ? fileError.message
          : "No pudimos preparar la captura.",
      );
    } finally {
      setPreparing(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void prepareFile(event.dataTransfer.files[0]);
  }

  function removeScreenshot() {
    setScreenshot(null);
    setFileName("");
    setAnalysis(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleSubmit() {
    if (!screenshot || submitting) return;
    setSubmitting(true);
    setError("");
    setAnalysis(null);

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          style,
          goal: goal.trim(),
          imageDataUrl: screenshot.dataUrl,
        }),
      });
      const payload = (await response.json()) as {
        analysis?: unknown;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error || "No pudimos analizar la captura.");
      }

      setAnalysis(StoredAnalysisSchema.parse(payload.analysis));
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "No pudimos analizar la captura.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="create-layout">
      <section className="creation-card" aria-busy={submitting}>
        <div className="mode-switch" aria-label="Tipo de captura">
          <button
            type="button"
            className={clsx(mode === "chat" && "is-active")}
            onClick={() => setMode("chat")}
            aria-pressed={mode === "chat"}
          >
            <MessageCircle size={18} aria-hidden="true" />
            Chat
          </button>
          <button
            type="button"
            className={clsx(mode === "story" && "is-active")}
            onClick={() => setMode("story")}
            aria-pressed={mode === "story"}
          >
            <Sparkles size={18} aria-hidden="true" />
            Insta Story
          </button>
        </div>

        <div className="form-section">
          <div className="section-title">
            <span>1</span>
            <div>
              <h2>Subí la captura</h2>
              <p>Una imagen de {mode === "chat" ? "tu chat" : "la historia"}</p>
            </div>
          </div>

          <input
            ref={inputRef}
            className="visually-hidden"
            id="screenshot"
            name="screenshot"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => void prepareFile(event.target.files?.[0])}
          />

          {screenshot ? (
            <div className="screenshot-preview">
              <Image
                src={screenshot.dataUrl}
                alt="Vista previa de la captura elegida"
                width={screenshot.width}
                height={screenshot.height}
                unoptimized
              />
              <div className="screenshot-meta">
                <div>
                  <strong>{fileName}</strong>
                  <small>
                    {(screenshot.bytes / 1024).toFixed(0)} KB · lista para
                    analizar
                  </small>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  onClick={removeScreenshot}
                  aria-label="Quitar captura"
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <div
              className={clsx("drop-zone", dragging && "is-dragging")}
              onDragEnter={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
            >
              <span className="upload-icon">
                {preparing ? (
                  <LoaderCircle
                    className="spin"
                    size={28}
                    aria-hidden="true"
                  />
                ) : (
                  <ImagePlus size={28} aria-hidden="true" />
                )}
              </span>
              <strong>
                {preparing ? "Preparando captura…" : "Arrastrá, pegá o elegí una imagen"}
              </strong>
              <p>JPG, PNG o WEBP · se comprime antes de subir</p>
              <p className="paste-hint">o pegá con <kbd>Ctrl</kbd> + <kbd>V</kbd> / <kbd>⌘</kbd> + <kbd>V</kbd></p>
              <label className="button button-small button-cream" htmlFor="screenshot">
                Elegir captura
              </label>
            </div>
          )}
        </div>

        <div className="form-section">
          <div className="section-title">
            <span>2</span>
            <div>
              <h2>Elegí el modo de respuesta</h2>
              <p>La energía que querés transmitir</p>
            </div>
          </div>
          <div className="style-grid">
            {RESPONSE_STYLES.map((item) => (
              <button
                type="button"
                key={item.id}
                className={clsx(
                  "style-option",
                  style === item.id && "is-active",
                )}
                onClick={() => setStyle(item.id)}
                aria-pressed={style === item.id}
              >
                <span>{item.emoji}</span>
                <strong>{item.label}</strong>
                <small>{item.description}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="form-section">
          <div className="section-title">
            <span>3</span>
            <div>
              <h2>¿Qué querés lograr?</h2>
              <p>Opcional, pero ayuda a afinar el resultado</p>
            </div>
          </div>
          <label className="goal-field">
            <span className="visually-hidden">Objetivo opcional</span>
            <textarea
              value={goal}
              name="goal"
              autoComplete="off"
              onChange={(event) => setGoal(event.target.value.slice(0, 300))}
              placeholder={
                mode === "chat"
                  ? "Ej: proponer vernos sin quedar intenso…"
                  : "Ej: iniciar conversación sin responder con lo típico…"
              }
              rows={3}
            />
            <small>{goal.length}/300</small>
          </label>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <button
          type="button"
          className="button button-primary analyze-button"
          disabled={!screenshot || preparing || submitting}
          onClick={handleSubmit}
        >
          {submitting ? (
            <LoaderCircle className="spin" size={20} aria-hidden="true" />
          ) : (
            <WandSparkles size={20} aria-hidden="true" />
          )}
          {submitting ? "Leyendo el contexto…" : "Dame tres respuestas"}
        </button>

        <p className="generation-note">
          Leemos el contexto, aplicamos el modo y recién después copiamos tu
          forma de hablar.
        </p>

        <p className="privacy-line">
          <LockKeyhole size={15} aria-hidden="true" />
          La captura no se guarda en tu historial.
        </p>
      </section>

      <aside
        ref={resultRef}
        className={clsx("result-column", !analysis && "is-empty")}
      >
        {analysis ? (
          <ResultCards
            analysis={analysis}
            onRegenerate={() => void handleSubmit()}
            onNewScreenshot={removeScreenshot}
          />
        ) : (
          <div className="empty-result">
            <span>
              <WandSparkles size={28} aria-hidden="true" />
            </span>
            <h2>Acá aparecen tus respuestas</h2>
            <p>
              {hasProfile
                ? "Ya tenemos tu estilo. Solo falta la captura."
                : "Podés empezar ahora o importar tus chats para afinar tu voz."}
            </p>
            {!hasProfile && (
              <Link href="/perfil" className="text-link">
                Crear mi Modo Vos →
              </Link>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
