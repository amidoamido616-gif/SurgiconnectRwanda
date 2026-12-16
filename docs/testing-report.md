# ITLAD701 HTTP test evidence

Local Waitress deployment at http://127.0.0.1:8081/api/v1/ with a separate SQLite training database. No external hosting or production credentials were tested.

Reproduce with python deployment/check_assessment.py while the assessment service is running. Successful runs leave audit history and remove only the temporary equipment record.

| Check | Method | Relative URL | Expected | Actual | Result |
|---|---|---|---:|---:|---|
| public/ | GET | public/ | 200 | 200 | Pass |
| health/ | GET | health/ | 200 | 200 | Pass |
| docs/ | GET | docs/ | 200 | 200 | Pass |
| openapi.json | GET | openapi.json | 200 | 200 | Pass |
| Unauthenticated | GET | equipment/ | 401 | 401 | Pass |
| Invalid login | POST | auth/login/ | 401 | 401 | Pass |
| Training patient | POST | auth/demo/ | 200 | 200 | Pass |
| Patient cannot write catalogue | POST | equipment/ | 403 | 403 | Pass |
| Patient cannot manage users | GET | identity/ | 403 | 403 | Pass |
| Training Ministry account | POST | auth/demo/ | 200 | 200 | Pass |
| auth/profile/ | GET | auth/profile/ | 200 | 200 | Pass |
| Required field | POST | equipment/ | 400 | 400 | Pass |
| Create unique item | POST | equipment/ | 201 | 201 | Pass |
| Read | GET | equipment/3/ | 200 | 200 | Pass |
| Duplicate rejected | POST | equipment/ | 400 | 400 | Pass |
| Replace | PUT | equipment/3/ | 200 | 200 | Pass |
| Partial update | PATCH | equipment/3/ | 200 | 200 | Pass |
| Search database | GET | equipment/?search=ITLAD701-88fecbf63347 | 200 | 200 | Pass |
| Delete only the test item | DELETE | equipment/3/ | 204 | 204 | Pass |
| Confirm removal | GET | equipment/3/ | 404 | 404 | Pass |
| Logout | POST | auth/logout/ | 204 | 204 | Pass |
| Revoked token | GET | auth/profile/ | 401 | 401 | Pass |
