import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

interface SecurityCheck {
  tables: number;
  rlsTables: number;
  browserCrudGrants: number;
  adminAuthorityArtifacts: number;
  aiBudgetTable: boolean;
  passwordResetSecurityRuntimeCrud: boolean;
  securityOperationsRuntimeAccess: boolean;
}

async function main() {
  const [check] = await prisma.$queryRaw<SecurityCheck[]>(Prisma.sql`
    SELECT
      (
        SELECT count(*)::int
        FROM pg_tables
        WHERE schemaname = 'public'
      ) AS "tables",
      (
        SELECT count(*)::int
        FROM pg_tables AS tables
        JOIN pg_class AS classes
          ON classes.relname = tables.tablename
        JOIN pg_namespace AS namespaces
          ON namespaces.oid = classes.relnamespace
          AND namespaces.nspname = tables.schemaname
        WHERE tables.schemaname = 'public'
          AND classes.relrowsecurity
      ) AS "rlsTables",
      (
        SELECT count(*)::int
        FROM pg_tables
        CROSS JOIN (VALUES ('anon'), ('authenticated')) AS browser(role_name)
        WHERE schemaname = 'public'
          -- Any effective grant to a browser role is a failure, including inherited grants.
          AND has_table_privilege(
            role_name, format('%I.%I', schemaname, tablename),
            'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'
          )
      ) AS "browserCrudGrants",
      (
        (
          SELECT count(*)::int
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'User'
            AND column_name = 'isAdmin'
        ) + CASE
          WHEN to_regclass('public."AdminUser"') IS NULL THEN 0
          ELSE 1
        END
      ) AS "adminAuthorityArtifacts",
      to_regclass('public."AiGlobalDailyUsage"') IS NOT NULL AS "aiBudgetTable",
      (
        SELECT bool_and(
          has_table_privilege(current_user, 'public."PasswordResetSecurityState"', priv)
          AND has_table_privilege(current_user, 'public."PasswordResetSecurityEvent"', priv)
        )
        FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS required(priv)
      ) AS "passwordResetSecurityRuntimeCrud",
      (
        SELECT bool_and(
          has_table_privilege(current_user, 'public."SecurityAuditEvent"', priv)
          AND has_table_privilege(current_user, 'public."SecurityOperationsEvidence"', priv)
          AND has_table_privilege(current_user, 'public."SecurityOperationsReportRun"', priv)
        )
        FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS required(priv)
      ) AND has_sequence_privilege(
        current_user, 'public."SecurityAuditEvent_id_seq"', 'USAGE'
      ) AS "securityOperationsRuntimeAccess"
  `);

  if (
    !check ||
    check.tables !== check.rlsTables ||
    check.browserCrudGrants !== 0 ||
    check.adminAuthorityArtifacts !== 0 ||
    !check.aiBudgetTable ||
    !check.passwordResetSecurityRuntimeCrud ||
    !check.securityOperationsRuntimeAccess
  ) {
    throw new Error(
      `Database security assertions failed: ${JSON.stringify(check)}`
    );
  }

  console.info(JSON.stringify(check));
}

main()
  .catch((error: unknown) => {
    const safeMessage =
      error instanceof Error ? error.message : "Unknown verification error.";
    console.error(`Database security verification failed: ${safeMessage}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
