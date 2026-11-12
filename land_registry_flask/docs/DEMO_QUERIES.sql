-- LandChain Registry: 15 DBMS demonstrations
-- Run against the land_registry database in MySQL Workbench.
-- SELECT examples are read-only. The final DML example uses a transaction and
-- ROLLBACK so it does not leave a change behind.

USE land_registry;

-- 1. Basic SELECT: show registered properties.
SELECT property_id, property_number, property_type, area, city, property_status
FROM PROPERTY
ORDER BY property_number;

-- 2. WHERE + comparison operators: registered properties larger than 100 units.
SELECT property_number, property_type, area, city
FROM PROPERTY
WHERE property_status = 'Registered' AND area > 100
ORDER BY area DESC;

-- 3. LIKE: partial search by property number or location.
SELECT property_number, location, city
FROM PROPERTY
WHERE property_number LIKE '%01%' OR location LIKE '%Pune%';

-- 4. JOIN: property with its current owner.
SELECT p.property_number, p.property_type, u.full_name AS owner, u.email
FROM PROPERTY AS p
JOIN USERS AS u ON u.user_id = p.current_owner_id
ORDER BY p.property_number;

-- 5. LEFT JOIN: include properties even if there is no document row.
SELECT p.property_number, d.document_id, d.document_type, d.verification_status
FROM PROPERTY AS p
LEFT JOIN DOCUMENTS AS d ON d.property_id = p.property_id
ORDER BY p.property_number;

-- 6. Aggregate functions: counts and average area by property type.
SELECT property_type, COUNT(*) AS property_count,
       ROUND(AVG(area), 2) AS average_area, SUM(area) AS total_area
FROM PROPERTY
GROUP BY property_type
ORDER BY property_count DESC;

-- 7. GROUP BY + HAVING: owners with more than one registered property.
SELECT u.user_id, u.full_name, COUNT(p.property_id) AS property_count
FROM USERS AS u
JOIN PROPERTY AS p ON p.current_owner_id = u.user_id
GROUP BY u.user_id, u.full_name
HAVING COUNT(p.property_id) > 1
ORDER BY property_count DESC;

-- 8. Subquery: properties whose area is above the registry-wide average.
SELECT property_number, area, city
FROM PROPERTY
WHERE area > (SELECT AVG(area) FROM PROPERTY)
ORDER BY area DESC;

-- 9. EXISTS: owners who have at least one completed transfer transaction.
SELECT u.user_id, u.full_name
FROM USERS AS u
WHERE EXISTS (
    SELECT 1 FROM TRANSACTIONS AS t
    WHERE t.performed_by = u.user_id
      AND t.transaction_type = 'Transfer'
      AND t.transaction_status = 'Success'
);

-- 10. View: current ownership (view definition is part of the starter schema).
SELECT * FROM current_property_ownership ORDER BY property_number;

-- 11. View: complete ownership chain for an example property.
SELECT * FROM complete_ownership_history
WHERE property_number = 'P001'
ORDER BY transfer_date, transaction_id;

-- 12. Stored procedure: parameterized database-side search.
CALL search_property('Pune');

-- 13. Referential join: transaction, property, performer, and hashes.
SELECT t.transaction_id, t.transaction_type, t.transaction_date,
       p.property_number, u.full_name AS performed_by,
       t.previous_data_hash, t.current_data_hash
FROM TRANSACTIONS AS t
JOIN PROPERTY AS p ON p.property_id = t.property_id
JOIN USERS AS u ON u.user_id = t.performed_by
ORDER BY t.transaction_id DESC;

-- 14. Synthetic extract consistency: compare registry and 7/12 sample fields.
SELECT p.property_number, p.area AS registry_area,
       x.area AS extract_area, x.recorded_owner_name,
       x.is_synthetic, (p.area = x.area) AS area_matches
FROM PROPERTY AS p
JOIN MAHARASHTRA_712_EXTRACT AS x ON x.property_id = p.property_id
ORDER BY p.property_number;

-- 15. Transaction control and DML demonstration: safe temporary row + rollback.
-- Uses a temporary table, so no permanent project data is changed.
CREATE TEMPORARY TABLE demo_dml (id INT PRIMARY KEY, note VARCHAR(40));
START TRANSACTION;
INSERT INTO demo_dml VALUES (1, 'temporary insert');
UPDATE demo_dml SET note = 'temporary update' WHERE id = 1;
SELECT * FROM demo_dml;
ROLLBACK;
SELECT COUNT(*) AS rows_after_rollback FROM demo_dml;
DROP TEMPORARY TABLE demo_dml;
