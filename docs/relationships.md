# Database relationships

```mermaid
erDiagram
    User {
        BigAutoField id PK
        CharField password
        DateTimeField last_login
        BooleanField is_superuser
        CharField username UK
        CharField first_name
        CharField last_name
        CharField email
        BooleanField is_staff
        BooleanField is_active
        DateTimeField date_joined
        CharField role
        ForeignKey hospital_id FK
        CharField language
        TextField totp_secret
        CharField state
        PositiveIntegerField session_version
        TextField enrollment
        UUIDField patient_code UK
        CharField contact_verified
        JSONField alerts
        TextField avatar
        CharField license_number
        DateField license_until
        CharField license_reference
        CharField affiliation_reference
        UUIDField challenge UK
        CharField otp_digest
        DateTimeField otp_until
        PositiveSmallIntegerField otp_attempts
        BigIntegerField totp_last_step
    }
    Hospital |o--o{ User : hospital
    Group }o--o{ User : groups
    Permission }o--o{ User : user_permissions
    NationalRelease {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        CharField approval_reference UK
        DateTimeField published_at
        PositiveIntegerField hospitals
        PositiveIntegerField completed
        PositiveIntegerField districts
        PositiveIntegerField specialties
        PositiveIntegerField patients
        PositiveIntegerField referrals
    }
    FacilityRelease {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        OneToOneField hospital_id UK, FK
        CharField approval_reference
        DateTimeField published_at
        DateTimeField expires_at
        CharField category
        CharField availability
        SlugField photo
        CharField address
        CharField phone
        CharField email
        CharField website
        CharField hours
        CharField referral
        JSONField insurance
        JSONField accessibility
        FloatField latitude
        FloatField longitude
    }
    Hospital ||--o| FacilityRelease : hospital
    Specialty }o--o{ FacilityRelease : verified_services
    Hospital {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        CharField name UK
        CharField province
        CharField district
        CharField description
        BooleanField public
        BooleanField active
    }
    Specialty }o--o{ Hospital : specialties
    Specialty {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        CharField name UK
        CharField description
        BooleanField public
    }
    Department {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey hospital_id FK
        CharField name
    }
    Hospital ||--o{ Department : hospital
    Equipment {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        CharField name UK
    }
    Procedure {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey specialty_id FK
        CharField name UK
        BooleanField needs_icu
    }
    Specialty ||--o{ Procedure : specialty
    Equipment }o--o{ Procedure : equipment
    Doctor {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        CharField profession
        OneToOneField user_id UK, FK
        ForeignKey specialty_id FK
        BooleanField available
    }
    User ||--o| Doctor : user
    Specialty ||--o{ Doctor : specialty
    Room {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey hospital_id FK
        CharField name
        BooleanField available
    }
    Hospital ||--o{ Room : hospital
    Resource {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey hospital_id FK
        ForeignKey equipment_id FK
        CharField kind
        PositiveIntegerField quantity
        BooleanField maintenance
    }
    Hospital ||--o{ Resource : hospital
    Equipment |o--o{ Resource : equipment
    Patient {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        OneToOneField user_id UK, FK
        CharField identification_number UK
        CharField full_name
        DateField date_of_birth
        CharField gender
        CharField phone
        CharField district
        ForeignKey hospital_id FK
        ForeignKey assigned_doctor_id FK
    }
    User |o--o| Patient : user
    Hospital ||--o{ Patient : hospital
    Doctor |o--o{ Patient : assigned_doctor
    Waiting {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        UUIDField reference UK
        ForeignKey patient_id FK
        ForeignKey procedure_id FK
        ForeignKey hospital_id FK
        PositiveSmallIntegerField priority
        ForeignKey priority_approved_by_id FK
        CharField status
        BooleanField ready
    }
    Patient ||--o{ Waiting : patient
    Procedure ||--o{ Waiting : procedure
    Hospital ||--o{ Waiting : hospital
    User ||--o{ Waiting : priority_approved_by
    PriorityHistory {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey waiting_id FK
        PositiveSmallIntegerField priority
        ForeignKey clinician_id FK
        CharField reason
    }
    Waiting ||--o{ PriorityHistory : waiting
    User ||--o{ PriorityHistory : clinician
    Campaign {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        CharField name
        ForeignKey specialty_id FK
        DateField starts
        DateField ends
        PositiveIntegerField capacity
    }
    Specialty ||--o{ Campaign : specialty
    Hospital }o--o{ Campaign : hospitals
    Appointment {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey waiting_id FK
        ForeignKey hospital_id FK
        ForeignKey room_id FK
        ForeignKey surgeon_id FK
        ForeignKey campaign_id FK
        DateTimeField start
        DateTimeField end
        CharField status
        CharField outcome
        BooleanField cancellation_requested
    }
    Waiting ||--o{ Appointment : waiting
    Hospital ||--o{ Appointment : hospital
    Room ||--o{ Appointment : room
    Doctor ||--o{ Appointment : surgeon
    Campaign |o--o{ Appointment : campaign
    Cancellation {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        OneToOneField appointment_id UK, FK
        CharField reason
        ForeignKey actor_id FK
    }
    Appointment ||--o| Cancellation : appointment
    User ||--o{ Cancellation : actor
    Slot {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        OneToOneField cancellation_id UK, FK
        OneToOneField appointment_id UK, FK
        BooleanField open
    }
    Cancellation ||--o| Slot : cancellation
    Appointment |o--o| Slot : appointment
    Replacement {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        DateTimeField expires_at
        ForeignKey slot_id FK
        ForeignKey waiting_id FK
        CharField status
        ForeignKey clinician_id FK
    }
    Slot ||--o{ Replacement : slot
    Waiting ||--o{ Replacement : waiting
    User |o--o{ Replacement : clinician
    Referral {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey waiting_id FK
        ForeignKey source_id FK
        ForeignKey destination_id FK
        CharField status
        ForeignKey requester_id FK
        ForeignKey clinician_id FK
    }
    Waiting ||--o{ Referral : waiting
    Hospital ||--o{ Referral : source
    Hospital ||--o{ Referral : destination
    User ||--o{ Referral : requester
    User |o--o{ Referral : clinician
    Notification {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey recipient_id FK
        CharField event
        BooleanField read
    }
    User ||--o{ Notification : recipient
    AppointmentHistory {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey appointment_id FK
        ForeignKey actor_id FK
        CharField status
        DateTimeField start
        DateTimeField end
    }
    Appointment ||--o{ AppointmentHistory : appointment
    User ||--o{ AppointmentHistory : actor
    Audit {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey actor_id FK
        CharField event
        CharField target
    }
    User |o--o{ Audit : actor
    RegistryEntry {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        CharField source
        CharField name
        TextField application
        CharField normalized_name UK
        CharField category
        CharField province
        CharField district
        CharField sector
        CharField cell
        CharField code UK
        OneToOneField hospital_id UK, FK
        ForeignKey reviewer_id FK
        DateTimeField reviewed_at
        CharField status
    }
    Hospital |o--o| RegistryEntry : hospital
    User |o--o{ RegistryEntry : reviewer
    SupportTicket {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        UUIDField reference UK
        CharField topic
        CharField email
        CharField message
        CharField status
    }
    AssessmentReferral {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        UUIDField reference UK
        ForeignKey source_id FK
        ForeignKey destination_id FK
        ForeignKey requester_id FK
        CharField patient_reference
        CharField assessment
        CharField response
        CharField status
        ForeignKey clinician_id FK
    }
    Hospital ||--o{ AssessmentReferral : source
    Hospital ||--o{ AssessmentReferral : destination
    User ||--o{ AssessmentReferral : requester
    User |o--o{ AssessmentReferral : clinician
    CareEvent {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey patient_id FK
        ForeignKey waiting_id FK
        ForeignKey hospital_id FK
        ForeignKey actor_id FK
        CharField kind
        CharField stage
        CharField status
        TextField content
        TextField attachment
        DateTimeField due
        BooleanField reminded
        ForeignKey parent_id FK
        PositiveSmallIntegerField rating
    }
    Patient ||--o{ CareEvent : patient
    Waiting |o--o{ CareEvent : waiting
    Hospital ||--o{ CareEvent : hospital
    User ||--o{ CareEvent : actor
    CareEvent |o--o{ CareEvent : parent
    ProxyGrant {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey patient_id FK
        ForeignKey caregiver_id FK
        ForeignKey reviewer_id FK
        DateField expires
        TextField evidence
        BooleanField revoked
    }
    Patient ||--o{ ProxyGrant : patient
    User ||--o{ ProxyGrant : caregiver
    User |o--o{ ProxyGrant : reviewer
    IdentityPass {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey user_id FK
        CharField digest UK
        DateTimeField expires
    }
    User ||--o{ IdentityPass : user
    Delivery {
        BigAutoField id PK
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey notification_id FK
        CharField channel
        BooleanField sent
        PositiveSmallIntegerField attempts
    }
    Notification ||--o{ Delivery : notification
```
