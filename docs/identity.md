# Identity and access operations

## Local training

Use fictional information only. Close the previous local training server before starting **Start SurgiConnect.cmd**. The launcher applies migrations and prepares demo roles when it starts Django. A previously running server started with --noreload must be restarted for new Python code. The default frontend is http://localhost:5173. Docker Compose uses http://localhost:8080. Never expose either training setup publicly.

Windows training mail is written to %TEMP%/surgiconnect-training-mail. Docker training mail stays inside the API container under /tmp/surgiconnect-training-mail. These files contain usable training codes and links. Restrict access and dispose of them after the demonstration. No email provider is called by these configurations. Demo sign-in deliberately skips MFA for seeded fictional users only. Do not enable demo mode on a real database.

## Account workflows

- Open /patient/login and choose Create patient account. The patient enters the email code and sets a password. Staff can start registration from Hospital administrator → User management → Register a patient. Only the patient should complete verification. Email or phone possession does not establish clinical identity. See [Patient journeys](patient-journey.md) for SMS and assisted access.
- Use Link patient account after checking identity against the local hospital record and record an opaque evidence reference. Never enter a national ID or clinical notes as evidence. One account links to one patient. Limited read-only sharing requires an explicit caregiver grant and review. It does not create a legal guardianship. Use Assign patient for the responsible doctor.
- Open /doctor/login to submit a licence number and hospital. After email verification a Ministry reviewer records the result of a manual licence check, supporting evidence reference and expiry. A local hospital administrator independently confirms affiliation. Both approvals trigger a private activation link. A hospital administrator creates the surgeon specialty profile in Surgeons. Clinical work needs a separate assignment. The reviewer responsibilities are proposed and need formal approval. No regulator integration is configured.
- Use /hospital/login to submit a facility. Ministry users review requests under Facility verification. A newly approved facility starts inactive. Check its details before activation in Hospitals. Directory publication remains a separate process.
- The first Super Administrator receives an operator-issued invitation. Later national and hospital administrators are invited from /super-admin/login → User management. Local administrators can invite only operational roles at their own hospital. Role changes between local non-clinical staff roles require fresh activation. National and clinical roles cannot be granted by converting an existing local account.
- Referral Officers use /referral-officer/login. Health Center and Coordinator remain separate roles. Receiving hospitals assign pending assessments and referrals to clinicians by local record ID. Only training mode routes automatically when exactly one available clinician exists.
- Staff activation requires adding the private key to an authenticator and submitting the current code with a password. Wait for a new 30-second code before first login. Email recovery changes the password without removing MFA. Invitations expire after 30 minutes. Super administrators can resend invitations. Lost authenticator recovery requires a separately approved identity-proofing process.
- Profile pictures accept JPEG and PNG up to 1 MB. Notifications belong to the signed-in recipient. Sign-out invalidates all sessions for that account. By default the browser keeps credentials in memory. Remember me uses a rotating HttpOnly SameSite Strict refresh cookie limited to the authentication path and an eight-hour session ceiling.

## Deployment gates

Back up the database and test restoration before migration. Stop old API workers and review existing administrators, inactive accounts and clinical assignments. Legacy users retain their previous account status. Existing production doctors need documented licence and affiliation checks before login. Reconcile any pre-existing pending accounts and unassigned referrals manually. Existing JWTs lack a session version and require fresh sign-in.

Install backend/requirements.txt. Configure DJANGO_SECRET_KEY, ACCOUNT_ENCRYPTION_KEY (a separate Fernet key), ALLOWED_HOSTS, PORTAL_URL (HTTPS frontend origin), POSTGRES_HOST, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_PORT, POSTGRES_SSLMODE, EMAIL_HOST, EMAIL_PORT, EMAIL_HOST_USER, EMAIL_HOST_PASSWORD and DEFAULT_FROM_EMAIL through the deployment secret store. Use TLS with a trusted PostgreSQL CA. Keep DEMO_MODE, LOCAL_MAIL_PREVIEW, IDENTITY_PREVIEW and USE_SQLITE disabled. Configure trusted proxy headers only behind a controlled proxy. Preserve the encryption key in an approved key store. Losing it prevents staff sign-in. Application-level encryption covers authenticator seeds, new intake data, care-event text, uploaded medical images and caregiver evidence. Existing clinical fields, account identifiers, avatars and metadata still require infrastructure-level protection. Require storage and backup encryption for all personal and clinical records.

From the repository root, in the configured deployment environment, run

    python backend/manage.py check --deploy
    python backend/manage.py migrate --plan
    python backend/manage.py migrate
    python backend/manage.py invite_superadmin USERNAME EMAIL FIRST_NAME LAST_NAME

Confirm the recipient out of band. Repeating the command for the original unactivated recipient invalidates the older invitation. Never log codes, passwords, JWTs, activation links or patient data. Configure shared throttling across workers, mail monitoring, restricted audit retention, incident response and a reviewed recovery process. Test concurrent approvals, token rotation, database locks, SMTP delivery, MFA and accessibility in staging.

## API reference

All paths below are relative to /api/v1/. Protected endpoints require a bearer access token.

| Method | Path | Purpose |
|---|---|---|
| GET | auth/facilities/ | Active facility choices |
| POST | auth/register/ | Patient, doctor or facility request, including authenticated assisted registration |
| POST | auth/verify/ | Consume or resend a challenge |
| POST | auth/login/, auth/refresh/, auth/logout/ | Session lifecycle |
| POST | auth/reset/, auth/reset/complete/ | Recovery and activation |
| GET, PATCH | auth/profile/ | Private profile and language |
| POST | auth/picture/ | Normalize and store a profile picture |
| GET | identity/ | Scoped accounts, counts, assignment queue or Super Admin history and audit |
| POST | identity/ | Invite, review, assign, suspend, restore and change authorized roles |
| POST | registry/{id}/verify/ | Ministry facility decision |
| GET | accounts/ | Read-only compatibility directory |

## Governance

No Ministry authorization or legal compliance certification is implied. Obtain signed authorization rules for the actors, licensing evidence, clinical assignments, notification content and purposes of processing. Review lawful basis, privacy notices, retention, hosting, transfer safeguards, rights handling, breach response and registration with the responsible data protection officer. Complete the applicable impact assessment and independent clinical and security reviews before real patient use.

- [Rwanda Data Protection Office registration guide](https://dpo.gov.rw/fileadmin/DPO/Documents/registration-guide-for-data-controller-and-processor.pdf)
- [Data Protection Office impact assessment guidance](https://dpo.gov.rw/fileadmin/DPO/ComplianceTools/-_dpia-guide-and-form.pdf)
- [Rwanda Medical and Dental Council registration policy](https://www.rmdc.rw/IMG/pdf/policy_on_registration.pdf)
