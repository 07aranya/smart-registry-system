# LandChain Registry

A DBMS course project demonstrating a Flask interface backed by MySQL. It combines a conventional relational registry with an append-only SHA-256 transaction history, QR verification, local Ed25519 signatures, map coordinates, and clearly labelled synthetic Maharashtra 7/12 extracts. This is an educational prototype, not a government registry or production blockchain.

## What is included

- `app.py`, `templates/`, and `static/`: the web application and API.
- `migrations/`: additive schema updates for geography, drawn parcel boundaries, signatures, synthetic extracts, search, and transaction hashing.
- `seed_demo_data.py`: idempotently adds fictional demo records; existing records are retained.
- `initialize_hash_chain.py`: one-time hash initialization for existing transactions after a backup.
- `manage_auth.py`: bootstraps the first Admin account; later users request access from `/register`.
- `backup_db.py` and `backup_logic.py`: private local SQL/data and logic backups.
- `docs/DEMO_QUERIES.sql`: 15 DBMS demonstration examples.
- `docs/ER_DIAGRAM.md`: relationship model and normalization explanation.
- `docs/PRESENTATION_AND_VIVA.md`: slide notes and 30 viva questions with answers.

## Requirements and setup

Use Python 3.10+ and MySQL 8.0+. You need a MySQL database named `land_registry` with the core tables, views, procedures, and triggers from the supplied starter project. This repository's migrations are additive; they do not create or replace the original core schema. Never commit `.env`, the `.keys/` signing key, or local database backups.

In Windows PowerShell, from this directory (`land_registry_flask`):

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Activation is optional. Run the virtual environment's Python directly as shown above, so PowerShell execution-policy restrictions do not prevent setup. If `.venv` already exists, do not recreate it; run only the pip install command. Keep the existing `.env` in place. If it does not exist, create it once with `Copy-Item .env.example .env`, then edit it locally.

Edit `.env` locally and set the MySQL connection values. Do not paste or publish the password. The default configuration is:

```text
DB_HOST=localhost
DB_PORT=3306
DB_NAME=land_registry
DB_USER=root
DB_PASSWORD=your-local-password
```

Set `FLASK_SECRET_KEY` in `.env` to a private random value (`python -c "import secrets; print(secrets.token_hex(32))"`). The application uses role-based accounts stored separately from property-owner records; the sign-in email is matched to an existing `USERS` row. After migrating, run `manage_auth.py` once to bootstrap the first Admin. Later users visit `/register` to request an account and role. Requests stay pending until an Admin approves and assigns the active role from the Account requests page.

Make sure the MySQL service is running. Apply the additive migrations and, only when you want extra fictional demo records, seed them:

```powershell
.\.venv\Scripts\python.exe migrate.py
.\.venv\Scripts\python.exe seed_demo_data.py
```

Bootstrap the first Admin with `manage_auth.py`, then start the app. Sign in as that Admin to review account requests. Other users request access through `/register`; use different people for Registrar and Approver in demonstrations.

Before initializing hashes for an older database, make a backup. The current project database has already been migrated, seeded, and hash-initialized; do not rerun the initializer on it.

```powershell
.\.venv\Scripts\python.exe backup_db.py
.\.venv\Scripts\python.exe backup_logic.py
.\.venv\Scripts\python.exe initialize_hash_chain.py
```

Start the local development server:

```powershell
.\.venv\Scripts\python.exe app.py
```

Open `http://127.0.0.1:5000`. The server is intended for local demonstration. Stop it with Ctrl+C.


The built-in server handles requests in separate threads and disables Flask's reloader. This avoids one slow database request blocking the homepage and avoids an extra reloader child process on Windows. Database connection attempts have a five-second timeout.

Verify it from a second PowerShell window:

```powershell
Invoke-WebRequest http://127.0.0.1:5000/ -UseBasicParsing
Invoke-RestMethod http://127.0.0.1:5000/health
```

`/health` should report `status: ok` and `database: connected`; opening `/` should show the sign-in page. Sign in to use protected registry APIs. If the port is already occupied, inspect the process first rather than starting another copy:

```powershell
Get-NetTCPConnection -LocalPort 5000 -State Listen | Select-Object LocalAddress, LocalPort, OwningProcess
Get-CimInstance Win32_Process -Filter "ProcessId = <PID>" | Select-Object ProcessId, CommandLine
```

Stop a process only after confirming its command line is this project's `app.py`, then start the app once using the command above.

## Suggested demonstration

1. Open the dashboard and point out live counts from MySQL.
2. Search for a property number or owner and open its details.
3. Show the ownership history and transaction hash verification.
4. Open the QR code and its verification route.
5. Compare the generated 7/12 demo extract with registry fields; emphasize that the extract is synthetic.
6. Show the map, open a property popup, and draw a user-provided parcel outline. Explain that seeded coordinates are illustrative and a drawn shape is not an official survey.
7. Sign in as a Registrar, submit a transfer request with its reason and supporting document reference, review the confirmation summary, and show that the current owner does not change while the request is pending.
8. Sign in separately as an Approver, review the request and reference, enter a decision note, then approve or reject. Only an approval changes the owner and appends the transfer to the hashed transaction history; the requester cannot approve their own request.
9. Sign a transaction locally as an Approver and verify its Ed25519 signature.
10. Use the SQL examples in `docs/DEMO_QUERIES.sql` to demonstrate joins, aggregation, subqueries, views, and procedures.

## Useful routes

