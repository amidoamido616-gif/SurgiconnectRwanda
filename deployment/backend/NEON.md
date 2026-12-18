# Switch the assessment API to Neon

The local Swagger site uses the database chosen at startup. The React/Django site has separate storage. Production startup requires DATABASE_URL. Local development falls back to SQLite only when DATABASE_URL is unset or empty.

1. Stop the assessment server and pause writes before the final copy. Keep the original SQLite file and any WAL files together. Use an empty Neon database. Choose a direct PostgreSQL connection for the import. Save the private URL in assessment-api/.env as a single line beginning with DATABASE_URL=. Do not put it in .env.example, chat, source control or screenshots.
2. Run these commands in assessment-api with Node 22.16 and npm.

```powershell
npm ci
npm run build
npm.cmd run db:migrate
```

This is a one-time copy. The source defaults to data/surgery.sqlite3. DB_PATH may override the source. The migration reads a consistent SQLite snapshot, creates four PostgreSQL tables in a transaction and checks every copied row before commit. Existing destination tables cause rollback. User IDs, emails, roles, salted password hashes, hospitals, requests and ID sequences are preserved. Sessions are deliberately excluded. An entirely new installation without SQLite can instead use `npm.cmd run db:migrate -- --empty` once to create empty tables.

3. After a successful commit run `npm.cmd start`. Confirm that the startup message says PostgreSQL. Open http://127.0.0.1:3000/docs, check GET /api/v1/health, sign in with an existing account and compare GET /api/v1/hospitals and GET /api/v1/requests with the original directory. Use the same DATABASE_URL for the coordinator command. Do not rerun the migration on the populated database.
4. Use the Neon SQL editor to verify counts without displaying credentials.

```sql
SELECT (SELECT count(*) FROM users) AS users,
       (SELECT count(*) FROM hospitals) AS hospitals,
       (SELECT count(*) FROM requests) AS requests;
```

5. For a hosted API, store the connection URL in the host's private environment. The container connects to Neon over TLS. No SQLite volume is needed. Use fictional data and replace weak demonstration credentials before public use. Hosting the database alone does not publish Swagger.

**Recovery** If verification fails before commit the import rolls back. For local rollback, stop Nest, clear DATABASE_URL in both the shell and .env, then restart in development mode. The original file remains intact. Changes made on Neon after cutover do not synchronize back to SQLite.

**Tests** Run npm test. The suite uses isolated SQLite and in-memory PGlite. The latter exercises PostgreSQL queries through a local test adapter. A separate live connection check is needed to confirm Neon networking, TLS and credentials.
