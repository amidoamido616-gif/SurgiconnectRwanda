# SurgiConnect Rwanda — Requirements and architecture

## Scope and acceptance baseline

This working specification covers the implemented subset of the 36-section national brief. The proposed launch authority is MINISANTE. No endorsement, clinical acceptance, registration of a controller or legal compliance is asserted.

| Requirement | Implementation | Acceptance evidence still needed |
|---|---|---|
| Public access without authentication | Localized landing content, hospital filtering, list and map, public support intake | Translation review across all routes, licensed images, keyboard, low-bandwidth, screen-reader and mobile trials |
| Verified publication | Ministry review queue, approved service intersection, expiry, publication snapshots, automatic revocation on model edits | Complete private and public registry, authoritative facility codes, surveyed coordinates, service verification and operational ownership |
| Identity and access | Eight role codes, local accounts, staff activation and TOTP, short-lived access tokens, rotating refresh tokens | Approved identity, caregiver delegation, assisted recovery, professional credential verification and federation |
| Surgical pathway | Clinician-reviewed priority, scheduling, cancellation, candidate review, referral and outcome entry | Preoperative protocols, independent clinical validation, resource freshness, staffed team reservations and full follow-up |
| Operational oversight | Restricted reports, district and specialty filters, exports, system health and audit views | Disclosure thresholds, full observability, security monitoring, workload tests and measured recovery |
| National exchange | Local versioned REST endpoints and generated OpenAPI | Authorized identifiers, agreed FHIR versions, profiles, terminology, consent, sandbox contract tests and reconciliation |

## Implementation and boundaries

```mermaid
flowchart LR
 Browser[React browser client] --> Gateway[Vite development proxy or NGINX]
 Gateway --> Views[Django REST v1]
 Views --> Scope[Role and institution checks]
 Scope --> Workflow[Transactional workflows]
 Workflow --> Store[(PostgreSQL or local SQLite)]
 Views --> Read[Public directory projection]
 Read --> Store
 Operator[Publication operator] --> Import[Reviewed release command]
 Import --> Store
 Workflow --> Inbox[In-app notifications]
```

The client uses Vite, TypeScript, React, Tailwind, Lucide, Recharts and Leaflet. The client loads map and authenticated workspace bundles on demand. Leaflet displays local GeoJSON. The portal keeps session tokens in React memory. It reloads data when the access token rotates. The server resolves scope from authenticated membership. User-interface controls are not an authorization boundary. Existing /api/ endpoints remain for compatibility with /api/v1/. The schema includes framework-generated action contracts that require client testing against the underlying serializers.

The primary datastore is PostgreSQL. The local training server uses SQLite. For an isolated PostgreSQL environment with the required extensions installed, review deployment/postgis.sql after migrations. It adds a generated geography point, GiST index, room and surgeon exclusion constraints, and history rewrite guards. The script is untested on PostgreSQL. Verify table names, extension permissions, existing overlaps and role ownership before applying it. Do not apply to the SQLite preview. Restrict database-owner rights and archive security events independently.

## Clinical workflows

```mermaid
flowchart TD
 A[Register patient] --> B[Request surgery]
 B --> C{Clinical review}
 C -->|Approved| D[Waiting list]
 D --> E{Ready and resources checked}
 E -->|Yes| F[Schedule]
 F --> G[Confirm]
 G --> H[In progress]
 H --> I[Complete and record outcome]
 F --> J[Authorized cancellation]
 G --> J
 J --> D
 J --> K[Release future slot]
 K --> L[Suggest compatible requests]
 L --> M{Clinician approval}
 M -->|Approved| N[Time-limited offer]
 N -->|Decline or timeout| D
 N -->|Accept| O{Lock and revalidate}
 O -->|Eligible| G
 O -->|Unavailable| D
```

A suggestion is based on matching hospital, procedure, readiness and absence of a pending referral. Staff still need to assess eligibility. Acceptance rechecks the time, service, patient, room, surgeon, resources and campaign under transaction locks. Decline and timeout leave priority and registration untouched. Staff must resolve holds and reassess capacity before assigning resources. The available-slot list identifies unassigned future windows. It does not prove current anesthesia, equipment or bed capacity.

```mermaid
flowchart LR
 A[Health center] --> B[Assessment request]
 B --> C[Receiving doctor review]
 C --> D[Response to source]
 E[Approved waiting record] --> F[Referral to matching facility]
 F --> G{Receiving clinician}
 G -->|Approve| H[Change assigned facility]
 G -->|Reject| I[Retain original assignment]
```

The two referral types are separate. Assessment acceptance does not authorize surgery. Arrival, transport, document exchange and formal clinical closure remain future work.

## Data protection and operational risk

Review the [Rwanda DPO health-sector guidance](https://dpo.gov.rw/fileadmin/DPO/ComplianceTools/-_Guidance_on_Personal_Data_Protection_in_the_Health_Sector__1_.pdf) and Law 058/2021 with institutional legal and privacy officers. Complete a risk assessment before any patient pilot. Record purpose, lawful authority, recipients, retention, patient rights, processor contracts and incident escalation for each data flow. Resolve data residency and transfer approval before enabling external services.

| Data | Access and purpose | Required production safeguard |
|---|---|---|
| Identity and contact | Authorized registration team and linked patient | Authoritative identity reconciliation, encryption and correction workflow |
| Assessments and referrals | Source institution and receiving clinical team | Care relationship checks, purpose logging and retention rules |
| Waiting records and appointments | Assigned institution and linked patient | Review indirect identifiers, restrict Ministry access further, test competing transactions |
| Support messages | Permissioned Ministry reviewers | Approved staffed inbox, access audit, abuse controls and removal procedure |
| Aggregates and exports | Ministry and scoped administrators | Minimum cell size and differencing controls before release |
| MFA and session material | Authentication service | External key management, protected MFA storage and monitored revocation |

Do not put patient data in URLs, telemetry, public reports or unapproved messaging channels. The current software does not provide a full retention engine, immutable external logs, encryption key service or production identity assurance. Backups and database volumes must be encrypted by the hosting environment.

## Exchange design for review

| Domain | Candidate FHIR resource |
|---|---|
| Patient, hospital and site | Patient, Organization, Location |
| Approved specialty and clinician | HealthcareService, Practitioner |
| Waiting request and assessment referral | ServiceRequest, Task |
| Room calendar and released slot | Schedule, Slot |
| Booking and outcome | Appointment, Procedure |
| Access history | AuditEvent |

These are design mappings only. No production APIs, credentials or government affiliations are assumed. Integration owners must validate identity namespaces, organization boundaries, terminology, signatures, replay prevention and retry semantics before connection.

## Visual system

Use Plus Jakarta Sans headings, Inter body and tabular metrics. Navy #082F49 conveys hierarchy, teal #087F8C marks actions, and #F0F9FA separates sections. Pair critical states with explanatory text. Keep visible focus states and a text alternative to maps. Validate zoom, contrast, keyboard order, error recovery and reduced motion before asserting WCAG conformance.

## Rollout

1. Obtain institutional workflow decisions, named data owners, identity architecture and privacy review.
2. Complete missing portal routes and harden clinical and authorization boundaries. Rehearse migrations on synthetic data.
3. Validate cancellation, conflict, disruption, resource and referral scenarios under concurrency and outages.
4. Run a supervised pilot only after written acceptance. Record incidents, reconciliation errors and clinical feedback.
5. Roll out approved sites in batches with rollback criteria and site-level training.
6. Review access, clinical safety, service availability, equity, security and restore evidence continuously.
