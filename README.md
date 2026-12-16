# SurgiConnect Rwanda

**ITLAD701** · [CRUD dashboard walkthrough](docs/crud-management.md) · [Assessment guide](docs/assessment-checklist.md) · [ERD](docs/relationships.md) · [Swagger](http://127.0.0.1:8081/api/v1/docs/) · [HTTP results](docs/testing-report.md) · [Deployment](docs/deployment-guide.md)

Run **Start Assessment API.cmd** for the isolated local demonstration. The existing portal also serves [API documentation](http://localhost:5173/api/v1/docs/) while running.

Smart National Surgery Waiting List, Hospital Coordination and Cancellation Management System

**Reducing Waiting Time. Saving Lives.**

Independent development project for review. No Ministry endorsement or authorization to handle real records is implied. Use synthetic data only.

## Review package

- [Requirements, architecture, privacy, design and clinical workflows](docs/architecture.md)
- [Role manuals, registry import, downtime and recovery](docs/operations.md)
- [OpenAPI](docs/openapi.yaml), [database diagram](docs/relationships.md) and [dictionary](docs/dictionary.md)
- [Optional PostgreSQL controls](deployment/postgis.sql)

Public directory at /hospitals. Role selection at /auth/select-role. New API clients should use /api/v1/. The Ministry system health panel samples the local API and database every minute. It cannot diagnose a total service outage independently.

## Local site

Use Node 22 and Python 3.12. Run `npm ci` and `npm run dev`. Vite proxies /api to port 8000. The public site can display offline directory states when Django is unavailable.

From the project root in a separate PowerShell session with a fresh virtual environment active:

```powershell
python -m pip install -r backend/requirements.txt
$env:DEMO_MODE="1"
$env:USE_SQLITE="1"
python backend/manage.py migrate --run-syncdb
python backend/manage.py seed_demo
python backend/manage.py runserver 127.0.0.1:8000
```

Alternatively run `docker compose up --build` on a local workstation and visit http://localhost:8080. The supplied Compose configuration is restricted to training. Never expose its role shortcuts, predictable secret or database credentials. For local workflow testing, sign in as the surgeon, make a replacement offer, then use the fictional patient portal to review and accept it. Review the schedule and the Ministry reports. PostgreSQL is required to test locking under concurrent changes.

## Public releases

Training mode always suppresses public records. For a separate non-training staging database, provision PostgreSQL and set DJANGO_SECRET_KEY, ALLOWED_HOSTS, PORTAL_URL, POSTGRES_HOST, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD and POSTGRES_SSLMODE. Configure TLS and mail. Never connect training mode to that database. Back up before migrations. Review proposed changes on an isolated copy before upgrading a database created by syncdb.

The directory only shows active, public hospitals with an unexpired FacilityRelease. Each displayed specialty must be public, currently offered and explicitly verified. Changing the hospital or specialty invalidates its previous publication. A named publication operator must check authorization, coordinates, service scope, availability, expiry, image rights and approval evidence outside the application. A bounding box check cannot verify a real hospital. Restrict shell and database access.

Run `python backend/manage.py public_release reviewed.json` to validate with rollback. Add `--publish` to commit the whole release. Archive the signed source and operator record separately. Never supply patient data.

- Supply a nonempty approval_reference string and one or more of the following JSON properties.
- facilities is an array of records containing id, name, province, district, lat, lng, services (array of exact specialty names), category, availability and expires_at (ISO 8601 timestamp with offset). Optional insurance and accessibility arrays contain reviewed filter values. Optional address, phone, email, HTTPS website, hours and referral text must be approved for publication. Optional photo is a slug for a rights-cleared /facilities/SLUG.webp hosted locally. Records replace the existing approval for each included ID.
- withdraw is an array of published hospital IDs to remove.
- counts is a complete replacement snapshot. Allowed keys are hospitals, completed, districts, specialties, patients and referrals. Omitted values are unavailable. Use an empty object to withdraw all figures. Use a unique approval reference for each snapshot.

## Verification and launch limits

Run `npm run build` and `python backend/manage.py test care` with the local settings above, from backend using `python manage.py test care` if needed. Schema at /api/schema/. Current API is application-specific. No live national exchange, insurer integration or validated FHIR profile is configured. The health center workspace supports assessment referrals. Six roles are available. Public translations require native review. Portal text remains English. Existing surgical-team artwork requires provenance and licensing review.

Before live use, complete clinical validation, role and consent design, privacy and retention review, accessibility testing, threat assessment, authenticated integration testing, operational monitoring, restore drills, failover and load testing. Use managed secrets, audited release procedures, encrypted storage and transport. Do not use the included local reverse proxy as a public TLS endpoint.

## Sources

- [Ministry contact](https://www.moh.gov.rw/contact) for 912.
- Local simplified Rwanda ADM1 and ADM2 GeoJSON from [geoBoundaries gbOpen](https://www.geoboundaries.org/), The Rwanda Geo Portal and Open Data Rwanda, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Administrative context only. Device location stays in the browser. The directions link opens Google Maps with the facility coordinates.


