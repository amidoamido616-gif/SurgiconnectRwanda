import { DatabaseSync } from "node:sqlite";
import { postgres, schema } from "./postgres";
import { isDeepStrictEqual } from "node:util";

const tables = {
  users: ["id", "email", "password_hash", "role"],
  hospitals: ["id", "name", "district"],
  requests: [
    "id",
    "patient_id",
    "hospital_id",
    "service",
    "status",
    "created_at",
  ],
};
interface Connection {
  query(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[] }>;
}

export async function migrate(client: Connection, source?: DatabaseSync) {
  const counts: Record<string, number> = {};
  source?.exec("BEGIN");
  try {
    await client.query("BEGIN");
    try {
      // Fail rather than merging into existing tables or overwriting data.
      for (const statement of schema) await client.query(statement);
      for (const [table, columns] of Object.entries(tables)) {
        const names = columns.join(",");
        const select = "SELECT " + names + " FROM " + table + " ORDER BY id";
        const rows = source?.prepare(select).all() ?? [];
        const params = columns.map((_, i) => "$" + (i + 1)).join(",");
        for (const row of rows) {
          await client.query(
            "INSERT INTO " + table + " (" + names + ") VALUES (" + params + ")",
            columns.map((k) => row[k]),
          );
        }
        const saved = (await client.query(select)).rows;
        const values = (row: Record<string, unknown>) =>
          columns.map((k) =>
            k === "created_at"
              ? new Date(row[k] as string).toISOString()
              : row[k],
          );
        if (!isDeepStrictEqual(rows.map(values), saved.map(values)))
          throw new Error("Verification failed for " + table);
        counts[table] = saved.length;
        const seq = source
          ?.prepare("SELECT seq FROM sqlite_sequence WHERE name=?")
          .get(table);
        const last = Math.max(
          Number(seq?.seq ?? 0),
          Number(rows.at(-1)?.id ?? 0),
        );
        if (last > 0)
          await client.query(
            "SELECT setval(pg_get_serial_sequence($1,'id'),$2,true)",
            [table, last],
          );
      }
      await client.query("COMMIT");
      return counts;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    source?.exec("ROLLBACK");
  }
}

async function main() {
  const pool = postgres();
  const source = process.argv.includes("--empty")
    ? undefined
    : new DatabaseSync(process.env.DB_PATH || "./data/surgery.sqlite3", {
        readOnly: true,
      });
  try {
    const client = await pool.connect();
    try {
      console.log(
        "PostgreSQL schema committed. Verified rows:",
        await migrate(client, source),
      );
    } finally {
      client.release();
    }
  } finally {
    source?.close();
    await pool.end();
  }
}
if (require.main === module)
  main().catch((e) => {
    console.error(
      "Migration failed.",
      e.code === "42P07"
        ? "Target tables already exist. Choose an empty database."
        : e.code || e.message,
    );
    process.exitCode = 1;
  });
