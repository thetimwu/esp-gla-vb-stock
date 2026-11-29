import type { EntityManager } from "typeorm";
import { ApiError } from "../errors/ApiError.js";
import { AuditLog } from "../entities/AuditLog.js";
import { User } from "../entities/User.js";

export interface NewAuditLog {
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  actorUsernameSnapshot?: string;
}

export async function writeAuditLog(
  manager: EntityManager,
  entry: NewAuditLog,
): Promise<void> {
  const actor = await manager.getRepository(User).findOne({
    where: { id: entry.actorId },
    select: { id: true, username: true },
  });
  if (!actor) {
    throw new ApiError(
      401,
      "ACTOR_NOT_FOUND",
      "The acting user is unavailable",
    );
  }

  await manager.getRepository(AuditLog).save({
    userId: actor.id,
    usernameSnapshot: entry.actorUsernameSnapshot ?? actor.username,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    details: entry.details,
  });
}
