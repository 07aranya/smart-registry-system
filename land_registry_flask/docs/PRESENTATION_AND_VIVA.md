# Presentation notes and viva preparation

## Slide-by-slide presentation (10 slides)

### Slide 1 — LandChain Registry
**On slide:** Blockchain-Inspired Land Registry System with AI Analysis; DBMS course project; team/student details.

**Speaker notes:** Introduce the project as a database-backed prototype for storing property records, ownership changes, and verification evidence. Clarify that “blockchain-inspired” refers to linked hashes and audit checks, not a public or decentralized blockchain.

**Visual:** Dashboard screenshot with a simple property record icon.

### Slide 2 — Problem and motivation
**On slide:** Fragmented records; difficult ownership-history checks; risk of unnoticed record alteration; slow manual lookup.

**Speaker notes:** Explain the problem as a motivation for structured, traceable data. Avoid claiming that a database alone prevents fraud. The project demonstrates how relational constraints and audit history can support review.

**Visual:** Current manual lookup flow next to a searchable digital record.

### Slide 3 — Goals and scope
**On slide:** Centralized property records; record ownership history; verify document metadata and transaction hashes; provide QR lookup, map view, and rule-based analysis.

**Speaker notes:** Walk through the scope: registration, search, transfer, history, hash verification, local signatures, synthetic 7/12 comparison, and GIS display. State the boundary: no government integration, real electronic signature authority, or production identity system.

**Visual:** Feature map or icons for registry, verification, map, and analysis.

### Slide 4 — System architecture
**On slide:** Browser UI → Flask API → MySQL; hash/signature helpers; map tile service for basemap.

**Speaker notes:** Describe requests from the JavaScript UI to Flask JSON routes, then parameterized SQL or stored procedures in MySQL. Database triggers maintain expected effects for owner changes. External map tiles are only a visual background; the property coordinates come from the database.

**Visual:** Three-layer architecture diagram.

### Slide 5 — ER model and normalization
**On slide:** USERS, PROPERTY, TRANSACTIONS, OWNERSHIP_HISTORY, DOCUMENTS, PROPERTY_QR, PROPERTY_LOCATION, 7/12 extract, DIGITAL_SIGNATURES.

**Speaker notes:** Explain the central relationships: users own properties and perform actions; properties have many transactions, documents, and history entries. Ownership history references both old and new users. See `docs/ER_DIAGRAM.md` for the full ER diagram and normalization rationale.

**Visual:** ER diagram cropped to core entities, with extension entities called out.

### Slide 6 — Database operations
**On slide:** PK/FK constraints; unique property number; stored procedures; triggers; views; transaction rollback.

**Speaker notes:** Show that integrity is enforced at several levels: input validation in Flask, referential integrity in MySQL, and trigger/procedure logic for ownership. Demonstrate joins and aggregation from `docs/DEMO_QUERIES.sql`. Mention that registration and transfer use transaction boundaries.

**Visual:** Short SQL join or procedure call with result columns.

### Slide 7 — Hash-chain verification
**On slide:** Canonical transaction/history payload → SHA-256 digest; each row stores prior digest; verification recomputes and compares.

**Speaker notes:** Explain that changing a linked field causes the recomputed digest to differ, revealing inconsistency. The chain resides in one MySQL database, so it is tamper-evident under normal application use, not immutable against a privileged full database rewrite.

**Visual:** `H0 → TX1/H1 → TX2/H2 → TX3/H3` with a changed TX2 breaking the later link.

### Slide 8 — Application demonstration
**On slide:** Search → details/history → QR/verification → transfer → signature → map/analysis.

**Speaker notes:** Use an existing demo property first. Open details, verify the chain, show the QR route and extract comparison, then make a controlled transfer only if the demo database is ready. Show the signature as an Ed25519 technical demonstration. Say explicitly that sample map points and 7/12 extracts are synthetic.

**Visual:** Screenshots from the running UI.

### Slide 9 — Results, limitations, and future work
**On slide:** Working relational prototype; live API; integrity checks; limitations: synthetic data, no production auth, no distributed consensus; future: role-based access, audited key custody, official integration, deployment hardening.

**Speaker notes:** Report only what was verified. The current “AI” endpoint is deterministic rules, not a trained model. Production deployment would require security review, authentication/authorization, audit governance, backups, and official data-source agreements.

**Visual:** Two columns: demonstrated now / future work.

### Slide 10 — Conclusion and questions
**On slide:** Relational design + operational workflows + verifiable audit trail; Questions?

