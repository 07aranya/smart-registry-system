
USE land_registry;

CREATE OR REPLACE VIEW current_property_ownership AS
SELECT
    p.property_id,
    p.property_number,
    p.property_type,
    p.area,
    p.location,
    p.city,
    p.state,
    p.pincode,
    u.user_id AS owner_id,
    u.full_name AS current_owner,
    u.phone AS owner_phone,
    p.registration_date,
    p.property_status
FROM PROPERTY p
JOIN USERS u
ON p.current_owner_id = u.user_id;


CREATE OR REPLACE VIEW complete_ownership_history AS
SELECT
    h.history_id,
    p.property_number,
    old_owner.full_name AS previous_owner,
    new_owner.full_name AS new_owner,
    h.transfer_date,
    h.transfer_reason,
    h.transaction_id
FROM OWNERSHIP_HISTORY h
JOIN PROPERTY p
ON h.property_id = p.property_id
LEFT JOIN USERS old_owner
ON h.previous_owner_id = old_owner.user_id
JOIN USERS new_owner
ON h.new_owner_id = new_owner.user_id;


CREATE OR REPLACE VIEW property_verification AS
SELECT
    p.property_id,
    p.property_number,
    p.property_status,
    u.full_name AS current_owner,
    d.document_number,
    d.document_type,
    d.verification_status AS document_status,
    t.transaction_status,
    t.current_data_hash
FROM PROPERTY p
JOIN USERS u
ON p.current_owner_id = u.user_id
LEFT JOIN DOCUMENTS d
ON p.property_id = d.property_id
LEFT JOIN TRANSACTIONS t
ON p.property_id = t.property_id;


SHOW FULL TABLES
WHERE TABLE_TYPE = 'VIEW';