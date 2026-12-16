# Application data dictionary

Django field types and declared relationships. Framework-owned tables are omitted.

## User — users

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| password | CharField | False | False |  |
| last_login | DateTimeField | True | False |  |
| is_superuser | BooleanField | False | False |  |
| username | CharField | False | True |  |
| first_name | CharField | False | False |  |
| last_name | CharField | False | False |  |
| email | CharField | False | False |  |
| is_staff | BooleanField | False | False |  |
| is_active | BooleanField | False | False |  |
| date_joined | DateTimeField | False | False |  |
| role | CharField | False | False |  |
| hospital | ForeignKey | True | False | Hospital |
| language | CharField | False | False |  |
| totp_secret | TextField | False | False |  |
| state | CharField | False | False |  |
| session_version | PositiveIntegerField | False | False |  |
| enrollment | TextField | False | False |  |
| patient_code | UUIDField | True | True |  |
| contact_verified | CharField | False | False |  |
| alerts | JSONField | False | False |  |
| avatar | TextField | False | False |  |
| license_number | CharField | False | False |  |
| license_until | DateField | True | False |  |
| license_reference | CharField | False | False |  |
| affiliation_reference | CharField | False | False |  |
| challenge | UUIDField | True | True |  |
| otp_digest | CharField | False | False |  |
| otp_until | DateTimeField | True | False |  |
| otp_attempts | PositiveSmallIntegerField | False | False |  |
| totp_last_step | BigIntegerField | False | False |  |
| groups | ManyToManyField | False | False | Group |
| user_permissions | ManyToManyField | False | False | Permission |

## NationalRelease — care_nationalrelease

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| approval_reference | CharField | False | True |  |
| published_at | DateTimeField | True | False |  |
| hospitals | PositiveIntegerField | True | False |  |
| completed | PositiveIntegerField | True | False |  |
| districts | PositiveIntegerField | True | False |  |
| specialties | PositiveIntegerField | True | False |  |
| patients | PositiveIntegerField | True | False |  |
| referrals | PositiveIntegerField | True | False |  |

## FacilityRelease — care_facilityrelease

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| hospital | OneToOneField | False | True | Hospital |
| approval_reference | CharField | False | False |  |
| published_at | DateTimeField | True | False |  |
| expires_at | DateTimeField | False | False |  |
| category | CharField | False | False |  |
| availability | CharField | False | False |  |
| photo | SlugField | False | False |  |
| address | CharField | False | False |  |
| phone | CharField | False | False |  |
| email | CharField | False | False |  |
| website | CharField | False | False |  |
| hours | CharField | False | False |  |
| referral | CharField | False | False |  |
| insurance | JSONField | False | False |  |
| accessibility | JSONField | False | False |  |
| latitude | FloatField | False | False |  |
| longitude | FloatField | False | False |  |
| verified_services | ManyToManyField | False | False | Specialty |

## Hospital — hospitals

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| name | CharField | False | True |  |
| province | CharField | False | False |  |
| district | CharField | False | False |  |
| description | CharField | False | False |  |
| public | BooleanField | False | False |  |
| active | BooleanField | False | False |  |
| specialties | ManyToManyField | False | False | Specialty |

## Specialty — surgical_specialties

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| name | CharField | False | True |  |
| description | CharField | False | False |  |
| public | BooleanField | False | False |  |

## Department — departments

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| hospital | ForeignKey | False | False | Hospital |
| name | CharField | False | False |  |

## Equipment — medical_equipment

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| name | CharField | False | True |  |

## Procedure — surgical_procedures

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| specialty | ForeignKey | False | False | Specialty |
| name | CharField | False | True |  |
| needs_icu | BooleanField | False | False |  |
| equipment | ManyToManyField | False | False | Equipment |

## Doctor — doctors

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| profession | CharField | False | False |  |
| user | OneToOneField | False | True | User |
| specialty | ForeignKey | False | False | Specialty |
| available | BooleanField | False | False |  |

## Room — operating_rooms

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| hospital | ForeignKey | False | False | Hospital |
| name | CharField | False | False |  |
| available | BooleanField | False | False |  |

## Resource — hospital_resources

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| hospital | ForeignKey | False | False | Hospital |
| equipment | ForeignKey | True | False | Equipment |
| kind | CharField | False | False |  |
| quantity | PositiveIntegerField | False | False |  |
| maintenance | BooleanField | False | False |  |

## Patient — patients

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| user | OneToOneField | True | True | User |
| identification_number | CharField | False | True |  |
| full_name | CharField | False | False |  |
| date_of_birth | DateField | False | False |  |
| gender | CharField | False | False |  |
| phone | CharField | False | False |  |
| district | CharField | False | False |  |
| hospital | ForeignKey | False | False | Hospital |
| assigned_doctor | ForeignKey | True | False | Doctor |

## Waiting — waiting_lists

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| reference | UUIDField | False | True |  |
| patient | ForeignKey | False | False | Patient |
| procedure | ForeignKey | False | False | Procedure |
| hospital | ForeignKey | False | False | Hospital |
| priority | PositiveSmallIntegerField | False | False |  |
| priority_approved_by | ForeignKey | False | False | User |
| status | CharField | False | False |  |
| ready | BooleanField | False | False |  |

