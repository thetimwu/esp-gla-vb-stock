import { apiBaseUrl } from "./config";

export type AdminRole = "ADMIN" | "ENGINEER";

export interface AdminComponent {
  id: string;
  name: string;
  description: string;
  partNumber: string | null;
  currentQuantity: number;
  minimumStockLevel: number;
  photoPath: string | null;
  isActive: boolean;
}

export interface AdminUser {
  id: string;
  username: string;
  role: AdminRole;
  isActive: boolean;
  passwordChangeRequired: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAuditLog {
  id: string;
  userId: string | null;
  usernameSnapshot: string | null;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AuditLogPage {
  records: AdminAuditLog[];
  total: number;
  limit: number;
  offset: number;
}

export interface ComponentInput {
  name: string;
  description: string;
  partNumber: string | null;
  minimumStockLevel: number;
}

export interface ComponentChanges extends Partial<ComponentInput> {
  isActive?: boolean;
}

export interface UserInput {
  username: string;
  password: string;
  role: AdminRole;
}

export interface UserChanges {
  username?: string;
  password?: string;
  role?: AdminRole;
  isActive?: boolean;
}

export class AdminApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function parseComponent(value: unknown): AdminComponent {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    typeof value.description !== "string" ||
    (typeof value.partNumber !== "string" && value.partNumber !== null) ||
    !isNonNegativeInteger(value.currentQuantity) ||
    !isNonNegativeInteger(value.minimumStockLevel) ||
    (typeof value.photoPath !== "string" && value.photoPath !== null) ||
    typeof value.isActive !== "boolean"
  ) {
    throw new AdminApiError(
      "The administration service returned an unexpected component response.",
      0,
      "INVALID_RESPONSE",
    );
  }

  return {
    id: value.id,
    name: value.name,
    description: value.description,
    partNumber: value.partNumber,
    currentQuantity: value.currentQuantity,
    minimumStockLevel: value.minimumStockLevel,
    photoPath: value.photoPath,
    isActive: value.isActive,
  };
}

function parseUser(value: unknown): AdminUser {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.username !== "string" ||
    (value.role !== "ADMIN" && value.role !== "ENGINEER") ||
    typeof value.isActive !== "boolean" ||
    typeof value.passwordChangeRequired !== "boolean" ||
    typeof value.createdAt !== "string" ||
    typeof value.updatedAt !== "string"
  ) {
    throw new AdminApiError(
      "The administration service returned an unexpected user response.",
      0,
      "INVALID_RESPONSE",
    );
  }

  return {
    id: value.id,
    username: value.username,
    role: value.role,
    isActive: value.isActive,
    passwordChangeRequired: value.passwordChangeRequired,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function parseAuditLog(value: unknown): AdminAuditLog {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    (typeof value.userId !== "string" && value.userId !== null) ||
    (typeof value.usernameSnapshot !== "string" &&
      value.usernameSnapshot !== null) ||
    typeof value.action !== "string" ||
    typeof value.entityType !== "string" ||
    typeof value.entityId !== "string" ||
    !isRecord(value.details) ||
    typeof value.createdAt !== "string"
  ) {
    throw new AdminApiError(
      "The administration service returned an unexpected audit-log response.",
      0,
      "INVALID_RESPONSE",
    );
  }

  return {
    id: value.id,
    userId: value.userId,
    usernameSnapshot: value.usernameSnapshot,
    action: value.action,
    entityType: value.entityType,
    entityId: value.entityId,
    details: value.details,
    createdAt: value.createdAt,
  };
}

async function request(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH";
    body?: BodyInit;
    csrfToken?: string;
    signal?: AbortSignal;
    contentType?: string;
  } = {},
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      method: options.method ?? "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(typeof options.body === "string"
          ? { "Content-Type": "application/json" }
          : {}),
        ...(options.contentType ? { "Content-Type": options.contentType } : {}),
        ...(options.csrfToken ? { "x-csrf-token": options.csrfToken } : {}),
      },
      ...(options.body !== undefined ? { body: options.body } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new AdminApiError(
      "Unable to reach the administration service. Check your connection and try again.",
      0,
      "NETWORK_ERROR",
    );
  }

  let payload: unknown;
  try {
    payload = response.status === 204 ? null : await response.json();
  } catch {
    throw new AdminApiError(
      "The administration service returned an unreadable response.",
      response.status,
      "INVALID_RESPONSE",
    );
  }

  if (!response.ok) {
    const apiError = isRecord(payload) ? payload.error : undefined;
    const message = isRecord(apiError) ? apiError.message : undefined;
    const code =
      isRecord(apiError) && typeof apiError.code === "string"
        ? apiError.code
        : null;
    throw new AdminApiError(
      typeof message === "string"
        ? message
        : "The administration request failed. Please try again.",
      response.status,
      code,
    );
  }

  return payload;
}

