import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseEnvironment } from "../config/env.js";
import { ApiError } from "../errors/ApiError.js";

export const MAX_COMPONENT_PHOTO_BYTES = 5 * 1024 * 1024;

export type ComponentPhotoMediaType = "image/jpeg" | "image/png" | "image/webp";

export interface ComponentPhotoStorage {
  store(buffer: Buffer, mediaType: ComponentPhotoMediaType): Promise<string>;
  remove(photoPath: string): Promise<void>;
}

const extensions: Record<ComponentPhotoMediaType, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export function getComponentPhotoDirectory(): string {
  return resolve(process.cwd(), parseEnvironment().PHOTO_STORAGE_PATH);
}

function getManagedFilename(photoPath: string): string | null {
  const match =
    /^\/api\/component-photos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp))$/i.exec(
      photoPath,
    );
  return match?.[1] ?? null;
}

export function isManagedComponentPhotoPath(photoPath: string): boolean {
  return getManagedFilename(photoPath) !== null;
}

export function validateComponentPhoto(
  value: unknown,
  contentType: string | undefined,
): { buffer: Buffer; mediaType: ComponentPhotoMediaType } {
  const mediaType = contentType?.split(";")[0]?.trim().toLowerCase();
  if (
    mediaType !== "image/jpeg" &&
    mediaType !== "image/png" &&
    mediaType !== "image/webp"
  ) {
    throw new ApiError(
      415,
      "UNSUPPORTED_IMAGE_TYPE",
      "Upload a JPEG, PNG, or WebP image",
    );
  }

  if (!Buffer.isBuffer(value) || value.length === 0) {
    throw new ApiError(400, "INVALID_IMAGE", "The uploaded image is empty");
  }
  if (value.length > MAX_COMPONENT_PHOTO_BYTES) {
    throw new ApiError(
      413,
      "IMAGE_TOO_LARGE",
      "Image size must not exceed 5 MB",
    );
  }

  const hasValidSignature =
    (mediaType === "image/jpeg" &&
      value.length >= 3 &&
      value[0] === 0xff &&
      value[1] === 0xd8 &&
      value[2] === 0xff) ||
    (mediaType === "image/png" &&
      value.length >= 8 &&
      value
        .subarray(0, 8)
        .equals(
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        )) ||
    (mediaType === "image/webp" &&
      value.length >= 12 &&
      value.toString("ascii", 0, 4) === "RIFF" &&
      value.toString("ascii", 8, 12) === "WEBP");

  if (!hasValidSignature) {
    throw new ApiError(
      400,
      "INVALID_IMAGE",
      "The uploaded file does not match its image type",
    );
  }

  return { buffer: value, mediaType };
}

export const componentPhotoStorage: ComponentPhotoStorage = {
  async store(buffer, mediaType) {
    const directory = getComponentPhotoDirectory();
    await mkdir(directory, { recursive: true });
    const filename = `${randomUUID()}${extensions[mediaType]}`;
    await writeFile(join(directory, filename), buffer, {
      flag: "wx",
      mode: 0o640,
    });
    return `/api/component-photos/${filename}`;
  },
  async remove(photoPath) {
    const filename = getManagedFilename(photoPath);
    if (!filename) {
      throw new Error("Cannot remove a photo that is not managed storage");
    }
    await unlink(join(getComponentPhotoDirectory(), filename));
  },
};
