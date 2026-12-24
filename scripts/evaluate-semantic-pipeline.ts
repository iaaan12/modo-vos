import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { ModeSchema, ResponseStyleSchema } from "../src/lib/domain";
import { analyzeScreenshotWithProviders } from "../src/lib/ai-provider";

const MIME_BY_EXTENSION: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

async function main() {
  const [imageArgument, modeArgument, styleArgument, ...goalParts] =
    process.argv.slice(2);
  if (!imageArgument || !modeArgument || !styleArgument) {
    throw new Error(
      "Uso: pnpm qa:semantic <captura> <chat|story> <estilo> [objetivo]",
    );
  }

  const mode = ModeSchema.parse(modeArgument);
  const style = ResponseStyleSchema.parse(styleArgument);
  const imagePath = resolve(imageArgument);
  const mimeType = MIME_BY_EXTENSION[extname(imagePath).toLowerCase()];
  if (!mimeType) {
    throw new Error("La captura debe ser JPEG, PNG o WebP.");
  }

  const bytes = await readFile(imagePath);
  const imageDataUrl = `data:${mimeType};base64,${bytes.toString("base64")}`;
  const startedAt = Date.now();
  const result = await analyzeScreenshotWithProviders({
    imageDataUrl,
    mode,
    style,
    goal: goalParts.join(" "),
    profile: null,
  });

  console.log(
    JSON.stringify(
      {
        durationMs: Date.now() - startedAt,
        model: result.model,
        analysis: result.data,
      },
      null,
      2,
    ),
  );
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