**Speaker notes:** Summarize how DBMS concepts—normalization, keys, joins, procedures, triggers, and transactions—combine with hash verification to make the prototype auditable. Invite questions and offer the SQL examples for a database walkthrough.

**Visual:** Simple end slide with project name and repository/module names.

## Viva questions and answers (30)

1. **What is the main purpose of this project?**  
   To demonstrate a searchable property registry with ownership history and integrity checks using Flask and MySQL.

2. **Why did you use a relational database?**  
   Property, owner, transaction, and document data have clear relationships. Tables, keys, constraints, and transactions help keep those relationships consistent.

3. **What is a primary key?**  
   A column or column set that uniquely identifies each row in a table, such as `property_id`.

4. **What is a foreign key?**  
   A constraint that requires a value to refer to an existing key in another table, such as `PROPERTY.current_owner_id` referring to `USERS.user_id`.

5. **Why is `property_number` unique?**  
   It is the human-facing registry identifier used for lookup and should not identify two different parcels.

6. **What is normalization?**  
   Organizing data to reduce duplicate facts and update anomalies while preserving useful relationships.

7. **How does the project approach 3NF?**  
   Owner details are stored in `USERS`; properties keep an owner ID. Transactions and documents are separate entities instead of repeated columns on `PROPERTY`.

8. **What is a JOIN?**  
   An operation that combines related rows from tables, for example joining a property to its current owner.

9. **When would you use LEFT JOIN instead of INNER JOIN?**  
   When all rows from the left table should appear even if there is no matching row on the right, such as properties that have no document entry.

10. **What does GROUP BY do?**  
    It groups rows with matching values so aggregate functions such as `COUNT` or `AVG` can be calculated per group.

11. **How does HAVING differ from WHERE?**  
    `WHERE` filters rows before grouping; `HAVING` filters groups after aggregate calculations.

12. **What is a database view?**  
    A stored query presented like a virtual table. Views can simplify common reporting joins without copying the underlying data.

13. **What is a stored procedure?**  
    A named program stored in the database that can accept parameters and execute SQL logic, such as the transfer routine.

14. **What is a trigger?**  
    Database logic that runs automatically in response to an event such as inserting ownership history or updating an owner.

15. **What is a transaction?**  
    A group of database operations treated as one unit, typically committed together or rolled back together.

16. **Explain ACID briefly.**  
    Atomicity means all-or-nothing; consistency preserves rules; isolation controls concurrent effects; durability keeps committed changes.

17. **How is a property transfer recorded?**  
    The application calls the database transfer procedure. The database changes the current owner and appends transaction and history records under its integrity logic.

18. **Why keep ownership history if the property row has a current owner?**  
    The property row gives the current state; history preserves the sequence of prior ownership events and supports auditing.

19. **What does SHA-256 do here?**  
    It maps transaction data to a fixed-length digest. Recomputing and comparing digests can reveal changes to linked data.

20. **How does the hash chain work?**  
    Each transaction's digest includes its canonical payload and the prior transaction's digest, so a change in an earlier entry disrupts subsequent verification.

21. **Is this a real blockchain?**  
    No. It is a single-database hash chain inspired by blockchain integrity ideas; it has no distributed peers or consensus protocol.

22. **What does the QR code contain?**  
    A URL to the property's verification route, allowing the user to look up current registry information in the application.

23. **What does the Ed25519 signature demonstrate?**  
    Signing a transaction payload hash with a local private key and checking it with the corresponding public key. It is not a government-recognized signature.

24. **Why should the private key not be committed to source control?**  
    Anyone with it could create signatures that appear to come from the key holder. It is excluded from version control and kept locally.

25. **What is the purpose of the document hash?**  
    It can be used to compare a document's content digest with its stored expected digest. The prototype stores metadata/hash rather than the file itself.

26. **What is the 7/12 feature, and what is its limitation?**  
    It compares registry fields with a generated sample extract. The project's extracts are synthetic and are not official land records.

27. **What does the map feature use?**  
    Latitude and longitude stored for properties, rendered on a map. Demo coordinates are illustrative; map tiles need network access.

28. **Is the AI feature a trained AI model?**  
    No. It is a deterministic, rule-based analysis endpoint included as a local demonstration without external AI services.

29. **How do you protect against SQL injection?**  
    The application uses parameterized queries for user-provided values rather than concatenating them into SQL statements.

30. **What would you improve before real deployment?**  
    Add strong authentication and role-based authorization, production key management, security testing, robust backups and monitoring, and formal integrations with authorized land-record systems.
