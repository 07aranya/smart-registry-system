# ER diagram and database design

## Entity relationship diagram

```mermaid
erDiagram
    USERS ||--o{ PROPERTY : owns_currently
    USERS ||--o{ TRANSACTIONS : performs
    PROPERTY ||--o{ TRANSACTIONS : has
    PROPERTY ||--o{ OWNERSHIP_HISTORY : records
    TRANSACTIONS ||--o| OWNERSHIP_HISTORY : creates
    USERS o|--o{ OWNERSHIP_HISTORY : previous_owner
    USERS ||--o{ OWNERSHIP_HISTORY : new_owner
    PROPERTY ||--o{ DOCUMENTS : has
    PROPERTY ||--o| PROPERTY_QR : identifies
    PROPERTY ||--o| PROPERTY_LOCATION : located_at
    PROPERTY ||--o{ MAHARASHTRA_712_EXTRACT : represented_by
    TRANSACTIONS ||--o| DIGITAL_SIGNATURES : signed_by_demo_key

    USERS {
        int user_id PK
        varchar full_name
        varchar email UK
        varchar phone UK
        enum user_type
    }
    PROPERTY {
        int property_id PK
        varchar property_number UK
        varchar property_type
        decimal area
        varchar location
        varchar city
        varchar state
        char pincode
        int current_owner_id FK
        varchar property_status
    }
    TRANSACTIONS {
        int transaction_id PK
        int property_id FK
        enum transaction_type
        datetime transaction_date
        int performed_by FK
        char previous_data_hash
        char current_data_hash
        enum transaction_status
    }
    OWNERSHIP_HISTORY {
        int history_id PK
        int property_id FK
        int transaction_id FK_UK
        int previous_owner_id FK
        int new_owner_id FK
        datetime transfer_date
    }
    DOCUMENTS {
        int document_id PK
        int property_id FK
        varchar document_type
        varchar document_number
        char document_hash
        varchar verification_status
    }
    PROPERTY_QR {
        int qr_id PK
        int property_id FK
        varchar qr_token
    }
    PROPERTY_LOCATION {
        int property_id PK_FK
        varchar village
        varchar taluka
        varchar district
        decimal latitude
        decimal longitude
    }
    MAHARASHTRA_712_EXTRACT {
        bigint extract_id PK
        int property_id FK
        varchar extract_number UK
        varchar survey_number
        varchar recorded_owner_name
        decimal area
        boolean is_synthetic
    }
    DIGITAL_SIGNATURES {
        bigint signature_id PK
        int transaction_id FK_UK
        varchar algorithm
        char payload_hash
        text public_key_pem
        text signature_base64
    }
```

The diagram describes the logical model. The exact column types and constraints for the six core tables (`USERS`, `PROPERTY`, `TRANSACTIONS`, `OWNERSHIP_HISTORY`, `DOCUMENTS`, and `PROPERTY_QR`) are defined by the supplied starter database. The application migrations add the four extension tables shown above.

## Entities and key relationships

- **USERS** stores registry users and staff. `user_id` is its primary key; email and phone are unique identifiers.
- **PROPERTY** stores each registered parcel and its current owner. `current_owner_id` references `USERS`; `property_number` is unique.
- **TRANSACTIONS** records registration, transfer, and other registry actions. Each row references one property and the user who performed it. Hash columns link transaction records in order.
- **OWNERSHIP_HISTORY** records the old and new owners associated with a transaction. Its transaction reference is unique, preventing a transaction from creating duplicate ownership history.
- **DOCUMENTS** stores document metadata and a SHA-256 digest. It stores metadata and hashes in this prototype, rather than uploaded document contents.
- **PROPERTY_QR** maps a property to its verification QR token.
- **PROPERTY_LOCATION** holds village/taluka/district and optional coordinates. Its property key is also a foreign key, so the extension has at most one location row per property.
- **MAHARASHTRA_712_EXTRACT** stores a sample extract and includes `is_synthetic` to distinguish generated teaching data from official records.
- **DIGITAL_SIGNATURES** stores one demonstration signature per transaction, its payload hash, public key, algorithm, and signature text. The private key remains local to the app.

The core cardinalities are one user to many currently owned properties; one property to many transactions and history rows; one performer to many transactions; and one property to many documents. A transaction has zero or one ownership-history row because not every registry event changes ownership. A property's location is optional and one-to-one. A transaction can have at most one signature in this implementation.

## Normalization notes

The core tables separate people, parcels, actions, ownership events, and documents so each fact has one natural home. Primary keys identify rows; foreign keys enforce references. This supports the main goals of 1NF (atomic column values), 2NF (non-key facts depend on their row key), and 3NF (owner details live in `USERS`, not repeated in every property row). The property stores a current-owner reference for efficient current-state queries; the history table separately preserves prior ownership events. Views such as `current_property_ownership` combine those relations for reporting without duplicating stored owner names.

## Integrity and transaction flow

The Flask registration flow validates inputs and creates the parcel, registration transaction, initial history, document metadata, and QR association in a database transaction. The transfer flow calls the existing `transfer_property` stored procedure; starter triggers update ownership and append transaction/history rows. The additive hash trigger then calculates the transaction's previous and current digest. A failed operation is rolled back, preserving atomicity.

Each transaction hash is SHA-256 over the preceding digest and a canonical JSON payload containing the transaction and linked history fields. The first record links from 64 zeroes. Verification recomputes hashes in transaction order and checks each previous-hash link. A changed linked field breaks verification. This is a tamper-evident hash chain stored in one database; it does not provide peer consensus, distributed storage, or protection against an administrator who can rewrite the entire database and hashes.

## Application architecture

```text
Browser UI (HTML/CSS/JavaScript)
        | JSON over local HTTP
Flask routes and validation (app.py)
        | parameterized SQL / stored procedures
MySQL relational schema, views, triggers, transactions
        | local cryptographic utility
SHA-256 history verification + Ed25519 demo signatures
```

The map and dashboard read MySQL-backed API results. Coordinates, generated extracts, and seeded owners/properties are fictional demo data; they must not be presented as legal or survey records.
