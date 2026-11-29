import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddAuditUsernameSnapshot1740000000000 implements MigrationInterface {
  name = "AddAuditUsernameSnapshot1740000000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "audit_logs"
      ADD COLUMN "username_snapshot" varchar(100)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "audit_logs"
      DROP COLUMN "username_snapshot"
    `);
  }
}
