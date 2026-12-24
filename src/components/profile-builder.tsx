"use client";

import { useState } from "react";
import {
  Check,
  FileText,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import type { WritingStyleRules } from "@/lib/domain";
import {
  buildStylePayload,
  parseWhatsappExport,
  type ParsedWhatsappExport,
} from "@/lib/whatsapp";

type ProfileView = {
  displayName: string;
  version: number;
  sourceMessageCount: number;
  styleRules: WritingStyleRules;
  updatedAt: string;
};

type ProfileBuilderProps = {
  initialProfile: ProfileView | null;
};

function mergeExports(exports: ParsedWhatsappExport[]) {
  const messages = exports.flatMap((item) => item.messages);
  const counts = new Map<string, number>();
  for (const message of messages) {
    counts.set(message.author, (counts.get(message.author) ?? 0) + 1);
  }

  return {
    messages,
    participants: [...counts.entries()]
      .map(([name, count]) => ({ name, messages: count }))
      .sort((a, b) => b.messages - a.messages),
  };
}

export function ProfileBuilder({ initialProfile }: ProfileBuilderProps) {
  const [profile, setProfile] = useState(initialProfile);
  const [parsed, setParsed] = useState<ParsedWhatsappExport | null>(null);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [ownName, setOwnName] = useState("");
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setReading(true);
    setError("");

    try {
      const selected = Array.from(files).slice(0, 6);
      if (selected.some((file) => !file.name.toLowerCase().endsWith(".txt"))) {
        throw new Error("Elegí exportaciones de WhatsApp en formato .txt.");
      }
      if (selected.some((file) => file.size > 10 * 1024 * 1024)) {
        throw new Error("Cada archivo debe pesar menos de 10 MB.");
      }

      const parsedFiles = await Promise.all(
        selected.map(async (file) => parseWhatsappExport(await file.text())),
      );
      const combined = mergeExports(parsedFiles);

      if (!combined.messages.length || combined.participants.length < 1) {
        throw new Error(
          "No encontramos mensajes en esas exportaciones de WhatsApp.",
        );
      }

      setParsed(combined);
      setFileNames(selected.map((file) => file.name));
      setOwnName(combined.participants[0]?.name ?? "");
    } catch (fileError) {
      setParsed(null);
      setFileNames([]);
      setOwnName("");
      setError(
        fileError instanceof Error
          ? fileError.message
          : "No pudimos leer esos archivos.",
      );
    } finally {
      setReading(false);
    }
  }

  async function createProfile() {
    if (!parsed || !ownName || saving) return;
    setSaving(true);
    setError("");

    try {
      const payload = buildStylePayload(parsed, ownName);
      const response = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as {
        profile?: {
          display_name: string;
          version: number;
          source_message_count: number;
          style_rules: WritingStyleRules;
          updated_at: string;
        };
        error?: string;
      };

      if (!response.ok || !result.profile) {
        throw new Error(
          result.error || "No pudimos construir tu perfil de escritura.",
        );
      }

      setProfile({
        displayName: result.profile.display_name,
        version: result.profile.version,
        sourceMessageCount: result.profile.source_message_count,
        styleRules: result.profile.style_rules,
        updatedAt: result.profile.updated_at,
      });
      setParsed(null);
      setFileNames([]);
      setOwnName("");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "No pudimos construir tu perfil de escritura.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function deleteProfile() {
    if (
      !profile ||
      !window.confirm(
        "¿Borrar tu perfil de estilo? Tu historial no se va a eliminar.",
      )
    ) {
      return;
    }

    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/profile", { method: "DELETE" });
      if (!response.ok) throw new Error("No pudimos borrar el perfil.");
      setProfile(null);
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "No pudimos borrar el perfil.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="profile-layout">
      <section className="profile-import-card">
        <div className="import-heading">
          <span className="large-step">01</span>
          <div>
            <h2>Subí tus exportaciones</h2>
            <p>
              Podés elegir uno o varios chats. El análisis sucede desde tu
              navegador.
            </p>
          </div>
        </div>

        <input
          className="visually-hidden"
          id="whatsapp-exports"
          name="whatsapp-exports"
          type="file"
          accept=".txt,text/plain"
          multiple
          onChange={(event) => void handleFiles(event.target.files)}
        />
        <label className="chat-upload" htmlFor="whatsapp-exports">
          {reading ? (
            <LoaderCircle className="spin" size={28} aria-hidden="true" />
          ) : (
            <Upload size={28} aria-hidden="true" />
          )}
          <strong>
            {reading ? "Leyendo localmente…" : "Elegir chats de WhatsApp"}
          </strong>
          <small>Hasta 6 archivos .txt · no se suben completos</small>
        </label>

        {fileNames.length > 0 && (
          <div className="selected-files">
            {fileNames.map((name) => (
              <span key={name}>
                <FileText size={15} aria-hidden="true" />
                {name}
              </span>
            ))}
          </div>
        )}

        {parsed && (
          <div className="identity-step">
            <div className="import-heading compact">
              <span className="large-step">02</span>
              <div>
                <h2>¿Quién sos vos?</h2>
                <p>
                  Solo los mensajes de este participante se usan para crear el
                  perfil.
                </p>
              </div>
            </div>
            <label className="select-field">
              <span>Elegí tu nombre en los chats</span>
              <select
                name="own-name"
                autoComplete="off"
                value={ownName}
                onChange={(event) => setOwnName(event.target.value)}
              >
                {parsed.participants.map((participant) => (
                  <option key={participant.name} value={participant.name}>
                    {participant.name} · {participant.messages} mensajes
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="button button-primary profile-submit"
              onClick={createProfile}
              disabled={!ownName || saving}
            >
              {saving ? (
                <LoaderCircle className="spin" size={19} aria-hidden="true" />
              ) : profile ? (
                <RefreshCw size={19} aria-hidden="true" />
              ) : (
                <Check size={19} aria-hidden="true" />
              )}
              {saving
                ? "Aprendiendo tu estilo…"
                : profile
                  ? "Actualizar mi Modo Vos"
                  : "Crear mi Modo Vos"}
            </button>
          </div>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="privacy-explainer">
          <ShieldCheck size={25} aria-hidden="true" />
          <div>
            <strong>Qué sale de tu navegador</strong>
            <p>
              Únicamente una selección de tus mensajes y métricas de escritura.
              Los mensajes de la otra persona se descartan antes.
            </p>
          </div>
        </div>
      </section>

      <aside className="profile-summary">
        {profile ? (
          <>
            <div className="profile-summary-top">
              <span className="profile-check">
                <Check size={23} aria-hidden="true" />
              </span>
              <div>
                <p>Modo vos activo</p>
                <h2>{profile.displayName}</h2>
                <small>
                  versión {profile.version} · aprendida de{" "}
                  {profile.sourceMessageCount} mensajes propios
                </small>
              </div>
            </div>

            <blockquote>{profile.styleRules.voiceSummary}</blockquote>

            <dl className="style-facts">
              <div>
                <dt>Largo</dt>
                <dd>{profile.styleRules.preferredLength.replace("_", " ")}</dd>
              </div>
              <div>
                <dt>Partes</dt>
                <dd>hasta {profile.styleRules.messageParts}</dd>
              </div>
              <div>
                <dt>Coqueteo</dt>
                <dd>{profile.styleRules.flirtIntensity}</dd>
              </div>
            </dl>

            <div className="rules-list">
              <h3>Lo que vamos a respetar</h3>
              {profile.styleRules.do.slice(0, 4).map((rule) => (
                <span key={rule}>
                  <Check size={14} aria-hidden="true" />
                  {rule}
                </span>
              ))}
            </div>

            <button
              type="button"
              className="danger-link"
              onClick={deleteProfile}
              disabled={saving}
            >
              <Trash2 size={16} aria-hidden="true" />
              Borrar perfil de estilo
            </button>
          </>
        ) : (
          <div className="empty-profile">
            <span>
              <LockKeyhole size={28} aria-hidden="true" />
            </span>
            <h2>Tu estilo, convertido en reglas.</h2>
            <p>
              No vas a ver mensajes privados acá. Cuando termine el análisis,
              solo queda una guía abstracta para escribir como vos.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
