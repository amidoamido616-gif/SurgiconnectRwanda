# Six-minute Swagger demonstration

Use fictional data and keep the credential file and bearer tokens off the projector. Start at /docs on the deployed host. For rehearsal use http://127.0.0.1:3000/docs.

## Practice adding a coordinator

The public registration route creates patients. Only someone with access to the server terminal can provision a coordinator. For an isolated rehearsal, run `npm test` in assessment-api. Test 8 creates a second coordinator and checks that an existing patient cannot be overwritten. Test 11 signs off a request as declined and checks what the patient sees.

For a manual rehearsal, open a second PowerShell terminal in assessment-api. These commands create a separate temporary practice directory and serve Swagger on port 3001. They leave the main database on port 3000 alone.

```powershell
npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
$practice = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
$env:DATABASE_URL = ""
$env:DB_PATH = Join-Path $practice.FullName 'practice.sqlite3'
$env:PORT = '3001'
$env:HOST = '127.0.0.1'
$env:COORDINATOR_EMAIL = 'practice-staff@example.com'
$secret = Read-Host 'Choose a practice password (12–128 characters)' -AsSecureString
try {
  $env:COORDINATOR_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
  node dist/admin.js
  if ($LASTEXITCODE -ne 0) { throw 'Coordinator creation failed' }
} finally {
  Remove-Item Env:COORDINATOR_PASSWORD, Env:COORDINATOR_EMAIL -ErrorAction SilentlyContinue
  $secret.Dispose()
}
node dist/main.js
```

Open http://127.0.0.1:3001/docs and use the practice email and password in POST /auth/login. Check the role is coordinator. Use only this practice URL for the steps below. The practice database starts empty. Close this terminal after stopping the practice server with Ctrl+C. Its database file stays in the temporary directory.

## 0:00–1:00 · Problem

“A patient may need repeated phone calls to find out whether a surgical request has been reviewed. Our API gives each request an ID. The patient can check progress, and a coordinator sees a shared queue. Today I’ll demonstrate how a request moves from submission to an administrative decision.”

Run GET /api/v1/health. Expect 200 and `{"status":"ok"}`. Show the four-table ERD. Explain one patient can make several requests, each directed to one hospital.

## 1:00–2:00 · Coordinator

1. Expand POST /auth/login. Choose **Try it out**. Enter the provisioned coordinator email and password and execute. Expect 200. Copy accessToken into **Authorize**. Do not type Bearer.
2. GET /hospitals returns the directory. If empty, POST /hospitals with `{"name":"Kigali Demo Clinic","district":"Gasabo"}`. Expect 201. Record the returned ID. Reusing a name produces 409.
3. For a full facility CRUD demonstration, create a second temporary hospital, read it by ID, PUT a revised name and district, then DELETE it. Expect 204. A subsequent read returns 404.
4. Execute POST /auth/logout, then clear Swagger authorization. These are separate actions. The first invalidates the server session.

## 2:00–3:30 · Patient

1. GET /requests without a token returns 401. POST /auth/register with a new fictional email and a unique password. For example, `{"email":"practice01@example.com","password":"Example-only-7482!"}`. Expect 201. Use another address for a repeat run.
2. POST /auth/login with the same body. Authorize with the patient token. GET /hospitals should return 200.
3. POST /requests with `{"hospitalId":1,"service":"General surgery"}`. Substitute the real hospital ID. Expect 201 with a response like the following.

```json
{"id":1,"patientId":2,"hospitalId":1,"service":"General surgery","status":"pending","createdAt":"2026-01-20T10:00:00.000Z"}
```

4. Repeat the request for 409. Try hospitalId 0 for 400. GET /requests/{id} to show the saved row. PUT the same ID with `{"hospitalId":1,"service":"Orthopaedics"}` for 200.
5. DELETE that pending request for 204. Recreate the original request and note its **new ID**. Try PATCH /requests/{id}/status with `{"status":"accepted"}` as the patient. Expect 403.

## 3:30–5:00 · Decision and verification

Log out, clear authorization, then sign in as the coordinator. GET /requests, locate the new ID and submit the same PATCH. Expect 200 with accepted status. A second decision returns 409. Attempt to delete the linked hospital for 409. Return to the patient account and show the decision using GET /requests/{id}. Another patient receives 404 for that ID.

## 5:00–6:00 · Technical questions

| Question | Answer |
|---|---|
| Why NestJS? | Controllers define HTTP behavior. Dependency injection shares the database provider, while guards and pipes centralize access checks and validation. |
| Why Neon? | PostgreSQL enforces relational constraints in a shared database separate from the application server. SQLite is available for offline practice. |
| Why a partial unique index? | It prevents simultaneous duplicate pending requests even when two clients submit at once. A later request remains possible after review. |
| How do you stop patients changing ownership? | The server takes the user ID from the session, rejects extra fields and scopes queries by owner. |
| Why opaque tokens? | A database lookup on each call allows immediate revocation. Stored digests cannot be used directly as bearer tokens. |
| How do you distinguish errors? | 400 means invalid data, 401 means missing or invalid authentication, 403 means insufficient privileges, 404 hides unavailable records and 409 signals a state or integrity conflict. |
| What did you test? | Run npm test and show the twelve groups, including negative cases. Explain that the temporary database is isolated from the demonstration. |

**Evidence checklist** Record the public base URL, health response, persistence after restart, one successful CRUD sequence and one rejected operation. Hide passwords, authorization headers and token responses in any screenshots.
