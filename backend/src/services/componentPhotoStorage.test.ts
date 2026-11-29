import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../errors/ApiError.js";
import {
  componentPhotoStorage,
  MAX_COMPONENT_PHOTO_BYTES,
  validateComponentPhoto,
} from "./componentPhotoStorage.js";

let storageDirectory: string | null = null;

afterEach(async () => {
  vi.unstubAllEnvs();
  if (storageDirectory) {
    await rm(storageDirectory, { recursive: true, force: true });
    storageDirectory = null;
  }
});

describe("component photo storage", () => {
  it("writes validated images using generated names in the configured directory", async () => {
    storageDirectory = await mkdtemp(join(tmpdir(), "gate-component-photo-"));
    vi.stubEnv("PHOTO_STORAGE_PATH", storageDirectory);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    const { buffer, mediaType } = validateComponentPhoto(png, "image/png");
    const photoPath = await componentPhotoStorage.store(buffer, mediaType);
    const filename = photoPath.split("/").at(-1);
    if (!filename) throw new Error("Generated photo path has no filename");
    const storedFile = join(storageDirectory, filename);

    expect(photoPath).toMatch(/^\/api\/component-photos\/[0-9a-f-]{36}\.png$/);
    expect(await readFile(storedFile)).toEqual(png);
    await componentPhotoStorage.remove(photoPath);
    await expect(readFile(storedFile)).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("rejects unsupported, mismatched, and oversized image uploads", () => {
    const pngSignature = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const oversizedPng = Buffer.alloc(MAX_COMPONENT_PHOTO_BYTES + 1);
    pngSignature.copy(oversizedPng);

    expect(() => validateComponentPhoto(pngSignature, "image/svg+xml")).toThrow(
      expect.objectContaining({ code: "UNSUPPORTED_IMAGE_TYPE" }),
    );
    expect(() => validateComponentPhoto(pngSignature, "image/jpeg")).toThrow(
      expect.objectContaining({ code: "INVALID_IMAGE" }),
    );
    expect(() => validateComponentPhoto(oversizedPng, "image/png")).toThrow(
      expect.objectContaining({ status: 413 }),
    );
    expect(() => validateComponentPhoto(null, "image/png")).toThrow(ApiError);
  });
});
