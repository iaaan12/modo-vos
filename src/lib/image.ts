"use client";

const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 170_000;
const MAX_DIMENSION = 1600;

export type CompressedScreenshot = {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
};

function canvasToBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("No pudimos comprimir esta imagen.")),
      "image/jpeg",
      quality,
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () =>
      reject(new Error("No pudimos leer la imagen comprimida."));
    reader.readAsDataURL(blob);
  });
}

export async function compressScreenshot(
  file: File,
): Promise<CompressedScreenshot> {
  if (!ACCEPTED_TYPES.has(file.type)) {
    throw new Error("Usá una captura JPG, PNG o WEBP.");
  }

  if (file.size > MAX_INPUT_BYTES) {
    throw new Error("La imagen original no puede superar los 15 MB.");
  }

  const bitmap = await createImageBitmap(file);
  const initialScale = Math.min(
    1,
    MAX_DIMENSION / Math.max(bitmap.width, bitmap.height),
  );
  if (initialScale === 1 && file.size <= MAX_OUTPUT_BYTES) {
    const { width, height } = bitmap;
    bitmap.close();
    return {
      dataUrl: await blobToDataUrl(file),
      width,
      height,
      bytes: file.size,
    };
  }

  let width = Math.max(1, Math.round(bitmap.width * initialScale));
  let height = Math.max(1, Math.round(bitmap.height * initialScale));
  let quality = 0.92;
  let blob: Blob | null = null;

  for (let attempt = 0; attempt < 14; attempt += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });

    if (!context) {
      bitmap.close();
      throw new Error("Tu navegador no pudo preparar la captura.");
    }

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    blob = await canvasToBlob(canvas, quality);

    if (blob.size <= MAX_OUTPUT_BYTES) break;

    if (quality > 0.64) {
      quality -= 0.08;
    } else {
      width = Math.max(1, Math.round(width * 0.85));
      height = Math.max(1, Math.round(height * 0.85));
      quality = 0.78;
    }
  }

  bitmap.close();

  if (!blob || blob.size > MAX_OUTPUT_BYTES) {
    throw new Error(
      "La captura sigue siendo demasiado pesada. Probá recortándola.",
    );
  }

  return {
    dataUrl: await blobToDataUrl(blob),
    width,
    height,
    bytes: blob.size,
  };
}
