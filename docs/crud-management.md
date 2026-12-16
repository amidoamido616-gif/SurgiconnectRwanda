# SurgiConnect dashboard and API walkthrough

Use fictional data on the training servers. The main portal on port 5173, the separate preview on 5188 and the assessment API on 8081 each have their own database. Use the same server for the entire demonstration. The hospital administrator training account on 5173 was suspended at test time. Its access remains blocked.

## Demonstrate CRUD

1. Open [Ministry sign-in](http://127.0.0.1:5173/#login/ministry), select Ministry administrator in the training section and choose **Specialties**.
2. Select **Add New Record**, enter a unique fictional name, keep Public off and select **Save Changes**. Search for the new name.
3. Select **View Details**. Check the ID and name, then use **Back**.
4. Select **Edit Record**, change the description and select **Save Changes**. Use **Refresh**. Sign out and sign back in to verify the change.
5. Select **Delete Record** on the fictional item. Try **Cancel** first. Reopen the dialog, check the ID and select **Confirm Delete**. An item with protected references cannot be removed.

![Specialties dashboard and actions](crud-dashboard.png)

## Role and endpoint map

All paths below are relative to /api/v1/. Protected calls use the authenticated user's Bearer token. Lists use GET and creation uses POST. On the six full CRUD endpoints append {id}/ for GET, PUT, PATCH and DELETE. The dashboard sends PUT for a complete specialty form and PATCH for the other editors.

| Dashboard and location | Paths | Available actions |
|---|---|---|
| Ministry → Specialties, Procedures, Equipment | specialties/, procedures/, equipment/ | Full CRUD on catalogue entries subject to dependency checks |
| [Hospital administrator](http://127.0.0.1:5188/#login/hospital) → Departments, Operating rooms, Resources | departments/, rooms/, resources/ | Full CRUD within the user's own hospital |
| Ministry → Facility verification and Hospitals | registry/, registry/{id}/verify/, hospitals/ | Inspect applications, approve or reject them, maintain facilities and change active status |
| Hospital administrator → Hospitals, Doctors and surgeons | hospitals/{id}/, doctors/ | Edit local description, create approved clinical profiles and change availability |
| Doctor → Patient records and Waiting list | patients/, waiting/, waiting/{id}/review/ | Create and correct assigned records, record authorized review decisions |
| Staff and patients → Surgery schedule | appointments/, appointments/{id}/transition/ | View history, confirm or request cancellation. Authorized staff can schedule and reschedule. Only the assigned surgeon records start and completion |
| Referrals and assessment referrals | referrals/, referrals/{id}/review/, assessments/, assessments/{id}/review/ | Submit and review within the assigned role. Local administrators assign reviewers through User management |
| Patient or clinician → Care and communication | care/, preferences/, auth/profile/ | Read permitted cases, submit booking requests, documents, messages, reminders and progress. Change permitted language and notification settings |
| Patient or local administrator → Care and communication | care/ | Submit feedback and complaints or respond and close complaints. Search and page through up to 100 recent activity entries per feed |
| User management and hospital staff | identity/ | Invite, review credentials, assign staff and suspend accounts within scope. Super administrators can restore access, change eligible roles and configure direct Ministry support permissions |
| Ministry → Support requests | support/, support/{id}/resolve/ | View or resolve tickets when granted the corresponding permission |

For clinical decisions open **Actions** where applicable. Existing workflow rules retain clinical history. A patient can withdraw their own unbooked request. A doctor can cancel their own future follow-up reminder. POST care/ with operation withdraw_booking or cancel_follow_up, waiting set to the case ID and id set to the event ID. Cancellation updates the event status, writes an audit entry and notifies the relevant party. A booked appointment uses the separate appointment workflow.

Support permissions use POST identity/ with operation support_access, the Ministry user id and support_access set to none, view or resolve. This changes direct grants only. It does not change group permissions or grant access to clinical records. Deployment secrets, MFA policies and clinical rules stay outside the dashboard.

## Reproduce API checks

Start **Start Assessment API.cmd**. Use [Swagger UI](http://127.0.0.1:8081/api/v1/docs/) or import the [Postman collection](SurgiConnect.postman_collection.json). The collection is bound to loopback, uses temporary variables and deletes only its own new equipment record. Run in order using Postman Collection Runner or Newman.

```sh
newman run docs/SurgiConnect.postman_collection.json
python deployment/check_assessment.py
```

See [OpenAPI](openapi.yaml) for schemas and [HTTP test evidence](testing-report.md) for expected and observed responses. The following results were obtained locally using SQLite and synthetic data.

| Check | Result |
|---|---|
| Django and React | 48 backend tests and 30 frontend tests passed |
| Swagger UI in Chrome | Equipment POST 201, GET 200, PUT 200, PATCH 200, DELETE 204 |
| Postman collection via Newman | 13 requests, 17 assertions, zero failures |
| HTTP script | 22 checks passed, including invalid data, duplicate names, anonymous access, forbidden access, missing records and revoked credentials |
| Database outage | Django tests injected database errors for readiness and equipment listing, checked 503 and confirmed internal details were withheld |
| Browser | Created, edited and deleted synthetic items across six modules. Checked cancel, prefilled values, refresh and persistence across a new sign-in. Checked Specialties at 390, 768 and 1440 pixels |
| Build | TypeScript and Vite succeeded with a chunk size warning |

## Implementation files

- src/portal.tsx, src/portal.css and src/api.ts implement record actions, filters, forms, status reporting and confirmation.
- src/Identity.tsx and src/Care.tsx with src/journey.css handle permission controls and clinical activity.
- backend/care/api.py, extensions.py, identity.py and journey.py implement scoped records, filtering, ticket grants and cancellations. management/commands/deliver_alerts.py skips cancelled follow-ups.
- backend/care/contracts.py supplies OpenAPI metadata. backend/care/test_assessment.py, test_journey.py and tests/interface.test.tsx cover the changes.

Production PostgreSQL, live delivery providers and regulatory approval were outside this local CRUD verification.
