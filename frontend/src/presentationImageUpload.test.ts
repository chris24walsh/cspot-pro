// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { preparePresentationImage, PRESENTATION_IMAGE_UPLOAD_BYTES } from "./presentationImageUpload";

const draw = vi.fn();
let encode: import("vitest").MockInstance<[callback: BlobCallback, type?: string, quality?: number], void>;
const revoke = vi.fn();
beforeEach(() => {
  vi.stubGlobal("Image", class {
    naturalWidth = 6000; naturalHeight = 4000;
    onload: (() => void) | null = null;
    set src(_value: string) { queueMicrotask(() => this.onload?.()); }
  });
  vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:source"), revokeObjectURL: revoke });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: draw } as unknown as CanvasRenderingContext2D);
  encode = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback, type) => callback(new Blob([new Uint8Array(1000)], { type })));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
const large = (type = "image/jpeg") => new File([new Uint8Array(PRESENTATION_IMAGE_UPLOAD_BYTES + 1)], "Christmas.png", { type, lastModified: 123 });

it("keeps small images and animated/vector files unchanged", async () => {
  for (const file of [new File(["small"], "small.png", { type: "image/png" }), large("image/gif"), large("image/svg+xml")]) {
    expect(await preparePresentationImage(file)).toBe(file);
  }
  expect(encode).not.toHaveBeenCalled();
});

it("reduces large photos while retaining aspect ratio and file metadata", async () => {
  const result = await preparePresentationImage(large());
  expect(result.type).toBe("image/jpeg");
  expect(result.name).toBe("Christmas.jpg");
  expect(result.lastModified).toBe(123);
  expect(result.size).toBeLessThanOrEqual(PRESENTATION_IMAGE_UPLOAD_BYTES);
  expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 0, 3840, 2560);
  expect(revoke).toHaveBeenCalledWith("blob:source");
});

it("uses a transparency-preserving format for PNG backgrounds", async () => {
  const result = await preparePresentationImage(large("image/png"));
  expect(result.name).toBe("Christmas.webp");
  expect(result.type).toBe("image/webp");
});

it("tries lower quality before reducing image dimensions", async () => {
  encode.mockImplementationOnce((callback: BlobCallback) => callback(new Blob([new Uint8Array(PRESENTATION_IMAGE_UPLOAD_BYTES + 1)], { type: "image/jpeg" })));
  await preparePresentationImage(large());
  expect(encode.mock.calls.map(call => call[2])).toEqual([0.88, 0.75]);
  expect(draw).toHaveBeenCalledTimes(1);
});

it("handles browsers that fall back to PNG by resizing instead of discarding transparency", async () => {
  encode.mockImplementationOnce((callback: BlobCallback) => callback(new Blob([new Uint8Array(PRESENTATION_IMAGE_UPLOAD_BYTES + 1)], { type: "image/png" })));
  const result = await preparePresentationImage(large("image/png"));
  expect(draw).toHaveBeenLastCalledWith(expect.anything(), 0, 0, 2880, 1920);
  expect(result.size).toBeLessThanOrEqual(PRESENTATION_IMAGE_UPLOAD_BYTES);
});

it("reports failed encoding and releases the source image", async () => {
  encode.mockImplementation((callback: BlobCallback) => callback(null));
  await expect(preparePresentationImage(large())).rejects.toThrow("could not compress");
  expect(revoke).toHaveBeenCalledOnce();
});


it("reports unreadable images and releases their source URL", async () => {
  vi.stubGlobal("Image", class {
    onerror: (() => void) | null = null;
    set src(_value: string) { queueMicrotask(() => this.onerror?.()); }
  });
  await expect(preparePresentationImage(large())).rejects.toThrow("could not be opened");
  expect(revoke).toHaveBeenCalledOnce();
});
