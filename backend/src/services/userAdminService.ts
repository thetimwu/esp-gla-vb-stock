import { hash } from "bcryptjs";
import { AppDataSource } from "../config/dataSource.js";
import { ApiError } from "../errors/ApiError.js";
import { User, UserRole } from "../entities/User.js";
import { writeAuditLog } from "./auditLogService.js";

export interface UserChanges {
  username?: string;
  role?: UserRole;
  isActive?: boolean;
  password?: string;
}

export interface AdminUser {
  id: string;
  username: string;
  role: UserRole;
  isActive: boolean;
  passwordChangeRequired: boolean;
  createdAt: Date;
  updatedAt: Date;
}

function toAdminUser(user: User): AdminUser {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    isActive: user.isActive,
    passwordChangeRequired: user.passwordChangeRequired,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "driverError" in error &&
    typeof error.driverError === "object" &&
    error.driverError !== null &&
    "code" in error.driverError &&
    error.driverError.code === "23505"
  );
}

export interface UserAdminService {
  list(): Promise<AdminUser[]>;
  create(
    username: string,
    password: string,
    role: UserRole,
    actorId: string,
  ): Promise<AdminUser>;
  update(id: string, changes: UserChanges, actorId: string): Promise<AdminUser>;
}

export const userAdminService: UserAdminService = {
  async list() {
    const users = await AppDataSource.getRepository(User).find({
      select: {
        id: true,
        username: true,
        role: true,
        isActive: true,
        passwordChangeRequired: true,
        createdAt: true,
        updatedAt: true,
      },
      order: { username: "ASC" },
    });
    return users.map(toAdminUser);
  },

  async create(username, password, role, actorId) {
    try {
      return await AppDataSource.transaction(async (manager) => {
        const user = await manager.getRepository(User).save({
          username,
          passwordHash: await hash(password, 12),
          role,
          isActive: true,
          passwordChangeRequired: false,
        });
        await writeAuditLog(manager, {
          actorId,
          action: "USER_CREATED",
          entityType: "user",
          entityId: user.id,
          details: { changedFields: ["username", "role"] },
        });
        return toAdminUser(user);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ApiError(409, "USERNAME_CONFLICT", "Username already exists");
      }
      throw error;
    }
  },

  async update(id, changes, actorId) {
    try {
      return await AppDataSource.transaction(async (manager) => {
        const repository = manager.getRepository(User);
        const activeAdmins = await repository
          .createQueryBuilder("user")
          .select(["user.id"])
          .where("user.role = :role AND user.isActive = :isActive", {
            role: UserRole.ADMIN,
            isActive: true,
          })
          .orderBy("user.id", "ASC")
          .setLock("pessimistic_write")
          .getMany();
        const user = await repository.findOne({
          where: { id },
          lock: { mode: "pessimistic_write" },
        });
        if (!user) {
          throw new ApiError(404, "USER_NOT_FOUND", "User not found");
        }
        const actor = await repository.findOne({
          where: { id: actorId },
          select: { id: true, username: true },
        });
        if (!actor) {
          throw new ApiError(
            401,
            "ACTOR_NOT_FOUND",
            "The acting user is unavailable",
          );
        }
        const removesActiveAdmin =
          user.role === UserRole.ADMIN &&
          user.isActive &&
          ((changes.role !== undefined && changes.role !== UserRole.ADMIN) ||
            changes.isActive === false);
        if (removesActiveAdmin && activeAdmins.length <= 1) {
          throw new ApiError(
            409,
            "LAST_ACTIVE_ADMIN",
            "The last active administrator cannot be deactivated or demoted",
          );
        }
        if (changes.username !== undefined) user.username = changes.username;
        if (changes.role !== undefined) user.role = changes.role;
        if (changes.isActive !== undefined) {
          if (user.isActive && !changes.isActive) {
            await manager.query(
              `DELETE FROM "sessions" WHERE "sess"->>'userId' = $1`,
              [user.id],
            );
          }
          user.isActive = changes.isActive;
        }
        if (changes.password !== undefined) {
          user.passwordHash = await hash(changes.password, 12);
        }
        const saved = await repository.save(user);
        await writeAuditLog(manager, {
          actorId,
          action: "USER_UPDATED",
          entityType: "user",
          entityId: saved.id,
          actorUsernameSnapshot: actor.username,
          details: {
            changedFields: [
              ...Object.keys(changes).filter((key) => key !== "password"),
              ...(changes.password === undefined ? [] : ["passwordChanged"]),
            ],
          },
        });
        return toAdminUser(saved);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ApiError(409, "USERNAME_CONFLICT", "Username already exists");
      }
      throw error;
    }
  },
};