export async function fetchAdminComponents(
  signal?: AbortSignal,
): Promise<AdminComponent[]> {
  const payload = await request("/admin/components", {
    ...(signal ? { signal } : {}),
  });
  if (!isRecord(payload) || !Array.isArray(payload.components)) {
    throw new AdminApiError(
      "The administration service returned an unexpected component list.",
      0,
      "INVALID_RESPONSE",
    );
  }
  return payload.components.map(parseComponent);
}

export async function createAdminComponent(
  input: ComponentInput,
  csrfToken: string,
): Promise<AdminComponent> {
  const payload = await request("/components", {
    method: "POST",
    body: JSON.stringify(input),
    csrfToken,
  });
  if (!isRecord(payload)) {
    throw new AdminApiError("The created component response is invalid.", 0);
  }
  return parseComponent(payload.component);
}

export async function updateAdminComponent(
  id: string,
  changes: ComponentChanges,
  csrfToken: string,
): Promise<AdminComponent> {
  const payload = await request(`/components/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(changes),
    csrfToken,
  });
  if (!isRecord(payload)) {
    throw new AdminApiError("The updated component response is invalid.", 0);
  }
  return parseComponent(payload.component);
}

export async function uploadAdminComponentPhoto(
  id: string,
  file: File,
  csrfToken: string,
): Promise<AdminComponent> {
  const payload = await request(
    `/admin/components/${encodeURIComponent(id)}/photo`,
    {
      method: "POST",
      body: file,
      csrfToken,
      contentType: file.type,
    },
  );
  if (!isRecord(payload)) {
    throw new AdminApiError("The photo upload response is invalid.", 0);
  }
  return parseComponent(payload.component);
}

export async function fetchAdminUsers(
  signal?: AbortSignal,
): Promise<AdminUser[]> {
  const payload = await request("/admin/users", {
    ...(signal ? { signal } : {}),
  });
  if (!isRecord(payload) || !Array.isArray(payload.users)) {
    throw new AdminApiError(
      "The administration service returned an unexpected user list.",
      0,
      "INVALID_RESPONSE",
    );
  }
  return payload.users.map(parseUser);
}

export async function createAdminUser(
  input: UserInput,
  csrfToken: string,
): Promise<AdminUser> {
  const payload = await request("/admin/users", {
    method: "POST",
    body: JSON.stringify(input),
    csrfToken,
  });
  if (!isRecord(payload)) {
    throw new AdminApiError("The created user response is invalid.", 0);
  }
  return parseUser(payload.user);
}

export async function updateAdminUser(
  id: string,
  changes: UserChanges,
  csrfToken: string,
): Promise<AdminUser> {
  const payload = await request(`/admin/users/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(changes),
    csrfToken,
  });
  if (!isRecord(payload)) {
    throw new AdminApiError("The updated user response is invalid.", 0);
  }
  return parseUser(payload.user);
}

export async function fetchAuditLogs(
  limit: number,
  offset: number,
  signal?: AbortSignal,
): Promise<AuditLogPage> {
  const query = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  const payload = await request(`/admin/audit-logs?${query}`, {
    ...(signal ? { signal } : {}),
  });
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.auditLogs) ||
    !isNonNegativeInteger(payload.total) ||
    !isNonNegativeInteger(payload.limit) ||
    !isNonNegativeInteger(payload.offset)
  ) {
    throw new AdminApiError(
      "The administration service returned an unexpected audit-log page.",
      0,
      "INVALID_RESPONSE",
    );
  }
  return {
    records: payload.auditLogs.map(parseAuditLog),
    total: payload.total,
    limit: payload.limit,
    offset: payload.offset,
  };
}
