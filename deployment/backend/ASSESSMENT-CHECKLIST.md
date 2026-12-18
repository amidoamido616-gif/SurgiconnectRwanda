# ITLAD701 | Assessment and Swagger checklist

Local verification on 17 December 2026 · Node 22.16.0 · NestJS · SQLite

## Evidence by task

| Task | Marks available | Evidence | Status |
|---|---:|---|---|
| 1. Problem and requirements | 4 | README section 1 describes the problem, objectives, users and acceptance conditions | Documented |
| 2. Database | 7 | README section 2 has the Mermaid ERD. src/postgres.ts and src/database.ts define four related tables, primary and foreign keys, constraints and indexes | Implemented and checked locally |
| 3. API design | 12 | src contains controllers, DTOs, guards and shared validation. Both hospitals and requests have full CRUD | Tested locally |
| 4. Security | 7 | src/access.ts, password.ts, auth.controller.ts, admin.ts, main.ts and .env.example | Tested locally. Protect credentials before deployment |
| 5. API documentation | 5 | /docs, /docs-json and openapi.json document the 15 operations, inputs, responses and permissions | Checked locally |
| 7. Deployment | 5 | Dockerfile and railway.json prepared. No verified public URL | Outstanding |
| 8. Presentation | 10 | DEMO.md has a timed walkthrough and technical questions | Rehearsal and live demonstration outstanding |

The supplied brief skips Task 6. These are assessment weights, not marks awarded.

## Reproduce the automated checks

In the assessment-api directory run `npm ci` on a fresh copy, then `npm test`. The command compiles TypeScript and starts a separate Nest server using a temporary SQLite file. It creates its own users and removes its test data. No existing login is required. See test/api.test.cjs for the assertions and TEST-RESULTS.txt for the saved run.

| Group | Verified behavior | Result |
|---|---|---|
| 1 | Swagger assets, 15 operation definitions, parameters, protected routes and health | Pass |
| 2 | Registration, email uniqueness, validation, rejected role injection, password hashing, login and token storage | Pass |
| 3 | Hospital create, retrieve, replace and delete, invalid IDs, role checks and literal SQL-like text | Pass |
| 4 | Referral CRUD, missing hospitals, duplicate pending requests, record ownership, restricted hospital deletion | Pass |
| 5 | Only coordinators can review. Acceptance locks the request | Pass |
| 6 | Logout and expiry invalidate sessions | Pass |
| 7 | Excessive login attempts receive 429 | Pass |
| 8 | Second coordinator creation, invalid and duplicate credentials, preserved patient role and records after restart | Pass |
| 9 | All 12 protected operations reject a missing token | Pass |
| 10 | Malformed hospital JSON, blank names, denied patient changes, nonexistent IDs | Pass |
| 11 | Second coordinator creates a hospital, reviews a new request, declines it and signs out. Patient sees the final decision | Pass |
| 12 | Local PostgreSQL import, existing account login, identity sequences, duplicate and foreign key constraints, review and logout | Pass |

Additional checks on the running local instance: GET /docs, /docs-json and /api/v1/health returned 200. The live OpenAPI document matched openapi.json. GET /api/v1/hospitals without a token returned 401. SQLite quick_check returned ok and foreign_key_check returned no violations. The automated groups ran on the temporary instance. No public host was tested.

## Practice in Swagger

These checkboxes are for your own run. Use fictional records only. For an empty practice database follow DEMO.md on port 3001. Otherwise use http://127.0.0.1:3000/docs and choose unused names. Expand a route, click **Try it out**, fill the inputs, click **Execute** and inspect **Server response**. Every route below begins with /api/v1.

**Coordinator setup** is a terminal operation. Follow the first section of DEMO.md to create one with npm run admin. Expect “Coordinator created.” Public registration always creates patients. Keep separate notes for the hospital ID, the patient ID and each request ID. Never paste passwords or access tokens into your report.

### Public operations

- [ ] 1. GET /health → 200 with `{"status":"ok"}`.
- [ ] 2. POST /auth/register → 201 with role patient. Use `{"email":"practice71@example.com","password":"Example-only-7482!"}`. Repeat for 409. Use a short password for 400.
- [ ] 3. POST /auth/login with your coordinator credentials → 200 and role coordinator. A wrong password of valid length gives 401. Paste only accessToken into **Authorize**.

### Hospital operations as coordinator

- [ ] 4. POST /hospitals with `{"name":"Practice Clinic 71","district":"Huye"}` → 201. Record the ID as H. Repeat for 409.
- [ ] 5. GET /hospitals → 200. Find H in the array.
- [ ] 6. GET /hospitals/{id} using H → 200. Try a missing positive ID for 404 and zero for 400.
- [ ] 7. PUT /hospitals/{id} using H and `{"name":"Practice Clinic 71 Updated","district":"Huye"}` → 200. Read H again to verify.
- [ ] 8. Create a separate disposable hospital with another name. DELETE /hospitals/{id} using its ID → 204 with an empty body. GET the deleted ID → 404. Keep H for requests.
- [ ] 9. POST /auth/logout → 204. Retry GET /hospitals using the revoked token → 401. Clear Swagger authorization, login as the patient from step 2 and authorize again.

### Patient and coordinator workflow

- [ ] 10. POST /requests with `{"hospitalId":1,"service":"General surgery"}`. Replace 1 with the number H. Expect 201 and pending. Save ID R. Repeat for 409.
- [ ] 11. GET /requests → 200. The patient sees their own records. A second patient should see no record belonging to the first.
- [ ] 12. GET /requests/{id} with R → 200. A different patient attempting to read R receives 404.
- [ ] 13. PUT /requests/{id} with R and `{"hospitalId":1,"service":"Orthopaedics"}`, substituting H → 200. Verify the service changed.
- [ ] 14. DELETE /requests/{id} with R → 204. GET R → 404. Submit two new requests at H with different services. Save the two new IDs as A and B.
- [ ] 15. PATCH /requests/{id}/status with A and `{"status":"accepted"}` as a patient → 403. Log out, clear authorization, login as coordinator and authorize. GET /requests to find both IDs. Repeat PATCH for A → 200. PATCH B with `{"status":"declined"}` → 200. A second decision on A → 409. Deleting H now returns 409.
- [ ] Sign in as the original patient again. Confirm A is accepted and B is declined. Attempt to delete A → 409. Log out.

## Finish the remaining assessment work

- [ ] Use fresh unique credentials for the public environment. Exclude the local database, local-login.json, .env, logs and session tokens. Use only fictional records.
- [ ] Configure Neon and deploy the NestJS service with DATABASE_URL. Follow README section 7.
- [ ] Record public HTTPS base URL ____________________ and check /docs and /api/v1/health from another device.
- [ ] Run the workflow on that host. Save redacted proof of 201, 200, 204, 400, 401, 403, 404 and 409. Restart and verify a saved hospital still exists.
- [ ] Present the problem, ERD, stack, security controls, patient and coordinator workflow. Explain the difference between 401 and 403 and why a linked hospital cannot be deleted. Use DEMO.md to rehearse.
