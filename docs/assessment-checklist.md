# SurgiConnect Rwanda | ITLAD701 assessment

[Open Swagger](http://127.0.0.1:8081/api/v1/docs/) · [Check the database](http://127.0.0.1:8081/api/v1/health/) · [Review HTTP test results](testing-report.md) · [Deployment guide](deployment-guide.md)

## Task 1 — Problem and requirements (4 marks)

Consider a patient referred from a district hospital for surgery. If the referring team tracks the case in one register and the receiving hospital schedules in another, a cancellation can leave a theatre unused while the patient travels for an appointment that has changed. Staff also need to know who approved a change. This is the project's design scenario. Local stakeholders still need to validate its assumptions and any clinical rules.

The objectives are to give each waiting case a unique reference, let authorized teams track referrals and appointments, inform patients of changes and retain an audit trail. A cancellation should remain traceable to its appointment. An equipment update should be searchable immediately and unauthorized changes should fail.

| Intended users | Required functionality | Acceptance check |
|---|---|---|
| Patients | Review personal journey and notifications | A different patient's records stay private |
| Doctors and surgeons | Record authorized assessments and progress | Updates appear in the assigned patient's history |
| Referral officers | Coordinate referrals and track decisions | Each referral links to a waiting case |
| Hospital administrators | Manage local staff and capacity | Hospital scope limits access |
| Ministry administrators | Review national summaries and maintain reference data | Authorized catalogue changes persist |
| Super administrators | Manage accounts, approvals and audit history | Account management alone confers no clinical mandate |

Use synthetic data for evaluation. Operational use requires institutional review of permissions, privacy, retention, referral priorities and escalation procedures.

## Task 2 — Relational database (7 marks)

[Full ERD](relationships.md) · [Data dictionary](dictionary.md) · [Django models](../backend/care/models.py) · [Migrations](../backend/care/migrations/)

```mermaid
erDiagram
    Hospital ||--o{ Patient : registers
    Patient ||--o{ Waiting : enters
    Hospital ||--o{ Waiting : manages
    Procedure ||--o{ Waiting : requires
    Waiting ||--o{ Appointment : schedules
    Hospital ||--o{ Appointment : hosts
    Doctor ||--o{ Appointment : operates
    Room ||--o{ Appointment : accommodates
```

Each displayed model uses an id primary key. Waiting.patient_id references Patient.id, Waiting.reference is unique and Appointment.waiting_id references Waiting.id. Hospital foreign keys link cases and bookings to facilities. A separate appointment row preserves the distinction between joining a queue and receiving a booking.

Django connects through DATABASES in [settings](../backend/config/settings.py). The assessment launcher migrates an isolated SQLite file. The production configuration uses PostgreSQL. Run `python backend/manage.py showmigrations care` with the target environment active to inspect applied versions. Run `python backend/manage.py document_schema` to regenerate the ERD and dictionary.

## Task 3 — REST API (12 marks)

The React client consumes Python and Django REST Framework endpoints. [Routes](../backend/config/urls.py) dispatch to [viewsets](../backend/care/api.py) and domain modules. [Workflows](../backend/care/workflows.py) coordinate clinical changes. The equipment catalogue demonstrates all CRUD operations without deleting a clinical record.

### Demonstrate CRUD in the browser

On the local training portal choose [Ministry administrator](http://127.0.0.1:5173/#login/ministry) and open Equipment, or choose [Hospital administrator](http://127.0.0.1:5188/#login/hospital) and open Departments. Use fictional test names.

1. Select **Add New Record**, enter a unique name, then **Save Changes**. POST returns 201.
2. Choose **View Details** to retrieve that record by ID. GET returns 200.
3. Choose **Edit Record**, change the name and select **Save Changes**. PATCH returns 200. Swagger also supports full replacement with PUT.
4. Choose **Delete Record** for the test record only. Review its ID and select **Confirm Delete**. DELETE returns 204 and a subsequent GET by ID returns 404.

Ministry catalogue operations cover equipment, specialties and procedures. Hospital administrators manage departments, operating rooms and resources in their hospital. The server rejects removal of equipment required by a procedure and specialties listed by a hospital. These controls do not offer deletion of patients or clinical history.

## Task 4 — Security (7 marks)

[Authentication](../backend/care/auth_api.py) · [Session checks](../backend/care/security.py) · [Environment template](../backend/.env.example)

Django hashes passwords. Protected calls use bearer tokens. Server checks include account state, role and record scope. Use ORM filters with bound values, validate incoming fields and keep secrets outside source control. Demonstrate a missing token (401), a signed-in patient attempting a catalogue write (403), a duplicate name (400) and a revoked token (401). Keep training shortcuts on loopback only.

## Task 5 — API documentation and demonstration (5 marks)

[OpenAPI YAML](openapi.yaml) lists operations, parameters, schemas, authentication and responses. Import it into Postman or use [Swagger UI](http://127.0.0.1:8081/api/v1/docs/). The base URL is `http://127.0.0.1:8081/api/v1/`. Include trailing slashes as shown.

1. GET `health/` returns 200 and `{"status":"ok","database":"connected"}`. Database failure returns 503.
2. For local assessment only, POST `auth/demo/` with JSON `{"role":"ministry"}`. Copy the returned access token into Swagger **Authorize**. Keep the refresh token private for logout. Registered accounts use POST `auth/login/` with username and password and any required verification challenge.
3. Send JSON with Content-Type application/json and Authorization Bearer followed by the access token. Replace 42 with the id returned by POST. Responses below show selected fields.

| Method | Path | Request body | Expected result |
|---|---|---|---|
| POST | equipment/ | `{"name":"Training scope 701"}` | 201 `{"id":42,"name":"Training scope 701"}` |
| GET | equipment/42/ | — | 200 item with id 42 |
| PUT | equipment/42/ | `{"name":"Training scope 702"}` | 200 updated name |
| PATCH | equipment/42/ | `{"name":"Training scope 703"}` | 200 updated name |
| GET | equipment/?search=Training%20scope%20703 | — | 200 `{"count":1,"results":[{"id":42,"name":"Training scope 703"}]}` |
| POST | equipment/ | `{"name":""}` | 400 validation error |
| DELETE | equipment/42/ | — | 204 empty body |
| GET | equipment/42/ | — | 404 missing item |
| POST | auth/logout/ | `{"refresh":"<refresh token>"}` | 204 empty body |

[Dashboard and API walkthrough](crud-management.md) · [Postman collection](SurgiConnect.postman_collection.json)

## Testing evidence

With dependencies installed and DEMO_MODE=1 and USE_SQLITE=1 set in a local shell, run from the repository root.

```sh
python backend/manage.py test care --noinput
python backend/manage.py makemigrations --check --dry-run
python backend/manage.py spectacular --validate --fail-on-warn --file docs/openapi.yaml
python deployment/check_assessment.py
```

The final command requires the running assessment server. It writes [expected and actual HTTP results](testing-report.md) and cleans up its synthetic item. [CI workflow](../.github/workflows/verify.yml) runs checks on code changes.

## Task 7 — Deployment (5 marks)

The [local deployment](deployment-guide.md) runs Waitress on port 8081. A public assessment needs an authorized host and a separate database. Record the assigned HTTPS base URL, deployment revision, health response and protected endpoint result after publishing. Local evidence alone cannot demonstrate off-device availability.
