
USE land_registry;

-- =====================================================
-- PART 1: BASIC PROPERTY SEARCH QUERIES
-- =====================================================

-- Q1. Display all registered properties
SELECT *
FROM PROPERTY;


-- Q2. Search properties located in Pune
SELECT property_number, property_type, area, location, city
FROM PROPERTY
WHERE city = 'Pune';


-- Q3. Find properties with area greater than 150
SELECT property_number, property_type, area
FROM PROPERTY
WHERE area > 150;


-- Q4. Display properties owned by Rahul Sharma
SELECT *
FROM current_property_ownership
WHERE current_owner = 'Rahul Sharma';


-- Q5. Display complete ownership history
SELECT *
FROM complete_ownership_history
ORDER BY transfer_date DESC;


-- =====================================================
-- PART 2: AGGREGATE FUNCTIONS AND GROUP BY
-- =====================================================

-- Q6. Count properties in each city
SELECT city, COUNT(*) AS total_properties
FROM PROPERTY
GROUP BY city;


-- Q7. Calculate total registered area
SELECT SUM(area) AS total_registered_area
FROM PROPERTY;


-- Q8. Find the largest property
SELECT property_number, area, city
FROM PROPERTY
ORDER BY area DESC
LIMIT 1;


-- Q9. Calculate average property area
SELECT AVG(area) AS average_property_area
FROM PROPERTY;


-- Q10. Find the number of properties owned by each user
SELECT
    u.user_id,
    u.full_name,
    COUNT(p.property_id) AS total_properties
FROM USERS u
LEFT JOIN PROPERTY p
ON u.user_id = p.current_owner_id
GROUP BY u.user_id, u.full_name;


-- =====================================================
-- PART 3: JOINS AND SUBQUERIES
-- =====================================================

-- Q11. Display property details with owner information
SELECT
    p.property_number,
    p.property_type,
    p.area,
    p.city,
    u.full_name AS owner_name,
    u.phone
FROM PROPERTY p
JOIN USERS u
ON p.current_owner_id = u.user_id;


-- Q12. Display transaction details with property number
SELECT
    t.transaction_id,
    p.property_number,
    t.transaction_type,
    t.transaction_status,
    t.transaction_date
FROM TRANSACTIONS t
JOIN PROPERTY p
ON t.property_id = p.property_id
ORDER BY t.transaction_date DESC;


-- Q13. Find properties having more than one
-- ownership history record
SELECT
    property_id,
    COUNT(*) AS ownership_changes
FROM OWNERSHIP_HISTORY
GROUP BY property_id
HAVING COUNT(*) > 1;


-- Q14. Find properties whose area is greater
-- than the average area
SELECT property_number, area, city
FROM PROPERTY
WHERE area > (
    SELECT AVG(area)
    FROM PROPERTY
);


-- =====================================================
-- PART 4: DOCUMENTS AND VERIFICATION
-- =====================================================

-- Q15. Display property verification details
SELECT *
FROM property_verification;


-- Q16. Display documents for each property
SELECT
    p.property_number,
    d.document_id,
    d.document_type,
    d.document_number,
    d.verification_status
FROM PROPERTY p
LEFT JOIN DOCUMENTS d
ON p.property_id = d.property_id;


-- Q17. Find properties with unverified documents
SELECT
    p.property_number,
    d.document_type,
    d.verification_status
FROM PROPERTY p
JOIN DOCUMENTS d
ON p.property_id = d.property_id
WHERE d.verification_status <> 'Verified'
   OR d.verification_status IS NULL;


-- Q18. Display QR records for all properties
SELECT *
FROM PROPERTY_QR;


-- =====================================================
-- PART 5: TRANSACTION AND OWNERSHIP HISTORY
-- =====================================================

-- Q19. Display all transactions
SELECT *
FROM TRANSACTIONS
ORDER BY transaction_id;


-- Q20. Display all ownership history records
SELECT *
FROM OWNERSHIP_HISTORY
ORDER BY history_id;


-- Q21. Find all transfers performed by a particular user
SELECT *
FROM TRANSACTIONS
WHERE performed_by = 5
AND transaction_type = 'Transfer';


-- =====================================================
-- PART 6: STORED PROCEDURE TESTS
-- =====================================================

-- Q22. Register a new property
-- Run only once for this property number

-- CALL register_property(
--     'P007',
--     'Residential Plot',
--     200.00,
--     'Hinjawadi',
--     'Pune',
--     'Maharashtra',
--     '411057',
--     6,
--     5
-- );


-- Q23. Transfer ownership of property 1
-- This changes the database permanently if successful

CALL transfer_property(1, 2, 5);


-- =====================================================
-- PART 7: TRANSACTION AND ROLLBACK DEMONSTRATION
-- =====================================================

-- Q24. Check current owner before rollback test
SELECT property_id, property_number, current_owner_id
FROM PROPERTY
WHERE property_id = 1;


-- Start transaction
START TRANSACTION;

-- Temporarily update property owner
UPDATE PROPERTY
SET current_owner_id = 3
WHERE property_id = 1;

-- View temporary change
SELECT property_id, property_number, current_owner_id
FROM PROPERTY
WHERE property_id = 1;

-- Undo the change
ROLLBACK;


-- Verify owner after rollback
SELECT property_id, property_number, current_owner_id
FROM PROPERTY
WHERE property_id = 1;


-- =====================================================
-- PART 8: DATABASE STRUCTURE
-- =====================================================

-- Q25. Display all tables and views
SHOW FULL TABLES
FROM land_registry;


-- Q26. Display all triggers
SHOW TRIGGERS
FROM land_registry;


-- Q27. Display all stored procedures
SHOW PROCEDURE STATUS
WHERE Db = 'land_registry';


-- Q28. Display structure of PROPERTY table
DESCRIBE PROPERTY;


-- Q29. Display structure of TRANSACTIONS table
DESCRIBE TRANSACTIONS;


-- Q30. Display structure of OWNERSHIP_HISTORY table
DESCRIBE OWNERSHIP_HISTORY;