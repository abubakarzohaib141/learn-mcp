import { withOwner } from "./database.ts";

const password = process.env.STEP21_CONNECTOR_PASSWORD;
if (!password || password.length < 24) {
  console.error("Set STEP21_CONNECTOR_PASSWORD to a fresh random password of at least 24 characters.");
  process.exit(1);
}

try {
  await withOwner(process.env.MIGRATION_DATABASE_URL, async client => {
    const { rows: [role] } = await client.query<{ safe: boolean }>(`
      SELECT rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreaterole) AS safe
      FROM pg_roles WHERE rolname = 'stockroom_step21_connector'
    `);
    if (!role?.safe) throw new Error("The dedicated connector role is missing or has unexpected privileges.");

    // Keep the password out of the SQL statement text and out of the shell arguments.
    await client.query("SELECT set_config('app.connector_password', $1, true)", [password]);
    await client.query(`
      DO $$
      BEGIN
        EXECUTE format('ALTER ROLE stockroom_step21_connector PASSWORD %L',
          current_setting('app.connector_password'));
      END $$;
    `);
  });
  console.log("Set the Step 21 connector role password.");
} catch {
  console.error("Could not set the Step 21 connector role password. Check the branch and owner role.");
  process.exitCode = 1;
}

