# SurgiConnect Rwanda | Surgical referral API

**ITLAD701 · Rwanda Polytechnic, Kigali College · Practical project**

[Interactive Swagger UI](http://127.0.0.1:3000/docs) · [Local health check](http://127.0.0.1:3000/api/v1/health) · [OpenAPI snapshot](openapi.json) · [Demonstration script](DEMO.md)

This standalone NestJS training service uses fictional records. The existing Django application and its accounts remain separate. Do not enter patient identifiers, clinical notes or real medical information.

## 1. Problem and requirements · 4 marks

A person seeking surgery may contact several facilities and still need to call back to learn whether a request has been reviewed. A coordinator handling requests in separate messages can miss duplicate requests or receive incomplete updates. This prototype models one shared referral queue for a participating network in Rwanda.

The objective is to give patients a traceable request ID and one place to check a decision. A coordinator reviews each pending request once. Acceptance records an administrative decision only. Clinical triage, appointment scheduling, uploads and payment are outside this prototype.

| User | Required action | Acceptance condition |
|---|---|---|
| Visitor | Register and authenticate | Registration assigns patient access even if someone attempts to submit extra fields, which are rejected |
| Patient | Browse facilities, submit and track a request | A successful submission returns 201, an ID and pending status |
| Patient | Correct or withdraw a pending request | Other patients receive 404. Reviewed requests are locked |
| Network coordinator | Maintain the directory and review requests across facilities | Only this role can change hospitals or decide a request |
| Operator | Check availability and provision coordinators | Health checks query SQLite. A separate local command creates staff accounts |

## 2. Relational design · 7 marks

The production database is PostgreSQL on Neon. See [the PostgreSQL schema](src/postgres.ts) and [migration guide](NEON.md). Local practice defaults to SQLite when DATABASE_URL is empty. Both engines implement this ERD. PostgreSQL stores created_at as TIMESTAMPTZ and expires as BIGINT.

```mermaid
erDiagram
 USERS ||--o{ SESSIONS : owns
 USERS ||--o{ REQUESTS : submits
 HOSPITALS ||--o{ REQUESTS : receives
 USERS {
   integer id PK
   text email UK
   text password_hash
   text role
 }
 SESSIONS {
   text digest PK
   integer user_id FK
   integer expires
 }
 HOSPITALS {
   integer id PK
   text name UK
   text district
 }
 REQUESTS {
   integer id PK
   integer patient_id FK
   integer hospital_id FK
   text service
   text status
   text created_at
 }
```

Each request references exactly one patient and one hospital. A hospital with requests cannot be deleted. Removing a user cascades to sessions and is restricted if requests exist. A partial unique index rejects duplicate pending submissions for the same patient, hospital and service. A CHECK limits decisions to pending, accepted and declined. The API derives patient_id from the session. Updates include a pending predicate to prevent overwriting a decision.

## 3. Running the API · 12 marks

Use Node 22.16 or a newer compatible Node 22 release and npm. Run these commands in **assessment-api**, not the parent React folder.

```powershell
npm ci
npm run build
npm test
npm start
```

On Windows, [start.cmd](start.cmd) installs missing dependencies, compiles and starts the service. Run only one server on port 3000. A fresh installation starts with an empty directory. For a new coordinator, copy .env.example to .env, set a unique email and a strong 12–128 character password, run `npm run admin` after building, then remove the two coordinator variables. The command refuses to overwrite an account. The existing local practice installation already has a coordinator and hospital 1. Its local credentials are in the ignored data/local-login.json file. Never submit that file.

| Method and path under /api/v1 | Access | Success |
|---|---|---|
| POST /auth/register | Public | 201 |
| POST /auth/login | Public | 200 |
| POST /auth/logout | Signed in | 204 |
| GET /hospitals and GET /hospitals/{id} | Signed in | 200 |
| POST /hospitals | Coordinator | 201 |
| PUT /hospitals/{id} | Coordinator | 200 |
| DELETE /hospitals/{id} | Coordinator | 204 |
| GET /requests and GET /requests/{id} | Owner or coordinator | 200 |
| POST /requests | Patient | 201 |
| PUT /requests/{id} | Owner | 200 |
| DELETE /requests/{id} | Owner | 204 |
| PATCH /requests/{id}/status | Coordinator | 200 |
| GET /health | Public | 200 |

Controllers separate accounts, hospitals and requests. DTOs validate request bodies. Common guards authenticate sessions and enforce role metadata. A shared helper validates IDs and maps integrity conflicts to 409. Read endpoints return objects or arrays. A 204 response has no body. Errors include statusCode and message, which may be a list of validation failures.

## 4. Security · 7 marks

- Passwords use asynchronous scrypt with a random 16-byte salt, N=32768, r=8, p=3. The API omits password hashes from responses.
- Sessions use random 256-bit bearer tokens. SQLite stores a SHA-256 digest and a one-hour expiry. Logout deletes the session. The access guard checks the current role on every request.
- SQL values are bound through prepared statements. DTO validation rejects unknown properties and invalid values. Helmet adds response headers. A global rate guard limits repeated calls, with a tighter limit of 12 per minute per authentication handler per client address.
- Credentials and deployment configuration stay outside source control. Use a private volume with restricted access, HTTPS and fictional data. This training project has no clinical audit trail, password recovery or high-availability architecture.

## 5. Swagger and testing · 5 marks

Open /docs, expand an operation, select **Try it out**, edit the JSON and select **Execute**. Copy only accessToken from login into **Authorize**. The Swagger client adds the Bearer prefix. See [DEMO.md](DEMO.md) for expected outcomes, errors and role switching. The live specification is at /docs-json.

The brief skips Task 6. [HTTP integration tests](test/api.test.cjs) use a temporary SQLite file, run a real Nest server on an ephemeral port and leave the demonstration database untouched. The additional PostgreSQL test runs locally using PGlite. Run `npm test` to reproduce the checks. Tests cover the OpenAPI inventory, authentication, authorization, both CRUD lifecycles, duplicate submissions, invalid IDs, isolation between accounts, literal SQL-like input, expiry, revocation and throttling.

## 7. Deployment · 5 marks

**Local base URL** http://127.0.0.1:3000/api/v1. This address is accessible only on the host. A public deployment still requires a hosting target. Record the real HTTPS URL and verification evidence after deployment.

1. Deploy only this directory as the service root. Use the included Dockerfile and railway.json. Never upload .env, data, logs or local credentials.
2. Initialize the Neon database once with the steps in NEON.md. Configure DATABASE_URL as a private deployment secret, NODE_ENV=production and HOST=0.0.0.0. Use the platform PORT. Enable HTTPS.
3. Check GET /api/v1/health. If no coordinator was migrated, provide COORDINATOR_EMAIL and COORDINATOR_PASSWORD via the host's secret manager, run `node dist/admin.js` once, then remove the bootstrap credentials. Create a fictional facility through Swagger.
4. Open the public /docs and repeat the demonstration. Restart once and verify that the hospital remains. Capture the HTTPS health response, authenticated list and a denied request with tokens redacted. Keep the domain, timestamp and HTTP status visible.
5. Keep a database backup and use shared rate-limit storage before scaling beyond one instance.

## 8. Presentation · 10 marks

Use the [walkthrough and technical questions](DEMO.md). Show the running service, explain decisions and perform both a successful operation and a rejected one. The assessor awards marks based on the actual submission and demonstration.
