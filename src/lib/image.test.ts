import { afterEach, describe, expect, it, vi } from "vitest";
import { compressScreenshot } from "@/lib/image";

describe("compressScreenshot", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("preserva una captura PNG que ya cumple tamaño y dimensiones", async () => {
    const close = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({
        width: 1424,
        height: 764,
        close,
      }),
    );
    const file = new File(
      [new Uint8Array(62_237)],
      "instagram-chat.png",
      { type: "image/png" },
    );

    const result = await compressScreenshot(file);

    expect(result).toMatchObject({
      width: 1424,
      height: 764,
      bytes: 62_237,
    });
    expect(result.dataUrl).toMatch(/^data:image\/png;base64,/);
    expect(close).toHaveBeenCalledOnce();
  });
});