| Route | Purpose |
|---|---|
| `/` | Web dashboard |
| `/health` | Application and database health |
| `/api/dashboard` | Summary counts and statistics |
| `/api/users` | Owners available for forms |
| `/api/auth/login` | Start an authenticated session |
| `/api/auth/logout` | End the current session |
| `/api/properties` | Search/list; Registrar/Admin POST registers a property |
| `/api/properties/<property-number>` | Property and ownership history |
| `/api/verify/<property-number>` | Registry, document, and chain verification |
| `/api/transfers` | Completed ownership transfer history |
| `/api/transfer-requests` | List scoped requests; Registrar/Admin POST submits a pending request |
| `/api/transfer-requests/<request-id>/decision` | Approver/Admin PUT approves or rejects; requester cannot review own request |
| `/api/map/properties` | Registry points, saved parcel outlines, and map verification status |
| `/api/properties/<property-number>/boundary` | Save/update a user-drawn parcel polygon and its center coordinate |
| `/api/712/<property-number>` | Synthetic 7/12 extract comparison |
| `/api/signatures/<transaction-id>` | List or create a local demo signature |
| `/api/ai/analyze/<property-number>` | Local rule-based property analysis |
| `/api/demo/tamper/<property-number>` | GET status, POST controlled tampering, DELETE restore for dedicated demo-prefixed properties |
| `/api/properties/<property-number>/qr.png` | Property verification QR image |

Authenticated API writes require the session's CSRF token. Transfer requests require a reason, supporting document reference, and acknowledgement. Approval requires a separate Approver/Admin account, a review note, and a second acknowledgement; only approval through the web application updates the owner and creates the transaction-history event. A user with direct MySQL access can bypass application workflow controls. Supporting document references are recorded, but files are not uploaded or independently validated.

## Data and integrity notes

The chain uses a canonical JSON representation and SHA-256, linking each transaction to the previous hash. A database trigger also hashes history entries created by the starter stored procedures. Verification detects changed or missing linked data; this is tamper-evident auditing, not distributed consensus. The private Ed25519 key is generated locally and stored under `.keys/`; keep it private. The signature feature demonstrates cryptographic signing and does not represent a legally recognized electronic signature.

### Controlled integrity demonstration

The dashboard walkthrough can demonstrate a passing transaction chain, intentionally alter the registration-history text for one property whose number begins `DEMO-` or `MH-2026-DEMO-`, and show the resulting hash mismatch in Verify and AI review. The original history text is saved in `DEMO_TAMPER_STATE` and the **Reset demo record** action restores it. Transfers and signature creation remain blocked while the registry-wide chain is invalid. Apply `python migrate.py` after updating to add the demo-state table. Never use this action on real records; only dedicated demo-prefixed IDs are accepted.

Seeded coordinates and 7/12 records are synthetic. Registration and the GIS editor can save user-drawn GeoJSON parcel outlines; these are user-entered shapes, not verified survey boundaries. The drawn outline does not recalculate the recorded property area. Possible-overlap checks compare only outlines saved in this database, are approximate for local plots, and are investigation prompts rather than evidence of fraud. There is no connected cadastral or official map service. The AI endpoint is a deterministic local rules-based demonstration, not a trained model. Map tiles need an internet connection. Authentication, role checks, and two-person transfer approval are implemented for this academic prototype. They do not provide production identity proofing or legal authorization. The prototype still lacks government integration, a production identity lifecycle, a hardened deployment, and operational signing-key management. Supporting document references are recorded, but files are not uploaded or independently validated.

## Troubleshooting

- **Database connection fails:** confirm MySQL is running and the `.env` database name, user, and password are correct. The app loads `.env` relative to `db.py`, so it can be launched from another working directory.
- **Missing table/procedure errors:** the starter core schema must exist before `python migrate.py`; migrations only add newer features.
- **PowerShell blocks activation:** use `Set-ExecutionPolicy -Scope Process Bypass` in that terminal, then activate the environment.
- **Map tiles are blank:** check network access; the registry's coordinates and API still work without map tiles.
- **Hash verification reports an issue:** do not rewrite the chain as a quick fix. Preserve the database and investigate the transaction/history row that fails verification.

## Project references

See [ER diagram and design notes](docs/ER_DIAGRAM.md), [DBMS demo queries](docs/DEMO_QUERIES.sql), and [presentation and viva notes](docs/PRESENTATION_AND_VIVA.md).

## Parcel exploration and exports

Open a parcel's Details and expand an ownership event for the owners, date and transaction. Download the parcel summary PDF there. Parcels with a saved boundary also offer GeoJSON. The search screen exports the currently displayed rows and sort order as CSV. On the dashboard, expand a monthly transfer bar to see its transactions.

## Synthetic extract model review

Install the Python dependencies with `python -m pip install -r requirements.txt`. For model review, install Ollama on the Flask host and run `ollama pull qwen2.5:3b`. Start Ollama if its local service is stopped. To use another installed model with structured output support, set `OLLAMA_MODEL` in the Flask environment.

Open **7/12 Extracts**, enter a parcel with a seeded synthetic extract, and run the model review. Compare the stored sample with a second run using **Change one survey number**. The second run substitutes the registry survey number plus `-DEMO` in memory. Each row shows the extract text, registry value and model assessment. A reviewer makes the decision. The model reads transcribed fields, including blanks or illegibility markers. Scanned-image OCR is outside this demo.

## Duplicate-parcel experiment

Run `python experiments/duplicate_parcels.py` for a reproducible comparison on labeled synthetic pairs. The rule checks exact normalized village and survey tokens. The nearest-neighbour classifier compares village spelling similarity and survey-token agreement against six training pairs. Six held-out pairs use different villages. The script reports false flags and missed duplicates for both methods. This small fixture demonstrates the method only.