## PriorityHistory — patient_priorities

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| waiting | ForeignKey | False | False | Waiting |
| priority | PositiveSmallIntegerField | False | False |  |
| clinician | ForeignKey | False | False | User |
| reason | CharField | False | False |  |

## Campaign — surgery_campaigns

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| name | CharField | False | False |  |
| specialty | ForeignKey | False | False | Specialty |
| starts | DateField | False | False |  |
| ends | DateField | False | False |  |
| capacity | PositiveIntegerField | False | False |  |
| hospitals | ManyToManyField | False | False | Hospital |

## Appointment — surgery_appointments

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| waiting | ForeignKey | False | False | Waiting |
| hospital | ForeignKey | False | False | Hospital |
| room | ForeignKey | False | False | Room |
| surgeon | ForeignKey | False | False | Doctor |
| campaign | ForeignKey | True | False | Campaign |
| start | DateTimeField | False | False |  |
| end | DateTimeField | False | False |  |
| status | CharField | False | False |  |
| outcome | CharField | False | False |  |
| cancellation_requested | BooleanField | False | False |  |

## Cancellation — surgery_cancellations

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| appointment | OneToOneField | False | True | Appointment |
| reason | CharField | False | False |  |
| actor | ForeignKey | False | False | User |

## Slot — available_slots

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| cancellation | OneToOneField | False | True | Cancellation |
| appointment | OneToOneField | True | True | Appointment |
| open | BooleanField | False | False |  |

## Replacement — replacement_requests

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| expires_at | DateTimeField | True | False |  |
| slot | ForeignKey | False | False | Slot |
| waiting | ForeignKey | False | False | Waiting |
| status | CharField | False | False |  |
| clinician | ForeignKey | True | False | User |

## Referral — hospital_referrals

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| waiting | ForeignKey | False | False | Waiting |
| source | ForeignKey | False | False | Hospital |
| destination | ForeignKey | False | False | Hospital |
| status | CharField | False | False |  |
| requester | ForeignKey | False | False | User |
| clinician | ForeignKey | True | False | User |

## Notification — notifications

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| recipient | ForeignKey | False | False | User |
| event | CharField | False | False |  |
| read | BooleanField | False | False |  |

## AppointmentHistory — appointment_history

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| appointment | ForeignKey | False | False | Appointment |
| actor | ForeignKey | False | False | User |
| status | CharField | False | False |  |
| start | DateTimeField | False | False |  |
| end | DateTimeField | False | False |  |

## Audit — audit_logs

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| actor | ForeignKey | True | False | User |
| event | CharField | False | False |  |
| target | CharField | False | False |  |

## RegistryEntry — care_registryentry

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| source | CharField | False | False |  |
| name | CharField | False | False |  |
| application | TextField | False | False |  |
| normalized_name | CharField | False | True |  |
| category | CharField | False | False |  |
| province | CharField | False | False |  |
| district | CharField | False | False |  |
| sector | CharField | False | False |  |
| cell | CharField | False | False |  |
| code | CharField | True | True |  |
| hospital | OneToOneField | True | True | Hospital |
| reviewer | ForeignKey | True | False | User |
| reviewed_at | DateTimeField | True | False |  |
| status | CharField | False | False |  |

## SupportTicket — care_supportticket

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| reference | UUIDField | False | True |  |
| topic | CharField | False | False |  |
| email | CharField | False | False |  |
| message | CharField | False | False |  |
| status | CharField | False | False |  |

## AssessmentReferral — care_assessmentreferral

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| reference | UUIDField | False | True |  |
| source | ForeignKey | False | False | Hospital |
| destination | ForeignKey | False | False | Hospital |
| requester | ForeignKey | False | False | User |
| patient_reference | CharField | False | False |  |
| assessment | CharField | False | False |  |
| response | CharField | False | False |  |
| status | CharField | False | False |  |
| clinician | ForeignKey | True | False | User |

## CareEvent — care_careevent

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| patient | ForeignKey | False | False | Patient |
| waiting | ForeignKey | True | False | Waiting |
| hospital | ForeignKey | False | False | Hospital |
| actor | ForeignKey | False | False | User |
| kind | CharField | False | False |  |
| stage | CharField | False | False |  |
| status | CharField | False | False |  |
| content | TextField | False | False |  |
| attachment | TextField | False | False |  |
| due | DateTimeField | True | False |  |
| reminded | BooleanField | False | False |  |
| parent | ForeignKey | True | False | CareEvent |
| rating | PositiveSmallIntegerField | True | False |  |

## ProxyGrant — care_proxygrant

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| patient | ForeignKey | False | False | Patient |
| caregiver | ForeignKey | False | False | User |
| reviewer | ForeignKey | True | False | User |
| expires | DateField | False | False |  |
| evidence | TextField | False | False |  |
| revoked | BooleanField | False | False |  |

## IdentityPass — care_identitypass

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| user | ForeignKey | False | False | User |
| digest | CharField | False | True |  |
| expires | DateTimeField | False | False |  |

## Delivery — care_delivery

| Field | Type | Nullable | Unique | References |
|---|---|---|---|---|
| id | BigAutoField | False | True |  |
| created_at | DateTimeField | False | False |  |
| updated_at | DateTimeField | False | False |  |
| notification | ForeignKey | False | False | Notification |
| channel | CharField | False | False |  |
| sent | BooleanField | False | False |  |
| attempts | PositiveSmallIntegerField | False | False |  |
