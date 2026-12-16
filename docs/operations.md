# SurgiConnect Rwanda ? Operations and training

## Intended use

This is an implementation under development for evaluation. The platform coordinates planned surgery. Emergency care remains outside its scheduling process. The Ministry [lists 912](https://www.moh.gov.rw/contact). Do not send personal details through a public feedback form.

## Roles and training exercises

Use disposable training databases. Start at [/auth/select-role](http://127.0.0.1:5173/auth/select-role). In local training, use the labeled fictional role button. A route selects a form. Server-side account permissions govern access. Sign out between exercises.

| Role | Exercise | Acceptance check |
| --- | --- | --- |
| Patient | Open Dashboard, Waiting List and Surgery Schedule. Review an approved offer and its expiry before responding. | A declined or expired offer leaves registration and priority intact. An accepted offer appears once in Surgery Schedule. |
| Hospital administrator | Review departments, room availability and resources. Open User Accounts, choose an approved institutional role, save and request activation. | Only the institution?s records are accessible. Confirm identities outside the training app before any real activation. |
| Doctor | Review pending waiting records. Record a reason, readiness and priority. Review replacement suggestions and current eligibility before making an offer. | The offer can be accepted only while eligibility and capacity still pass validation. Record outcomes after the authorized workflow. |
| Coordinator | Check upcoming appointments and resource constraints. Confirm that the planned case has clinical approval. Use appointment actions for rescheduling or an authorized cancellation. | A cancellation records its reason and history. Future slots generate suggestions only for matching ready requests. |
| Health center | Find a destination ID under Hospitals. Create an assessment referral with a local reference. A doctor at the receiving institution reviews the request. | The referring institution can see the response. Acceptance creates no booking and gives no surgical priority. |
| Ministry reviewer | Review Facility verification, resolve the institution against the source and check an authoritative identifier before approval. | New facilities start inactive. Review status never grants a surgical listing by itself. |
| Support reviewer | With the additional view_supportticket permission, review the reference and topic. Resolve only after authorized handling with change_supportticket permission. | Verify that public users cannot retrieve submissions. The support form sends no external email. |

## Controlled release

Start from a clean database for these migrations. Existing pre-migration installations need a schema comparison and an upgrade rehearsal. Never blindly mark migrations applied. Back up and restore to a separate environment first.

1. Run `python backend/manage.py migrate` and `python backend/manage.py check`. Use PostgreSQL for concurrency testing.
2. Review [the Ministry directory](https://www.moh.gov.rw/affiliates-teaching-hospitals/hospitals) against the dated source snapshot. Import from the project root with `python backend/manage.py import_registry backend/registry/ministry.csv --source https://www.moh.gov.rw/affiliates-teaching-hospitals/hospitals`. On 14 December 2026 the extracted table contained 57 rows across 29 district names. Rwamagana is absent. This source is neither a list of participating surgical hospitals nor a complete licensed private registry.
3. Review data gaps and near duplicates manually. The importer normalizes case and punctuation. It rejects conflicting sources and changes to linked identities. Use the same columns and a separate HTTPS source for approved private registries. Investigate renamed or missing facilities separately. An absent row does not automatically revoke an approval.
4. Require external evidence for identity, license, clinical services, staffing and geolocation. Use the release procedure in the README. Withdraw inaccurate information immediately. Do not treat an empty directory as a report that no care is available.
5. Schedule `python backend/manage.py expire_offers` periodically, for example every minute. The default 60-minute offer window is an engineering assumption for testing. Obtain institutional approval for OFFER_MINUTES. Acceptance checks time independently of this job.
6. Regenerate schema artifacts with `python backend/manage.py document_schema` and `python backend/manage.py spectacular --file docs/openapi.yaml --fail-on-warn`. Confirm all authorized workflows against the actual API before a pilot.

## Downtime and recovery exercise

- The incident lead freezes writes if connectivity or database authority is uncertain. Institutions use their approved controlled downtime register with a unique event ID, site, operator, patient reference, timestamp, action and clinical signoff. No local browser booking is authoritative.
- Keep database snapshots, WAL and encrypted object versions in independently protected storage. Record the latest verified restore point. The data owner must approve recovery objectives and retention before deployment.
- Restore to an isolated PostgreSQL instance. Verify key access, migrations, record counts, event history and open offers. Check appointment overlap by patient, clinician and room, and reconcile reservations and referrals against the downtime register. Do not automatically replay late offers.
- Two authorized reviewers resolve discrepancies, record the decision and obtain clinical signoff. Rotate exposed keys, invalidate affected sessions and reopen writes only on the selected primary. Notify affected institutions through approved channels.
- Record actual recovery time, lost events, unresolved errors, patient communication and remediation owners. Run a measured drill before release. No restore or failover exercise has been completed here.
