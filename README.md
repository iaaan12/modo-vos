![ModoVos: respuestas de chat que suenan a vos](.github/cover.webp)

# ModoVos

[![CI](https://github.com/iaaan12/modo-vos/actions/workflows/ci.yml/badge.svg)](https://github.com/iaaan12/modo-vos/actions/workflows/ci.yml)

**Stack:** Next.js 16, React 19, TypeScript, Supabase (Auth, Postgres y RLS), Groq y NVIDIA NIM.

ModoVos analiza una captura de chat o una historia de Instagram y genera tres
respuestas breves con el estilo de escritura de cada usuario.

## Alcance de la primera versión

- acceso exclusivo con Google mediante Supabase Auth;
- perfil individual aprendido desde exportaciones `.txt` de WhatsApp;
- procesamiento local que descarta los mensajes de la otra persona;
- modos Chat e Insta Story;
- cinco estilos de respuesta;
- exactamente tres alternativas breves seleccionadas por filtros y ranking local;
- historial privado sin capturas ni transcripciones;
- Groq para visión y NVIDIA MiniMax M3 para redacción multimodal;
- despliegue en Vercel y Supabase Free.

## Privacidad

Los archivos de WhatsApp se leen en el navegador. Antes de llamar a la API se
seleccionan únicamente los mensajes del participante que el usuario identificó
como propio. El servidor envía una muestra limitada a NVIDIA, guarda reglas
abstractas y no persiste mensajes reales.

Las capturas se comprimen en el navegador y se usan de forma efímera durante
la solicitud. Groq extrae el contexto visual y MiniMax M3 redacta seis candidatos
internos; los filtros locales eligen tres. Ni la captura
ni la transcripción se persisten. Supabase solo conserva modo, estilo, objetivo
opcional, lectura breve, respuestas, modelo, versión de perfil y fecha.

## Desarrollo

Requiere Node.js 20 o superior y pnpm.

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Variables:

```text
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
NVIDIA_API_KEY
NVIDIA_BASE_URL
NVIDIA_MODEL
NVIDIA_ANALYSIS_MODEL
NVIDIA_ANALYSIS_FALLBACK_MODEL
NVIDIA_PROFILE_MODEL
NVIDIA_WRITING_MODEL
NVIDIA_WRITING_FALLBACK_MODEL
NVIDIA_JUDGE_MODEL
NVIDIA_JUDGE_FALLBACK_MODEL
GROQ_API_KEY
GROQ_BASE_URL
GROQ_VISION_MODEL
GROQ_FAST_WRITING_MODEL
GROQ_PIPELINE_ENABLED
NVIDIA_HYBRID_WRITING_MODEL
NVIDIA_PIPELINE_LEGACY
NEXT_PUBLIC_SITE_URL
```

`NVIDIA_API_KEY` es solo de servidor. Nunca debe usar el prefijo
`NEXT_PUBLIC_`. Las variables `NVIDIA_*_MODEL` permiten separar el modelo que
lee capturas, el que construye el perfil y los redactores. Las variables
`*_FALLBACK_MODEL` definen las reservas del pipeline anterior; si se omiten
los modelos principales, se usa `NVIDIA_MODEL`. `NVIDIA_PIPELINE_LEGACY=1`
existe sólo como rollback de emergencia durante el despliegue inicial.

Con `GROQ_PIPELINE_ENABLED=1`, la ruta vigente usa Qwen 3.6 en Groq para visión,
`minimaxai/minimax-m3` para redacción con un máximo de 60 segundos y Qwen como
respaldo rápido. `GROQ_API_KEY` y `NVIDIA_API_KEY` son secretos de servidor.

## Supabase

La migración inicial está en
`supabase/migrations/20260716224858_initial_schema.sql`. Las tres tablas tienen
RLS, políticas por propietario y permisos explícitos para `authenticated`.

```bash
pnpm exec supabase login
pnpm exec supabase link --project-ref <project-ref>
pnpm exec supabase db push
pnpm exec supabase test db
```

Para Google OAuth:

1. crear un cliente OAuth Web en Google Cloud;
2. usar `https://<project-ref>.supabase.co/auth/v1/callback` como URI autorizada;
3. habilitar Google en Supabase Auth con ese Client ID y Client Secret;
4. definir la URL de Vercel como Site URL;
5. autorizar `http://localhost:3000/auth/callback` y
   `https://<dominio>/auth/callback` en Redirect URLs.

La aplicación no solicita permisos de Gmail: solo identidad básica
`openid`, `email` y `profile`.

## Calidad

```bash
pnpm lint
pnpm typecheck
pnpm test:run
pnpm build
pnpm qa:hybrid
```

`pnpm check` ejecuta los cuatro controles en secuencia.

## Despliegue

El proyecto se enlaza una vez con Vercel y luego se cargan las variables en
Production, Preview y Development.

```bash
pnpm dlx vercel@latest link
pnpm dlx vercel@latest env pull .env.local --yes
pnpm dlx vercel@latest --prod
```

Los secretos se administran en Vercel y nunca se incluyen en Git.
