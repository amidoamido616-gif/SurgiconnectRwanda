# Database relationships

```mermaid
erDiagram
    User {
        BigAutoField id
        CharField password
        DateTimeField last_login
        BooleanField is_superuser
        CharField username
        CharField first_name
        CharField last_name
        CharField email
        BooleanField is_staff
        BooleanField is_active
        DateTimeField date_joined
        CharField role
        ForeignKey hospital
        CharField language
        CharField totp_secret
        BigIntegerField totp_last_step
        ManyToManyField groups
        ManyToManyField user_permissions
    }
    Hospital |o--o{ User : hospital
    Group }o--o{ User : groups
    Permission }o--o{ User : user_permissions
    NationalRelease {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        CharField approval_reference
        DateTimeField published_at
        PositiveIntegerField hospitals
        PositiveIntegerField completed
        PositiveIntegerField districts
        PositiveIntegerField specialties
        PositiveIntegerField patients
        PositiveIntegerField referrals
    }
    FacilityRelease {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        OneToOneField hospital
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
        ManyToManyField verified_services
    }
    Hospital ||--o| FacilityRelease : hospital
    Specialty }o--o{ FacilityRelease : verified_services
    Hospital {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        CharField name
        CharField province
        CharField district
        CharField description
        BooleanField public
        BooleanField active
        ManyToManyField specialties
    }
    Specialty }o--o{ Hospital : specialties
    Specialty {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        CharField name
        CharField description
        BooleanField public
    }
    Department {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey hospital
        CharField name
    }
    Hospital ||--o{ Department : hospital
    Equipment {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        CharField name
    }
    Procedure {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey specialty
        CharField name
        BooleanField needs_icu
        ManyToManyField equipment
    }
    Specialty ||--o{ Procedure : specialty
    Equipment }o--o{ Procedure : equipment
    Doctor {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        OneToOneField user
        ForeignKey specialty
        BooleanField available
    }
    User ||--o| Doctor : user
    Specialty ||--o{ Doctor : specialty
    Room {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey hospital
        CharField name
        BooleanField available
    }
    Hospital ||--o{ Room : hospital
    Resource {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey hospital
        ForeignKey equipment
        CharField kind
        PositiveIntegerField quantity
        BooleanField maintenance
    }
    Hospital ||--o{ Resource : hospital
    Equipment |o--o{ Resource : equipment
    Patient {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        OneToOneField user
        CharField identification_number
        CharField full_name
        DateField date_of_birth
        CharField gender
        CharField phone
        CharField district
        ForeignKey hospital
        ForeignKey assigned_doctor
    }
    User |o--o| Patient : user
    Hospital ||--o{ Patient : hospital
    Doctor |o--o{ Patient : assigned_doctor
    Waiting {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        UUIDField reference
        ForeignKey patient
        ForeignKey procedure
        ForeignKey hospital
        PositiveSmallIntegerField priority
        ForeignKey priority_approved_by
        CharField status
        BooleanField ready
    }
    Patient ||--o{ Waiting : patient
    Procedure ||--o{ Waiting : procedure
    Hospital ||--o{ Waiting : hospital
    User ||--o{ Waiting : priority_approved_by
    PriorityHistory {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey waiting
        PositiveSmallIntegerField priority
        ForeignKey clinician
        CharField reason
    }
    Waiting ||--o{ PriorityHistory : waiting
    User ||--o{ PriorityHistory : clinician
    Campaign {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        CharField name
        ForeignKey specialty
        DateField starts
        DateField ends
        PositiveIntegerField capacity
        ManyToManyField hospitals
    }
    Specialty ||--o{ Campaign : specialty
    Hospital }o--o{ Campaign : hospitals
    Appointment {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey waiting
        ForeignKey hospital
        ForeignKey room
        ForeignKey surgeon
        ForeignKey campaign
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
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        OneToOneField appointment
        CharField reason
        ForeignKey actor
    }
    Appointment ||--o| Cancellation : appointment
    User ||--o{ Cancellation : actor
    Slot {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        OneToOneField cancellation
        OneToOneField appointment
        BooleanField open
    }
    Cancellation ||--o| Slot : cancellation
    Appointment |o--o| Slot : appointment
    Replacement {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        DateTimeField expires_at
        ForeignKey slot
        ForeignKey waiting
        CharField status
        ForeignKey clinician
    }
    Slot ||--o{ Replacement : slot
    Waiting ||--o{ Replacement : waiting
    User |o--o{ Replacement : clinician
    Referral {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey waiting
        ForeignKey source
        ForeignKey destination
        CharField status
        ForeignKey requester
        ForeignKey clinician
    }
    Waiting ||--o{ Referral : waiting
    Hospital ||--o{ Referral : source
    Hospital ||--o{ Referral : destination
    User ||--o{ Referral : requester
    User |o--o{ Referral : clinician
    Notification {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey recipient
        CharField event
        BooleanField read
    }
    User ||--o{ Notification : recipient
    AppointmentHistory {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey appointment
        ForeignKey actor
        CharField status
        DateTimeField start
        DateTimeField end
    }
    Appointment ||--o{ AppointmentHistory : appointment
    User ||--o{ AppointmentHistory : actor
    Audit {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        ForeignKey actor
        CharField event
        CharField target
    }
    User |o--o{ Audit : actor
    RegistryEntry {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        CharField source
        CharField name
        CharField normalized_name
        CharField category
        CharField province
        CharField district
        CharField sector
        CharField cell
        CharField code
        OneToOneField hospital
        ForeignKey reviewer
        DateTimeField reviewed_at
        CharField status
    }
    Hospital |o--o| RegistryEntry : hospital
    User |o--o{ RegistryEntry : reviewer
    SupportTicket {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        UUIDField reference
        CharField topic
        CharField email
        CharField message
        CharField status
    }
    AssessmentReferral {
        BigAutoField id
        DateTimeField created_at
        DateTimeField updated_at
        UUIDField reference
        ForeignKey source
        ForeignKey destination
        ForeignKey requester
        CharField patient_reference
        CharField assessment
        CharField response
        CharField status
        ForeignKey clinician
    }
    Hospital ||--o{ AssessmentReferral : source
    Hospital ||--o{ AssessmentReferral : destination
    User ||--o{ AssessmentReferral : requester
    User |o--o{ AssessmentReferral : clinician
```
