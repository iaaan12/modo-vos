import { ArrowRight, LockKeyhole, Sparkles, WandSparkles } from "lucide-react";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { GoogleLoginButton } from "@/components/google-login-button";
import { getCurrentUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";

type HomePageProps = {
  searchParams: Promise<{ auth?: string; login?: string }>;
};

export default async function HomePage({ searchParams }: HomePageProps) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const configured = isSupabaseConfigured();

  return (
    <main className="landing" id="main-content">
      <header className="landing-header page-width">
        <Brand />
        {user ? (
          <Link className="button button-small button-ink" href="/crear">
            Abrir mi espacio
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        ) : (
          <span className="privacy-mini">
            <LockKeyhole size={15} aria-hidden="true" />
            Privado por defecto
          </span>
        )}
      </header>

      <section className="hero page-width">
        <div className="hero-copy">
          <span className="eyebrow">
            <Sparkles size={16} aria-hidden="true" />
            Tu copiloto para ese mensaje
          </span>
          <h1>
            Respondé como vos,
            <br />
            <em>incluso cuando no sabés qué decir.</em>
          </h1>
          <p className="hero-lead">
            Subí una captura de chat o una historia, elegí la energía y recibí
            tres respuestas que suenan a vos. Sin copiarte una personalidad de
            catálogo.
          </p>

          {params.auth === "error" && (
            <p className="inline-alert" role="alert">
              No pudimos completar el acceso con Google. Volvé a intentarlo.
            </p>
          )}
          {params.login === "required" && (
            <p className="inline-alert" role="status">
              Iniciá sesión para entrar a tu espacio privado.
            </p>
          )}

          <GoogleLoginButton configured={configured} />
          <p className="microcopy">
            Solo usamos Google para identificar tu cuenta. No pedimos acceso a
            Gmail.
          </p>
        </div>

        <div className="hero-demo" aria-label="Ejemplo de respuestas de ModoVos">
          <span className="paper-sticker sticker-yellow">3 opciones</span>
          <div className="demo-kicker">
            <WandSparkles size={18} aria-hidden="true" />
            Modo coqueto
          </div>
          <div className="demo-chat">
            <div className="bubble bubble-them">
              igual no sé si sos tan divertido en persona
            </div>
            <div className="typing-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
          </div>
          <div className="demo-results">
            <article>
              <span>01</span>
              <p>hay una sola forma de comprobarlo</p>
            </article>
            <article>
              <span>02</span>
              <p>te dejo que hagas la investigación de campo</p>
            </article>
            <article>
              <span>03</span>
              <p>en persona tengo mejores efectos especiales</p>
            </article>
          </div>
          <span className="paper-sticker sticker-coral">suena a vos</span>
        </div>
      </section>

      <section className="landing-proof page-width" aria-label="Cómo funciona">
        <article>
          <strong>01</strong>
          <div>
            <h2>Mostranos el contexto</h2>
            <p>Una sola captura de chat o historia. Se procesa y se descarta.</p>
          </div>
        </article>
        <article>
          <strong>02</strong>
          <div>
            <h2>Elegí la vibra</h2>
            <p>Divertido, coqueto, atrevido, romántico o salvavidas.</p>
          </div>
        </article>
        <article>
          <strong>03</strong>
          <div>
            <h2>Copiá la que te cierre</h2>
            <p>Tres opciones breves y listas para mandar.</p>
          </div>
        </article>
      </section>

      <section className="privacy-band">
        <div className="page-width privacy-band-inner">
          <span className="privacy-seal">
            <LockKeyhole size={27} aria-hidden="true" />
          </span>
          <div>
            <h2>Tu forma de hablar es tuya.</h2>
            <p>
              Los chats que importes sirven solo para crear reglas de estilo. No
              guardamos conversaciones, capturas ni mensajes de otras personas.
            </p>
          </div>
        </div>
      </section>

      <footer className="landing-footer page-width">
        <Brand compact />
        <p>Hecho para conversaciones reales, no para hablar como un robot.</p>
      </footer>
    </main>
  );
}
