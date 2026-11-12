
-- ============================================================
-- BLOCKCHAIN LAND REGISTRY SYSTEM
-- COMPLETE DBMS MYSQL IMPLEMENTATION
-- Database: land_registry
-- MySQL 8.0.16+
-- ============================================================

-- CAUTION:
-- This resets the land_registry database.
-- Existing data in this database will be deleted.

DROP DATABASE IF EXISTS land_registry;
CREATE DATABASE land_registry;
USE land_registry;

-- ============================================================
-- PART 1: TABLE CREATION
-- ============================================================

-- 1. USERS TABLE
CREATE TABLE USERS (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    phone VARCHAR(15) NOT NULL UNIQUE,
    address VARCHAR(255),
    user_type ENUM('Owner', 'Admin', 'Registrar')
        NOT NULL DEFAULT 'Owner',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. PROPERTY TABLE
CREATE TABLE PROPERTY (
    property_id INT AUTO_INCREMENT PRIMARY KEY,
    property_number VARCHAR(30) NOT NULL UNIQUE,
    property_type VARCHAR(50) NOT NULL,
    area DECIMAL(10,2) NOT NULL,
    location VARCHAR(255) NOT NULL,
    city VARCHAR(50) NOT NULL,
    state VARCHAR(50) NOT NULL,
    pincode CHAR(6) NOT NULL,
    registration_date DATE NOT NULL,
    current_owner_id INT NOT NULL,
    property_status ENUM('Registered', 'Pending', 'Disputed')
        NOT NULL DEFAULT 'Registered',

    CONSTRAINT chk_property_area CHECK (area > 0),
    CONSTRAINT chk_property_pincode
        CHECK (pincode REGEXP '^[0-9]{6}$'),

    CONSTRAINT fk_property_owner
        FOREIGN KEY (current_owner_id)
        REFERENCES USERS(user_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
);

-- 3. TRANSACTIONS TABLE
CREATE TABLE TRANSACTIONS (
    transaction_id INT AUTO_INCREMENT PRIMARY KEY,
    property_id INT NOT NULL,
    transaction_type ENUM('Registration', 'Transfer', 'Update')
        NOT NULL,
    transaction_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    performed_by INT NOT NULL,
    previous_data_hash CHAR(64),
    current_data_hash CHAR(64),
    transaction_status ENUM('Success', 'Pending', 'Failed')
        NOT NULL DEFAULT 'Success',

    CONSTRAINT fk_transaction_property
        FOREIGN KEY (property_id)
        REFERENCES PROPERTY(property_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,

    CONSTRAINT fk_transaction_user
        FOREIGN KEY (performed_by)
        REFERENCES USERS(user_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
);

-- 4. OWNERSHIP_HISTORY TABLE
CREATE TABLE OWNERSHIP_HISTORY (
    history_id INT AUTO_INCREMENT PRIMARY KEY,
    property_id INT NOT NULL,
    previous_owner_id INT NULL,
    new_owner_id INT NOT NULL,
    transfer_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    transfer_reason VARCHAR(255),
    transaction_id INT NOT NULL UNIQUE,

    CONSTRAINT fk_history_property
        FOREIGN KEY (property_id)
        REFERENCES PROPERTY(property_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,

    CONSTRAINT fk_history_previous_owner
        FOREIGN KEY (previous_owner_id)
        REFERENCES USERS(user_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,

    CONSTRAINT fk_history_new_owner
        FOREIGN KEY (new_owner_id)
        REFERENCES USERS(user_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,

    CONSTRAINT fk_history_transaction
        FOREIGN KEY (transaction_id)
        REFERENCES TRANSACTIONS(transaction_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
);

-- 5. DOCUMENTS TABLE
CREATE TABLE DOCUMENTS (
    document_id INT AUTO_INCREMENT PRIMARY KEY,
    property_id INT NOT NULL,
    document_type VARCHAR(50) NOT NULL,
    document_number VARCHAR(50) NOT NULL UNIQUE,
    document_hash CHAR(64),
    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    verification_status ENUM('Verified', 'Pending', 'Rejected')
        NOT NULL DEFAULT 'Pending',

    CONSTRAINT fk_document_property
        FOREIGN KEY (property_id)
        REFERENCES PROPERTY(property_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
);

-- 6. PROPERTY_QR TABLE
CREATE TABLE PROPERTY_QR (
    qr_id INT AUTO_INCREMENT PRIMARY KEY,
    property_id INT NOT NULL UNIQUE,
    qr_data VARCHAR(500) NOT NULL,
    generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_qr_property
        FOREIGN KEY (property_id)
        REFERENCES PROPERTY(property_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
);

-- ============================================================
-- PART 2: INDEXES
-- ============================================================

CREATE INDEX idx_property_city
ON PROPERTY(city);

CREATE INDEX idx_property_owner
ON PROPERTY(current_owner_id);

CREATE INDEX idx_history_property
ON OWNERSHIP_HISTORY(property_id);

CREATE INDEX idx_transaction_date
ON TRANSACTIONS(transaction_date);

CREATE INDEX idx_document_property
ON DOCUMENTS(property_id);

-- ============================================================
-- PART 3: SAMPLE USERS
-- ============================================================

INSERT INTO USERS
(full_name, email, phone, address, user_type)
VALUES
('Rahul Sharma', 'rahul@gmail.com', '9876543210',
 'Kothrud, Pune, Maharashtra', 'Owner'),

('Priya Patil', 'priya@gmail.com', '9876543211',
 'Baner, Pune, Maharashtra', 'Owner'),

('Amit Deshmukh', 'amit@gmail.com', '9876543212',
 'Nashik Road, Nashik, Maharashtra', 'Owner'),

('Sneha Kulkarni', 'sneha@gmail.com', '9876543213',
 'Shivajinagar, Pune, Maharashtra', 'Owner'),

('Rajesh Verma', 'rajesh@gmail.com', '9876543214',
 'Andheri, Mumbai, Maharashtra', 'Registrar'),

('Ananya Joshi', 'ananya@gmail.com', '9876543215',
 'Wakad, Pune, Maharashtra', 'Owner');

-- ============================================================
-- PART 4: SAMPLE PROPERTIES
-- ============================================================

INSERT INTO PROPERTY
(property_number, property_type, area, location, city,
 state, pincode, registration_date, current_owner_id,
 property_status)
VALUES
('P001', 'Residential Flat', 1200.00,
 'Kothrud', 'Pune', 'Maharashtra', '411038',
 '2023-01-15', 1, 'Registered'),

('P002', 'Residential Plot', 2400.00,
 'Baner', 'Pune', 'Maharashtra', '411045',
 '2023-06-20', 2, 'Registered'),

('P003', 'Agricultural Land', 5000.00,
 'Nashik Road', 'Nashik', 'Maharashtra', '422101',
 '2022-11-10', 3, 'Registered'),

('P004', 'Commercial Shop', 850.00,
 'Shivajinagar', 'Pune', 'Maharashtra', '411005',
 '2024-02-05', 4, 'Registered'),

('P005', 'Residential Flat', 1100.00,
 'Andheri', 'Mumbai', 'Maharashtra', '400053',
 '2024-05-12', 1, 'Registered');

-- ============================================================
-- PART 5: SAMPLE TRANSACTIONS
-- ============================================================

-- Each property has an initial registration transaction.
-- Hash values here are placeholders for the Python phase.

INSERT INTO TRANSACTIONS
(property_id, transaction_type, performed_by,
 previous_data_hash, current_data_hash, transaction_status)
VALUES
(1, 'Registration', 5, NULL, REPEAT('a', 64), 'Success'),
(2, 'Registration', 5, NULL, REPEAT('b', 64), 'Success'),
(3, 'Registration', 5, NULL, REPEAT('c', 64), 'Success'),
(4, 'Registration', 5, NULL, REPEAT('d', 64), 'Success'),
(5, 'Registration', 5, NULL, REPEAT('e', 64), 'Success');

-- ============================================================
-- PART 6: INITIAL OWNERSHIP HISTORY
-- ============================================================

INSERT INTO OWNERSHIP_HISTORY
(property_id, previous_owner_id, new_owner_id,
 transfer_reason, transaction_id)
VALUES
(1, NULL, 1, 'Initial property registration', 1),
(2, NULL, 2, 'Initial property registration', 2),
(3, NULL, 3, 'Initial property registration', 3),
(4, NULL, 4, 'Initial property registration', 4),
(5, NULL, 1, 'Initial property registration', 5);

-- Add previous transfer examples for P001.
-- The following records demonstrate earlier ownership.
-- The current owner remains Rahul Sharma for this sample history.

INSERT INTO TRANSACTIONS
(property_id, transaction_type, performed_by,
 previous_data_hash, current_data_hash, transaction_status)
VALUES
(1, 'Transfer', 5, REPEAT('a', 64), REPEAT('f', 64), 'Success'),
(1, 'Transfer', 5, REPEAT('f', 64), REPEAT('g', 64), 'Success');


INSERT INTO OWNERSHIP_HISTORY
(property_id, previous_owner_id, new_owner_id,
 transfer_date, transfer_reason, transaction_id)
VALUES
(1, 2, 3, '2024-01-15 10:00:00',
 'Historical ownership transfer', 6),

(1, 3, 1, '2024-06-20 10:00:00',
 'Historical ownership transfer', 7);

-- ============================================================
-- PART 7: SAMPLE DOCUMENTS
-- ============================================================

INSERT INTO DOCUMENTS
(property_id, document_type, document_number,
 document_hash, verification_status)
VALUES
(1, 'Sale Deed', 'SD-P001-2023', SHA2('SD-P001-2023', 256),
 'Verified'),

(2, 'Property Card', 'PC-P002-2023', SHA2('PC-P002-2023', 256),
 'Verified'),

(3, 'Land Record', 'LR-P003-2022', SHA2('LR-P003-2022', 256),
 'Verified'),

(4, 'Sale Deed', 'SD-P004-2024', SHA2('SD-P004-2024', 256),
 'Pending'),

(5, 'Sale Deed', 'SD-P005-2024', SHA2('SD-P005-2024', 256),
 'Verified');

-- ============================================================
-- PART 8: SAMPLE QR RECORDS
-- ============================================================

INSERT INTO PROPERTY_QR (property_id, qr_data)
VALUES
(1, 'http://127.0.0.1:5000/property/1'),
(2, 'http://127.0.0.1:5000/property/2'),
(3, 'http://127.0.0.1:5000/property/3'),
(4, 'http://127.0.0.1:5000/property/4'),
(5, 'http://127.0.0.1:5000/property/5');

-- ============================================================
-- PART 9: VIEWS
-- ============================================================

-- VIEW 1: CURRENT PROPERTY OWNERSHIP

CREATE VIEW current_property_ownership AS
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

-- VIEW 2: COMPLETE OWNERSHIP HISTORY

CREATE VIEW complete_ownership_history AS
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

-- VIEW 3: PROPERTY VERIFICATION

CREATE VIEW property_verification AS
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

-- ============================================================
-- PART 10: STORED PROCEDURES
-- ============================================================

DELIMITER $$

-- PROCEDURE 1: REGISTER A NEW PROPERTY

CREATE PROCEDURE register_property(
    IN p_number VARCHAR(30),
    IN p_type VARCHAR(50),
    IN p_area DECIMAL(10,2),
    IN p_location VARCHAR(255),
    IN p_city VARCHAR(50),
    IN p_state VARCHAR(50),
    IN p_pincode CHAR(6),
    IN p_owner_id INT,
    IN p_registrar_id INT
)
BEGIN
    DECLARE new_property_id INT;
    DECLARE new_transaction_id INT;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    IF NOT EXISTS (
        SELECT 1 FROM USERS
        WHERE user_id = p_owner_id
    ) THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Owner does not exist';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM USERS
        WHERE user_id = p_registrar_id
    ) THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Registrar does not exist';
    END IF;

    INSERT INTO PROPERTY
    (property_number, property_type, area, location,
     city, state, pincode, registration_date,
     current_owner_id, property_status)
    VALUES
    (p_number, p_type, p_area, p_location,
     p_city, p_state, p_pincode, CURDATE(),
     p_owner_id, 'Registered');

    SET new_property_id = LAST_INSERT_ID();

    INSERT INTO TRANSACTIONS
    (property_id, transaction_type, performed_by,
     previous_data_hash, current_data_hash, transaction_status)
    VALUES
    (new_property_id, 'Registration', p_registrar_id,
     NULL, NULL, 'Success');

    SET new_transaction_id = LAST_INSERT_ID();

    INSERT INTO OWNERSHIP_HISTORY
    (property_id, previous_owner_id, new_owner_id,
     transfer_reason, transaction_id)
    VALUES
    (new_property_id, NULL, p_owner_id,
     'Initial property registration', new_transaction_id);

    INSERT INTO PROPERTY_QR
    (property_id, qr_data)
    VALUES
    (new_property_id,
     CONCAT('http://127.0.0.1:5000/property/',
            new_property_id));

    COMMIT;

    SELECT 'Property registered successfully' AS message,
           new_property_id AS property_id,
           new_transaction_id AS transaction_id;
END$$

-- PROCEDURE 2: TRANSFER PROPERTY OWNERSHIP
-- The trigger on PROPERTY creates the audit transaction
-- and ownership history automatically.

CREATE PROCEDURE transfer_property(
    IN p_property_id INT,
    IN p_new_owner_id INT,
    IN p_performed_by INT
)
BEGIN
    DECLARE old_owner_id INT;
    DECLARE property_exists INT DEFAULT 0;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        SET @performed_by = NULL;
        SET @transfer_reason = NULL;
        RESIGNAL;
    END;

    START TRANSACTION;

    SELECT COUNT(*)
    INTO property_exists
    FROM PROPERTY
    WHERE property_id = p_property_id;

    IF property_exists = 0 THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Property does not exist';
    END IF;

    SELECT current_owner_id
    INTO old_owner_id
    FROM PROPERTY
    WHERE property_id = p_property_id
    FOR UPDATE;

    IF NOT EXISTS (
        SELECT 1 FROM USERS
        WHERE user_id = p_new_owner_id
    ) THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'New owner does not exist';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM USERS
        WHERE user_id = p_performed_by
    ) THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Performing user does not exist';
    END IF;

    IF old_owner_id = p_new_owner_id THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'New owner is already the current owner';
    END IF;

    SET @performed_by = p_performed_by;
    SET @transfer_reason = 'Ownership transferred';

    UPDATE PROPERTY
    SET current_owner_id = p_new_owner_id
    WHERE property_id = p_property_id;

    COMMIT;

    SET @performed_by = NULL;
    SET @transfer_reason = NULL;

    SELECT 'Ownership transferred successfully' AS message,
           p_property_id AS property_id,
           old_owner_id AS previous_owner_id,
           p_new_owner_id AS new_owner_id;
END$$

-- PROCEDURE 3: SEARCH PROPERTY

CREATE PROCEDURE search_property(
    IN p_search VARCHAR(100)
)
BEGIN
    SELECT
        property_id,
        property_number,
        property_type,
        area,
        location,
        city,
        state,
        pincode,
        current_owner,
        owner_phone,
        property_status
    FROM current_property_ownership
    WHERE property_number LIKE CONCAT('%', p_search, '%')
       OR current_owner LIKE CONCAT('%', p_search, '%')
       OR city LIKE CONCAT('%', p_search, '%')
    ORDER BY property_id;
END$$

DELIMITER ;

-- ============================================================
-- PART 11: TRIGGERS
-- ============================================================

DELIMITER $$

-- TRIGGER 1: AUTOMATIC OWNERSHIP HISTORY AND AUDIT
-- Fires when current_owner_id changes.

CREATE TRIGGER after_property_owner_update
AFTER UPDATE ON PROPERTY
FOR EACH ROW
BEGIN
    DECLARE new_transaction_id INT;

    IF OLD.current_owner_id <> NEW.current_owner_id THEN

        IF @performed_by IS NULL THEN
            SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT =
            'Ownership changes must use transfer_property procedure';
        END IF;

        INSERT INTO TRANSACTIONS
        (property_id, transaction_type, performed_by,
         previous_data_hash, current_data_hash,
         transaction_status)
        VALUES
        (NEW.property_id, 'Transfer', @performed_by,
         NULL, NULL, 'Success');

        SET new_transaction_id = LAST_INSERT_ID();

        INSERT INTO OWNERSHIP_HISTORY
        (property_id, previous_owner_id, new_owner_id,
         transfer_reason, transaction_id)
        VALUES
        (NEW.property_id, OLD.current_owner_id,
         NEW.current_owner_id,
         COALESCE(@transfer_reason, 'Ownership transferred'),
         new_transaction_id);

    END IF;
END$$

-- TRIGGER 2: PREVENT INVALID OWNERSHIP CHANGES
-- Prevent direct ownership change unless procedure sets
-- the session variable @performed_by.

CREATE TRIGGER before_property_owner_update
BEFORE UPDATE ON PROPERTY
FOR EACH ROW
BEGIN
    IF OLD.current_owner_id <> NEW.current_owner_id
       AND @performed_by IS NULL THEN

        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT =
        'Unauthorized ownership change blocked';
    END IF;
END$$

-- TRIGGER 3: PREVENT INVALID PROPERTY AREA

CREATE TRIGGER before_property_insert
BEFORE INSERT ON PROPERTY
FOR EACH ROW
BEGIN
    IF NEW.area <= 0 THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Property area must be positive';
    END IF;
END$$

DELIMITER ;

-- ============================================================
-- PART 12: DEMONSTRATION QUERIES
-- ============================================================

-- QUERY 1: DISPLAY ALL USERS
SELECT * FROM USERS;

-- QUERY 2: DISPLAY ALL PROPERTIES
SELECT * FROM PROPERTY;

-- QUERY 3: PROPERTY SEARCH USING WHERE
SELECT *
FROM PROPERTY
WHERE city = 'Pune';

-- QUERY 4: ORDER BY AREA
SELECT property_number, area
FROM PROPERTY
ORDER BY area DESC;

-- QUERY 5: GROUP BY CITY
SELECT city, COUNT(*) AS total_properties
FROM PROPERTY
GROUP BY city;

-- QUERY 6: HAVING
SELECT city, COUNT(*) AS total_properties
FROM PROPERTY
GROUP BY city
HAVING COUNT(*) >= 2;

-- QUERY 7: INNER JOIN
SELECT p.property_number, u.full_name
FROM PROPERTY p
JOIN USERS u
ON p.current_owner_id = u.user_id;

-- QUERY 8: LEFT JOIN
SELECT p.property_number, d.document_number
FROM PROPERTY p
LEFT JOIN DOCUMENTS d
ON p.property_id = d.property_id;

-- QUERY 9: AGGREGATE FUNCTIONS
SELECT
    COUNT(*) AS total_properties,
    SUM(area) AS total_area,
    AVG(area) AS average_area,
    MAX(area) AS largest_property,
    MIN(area) AS smallest_property
FROM PROPERTY;

-- QUERY 10: SUBQUERY
SELECT full_name
FROM USERS
WHERE user_id IN (
    SELECT current_owner_id
    FROM PROPERTY
);

-- QUERY 11: NESTED QUERY
SELECT property_number, area
FROM PROPERTY
WHERE area > (
    SELECT AVG(area)
    FROM PROPERTY
);

-- QUERY 12: DATE FILTERING
SELECT *
FROM PROPERTY
WHERE registration_date >= '2024-01-01';

-- QUERY 13: PROPERTY SEARCH BY OWNER
SELECT *
FROM current_property_ownership
WHERE current_owner LIKE '%Rahul%';

-- QUERY 14: OWNERSHIP HISTORY
SELECT *
FROM complete_ownership_history
ORDER BY transfer_date;

-- QUERY 15: PROPERTY VERIFICATION
SELECT *
FROM property_verification
WHERE property_number = 'P001';

-- QUERY 16: INSERT A NEW USER
INSERT INTO USERS
(full_name, email, phone, address, user_type)
VALUES
('Kiran Jadhav', 'kiran@gmail.com', '9876543216',
 'Hadapsar, Pune, Maharashtra', 'Owner');

-- QUERY 17: UPDATE USER ADDRESS
UPDATE USERS
SET address = 'Aundh, Pune, Maharashtra'
WHERE user_id = 6;

-- QUERY 18: DELETE A TEST USER
-- This user has no properties or transactions.
INSERT INTO USERS
(full_name, email, phone, address, user_type)
VALUES
('Test User', 'testuser@gmail.com', '9876543217',
 'Pune, Maharashtra', 'Owner');

DELETE FROM USERS
WHERE email = 'testuser@gmail.com';

-- ============================================================
-- PART 13: PROCEDURE DEMONSTRATIONS
-- ============================================================

-- Search property
CALL search_property('P001');

-- Register a new property for owner 6
-- Registrar ID is 5
CALL register_property(
    'P006',
    'Residential Plot',
    1800.00,
    'Wakad',
    'Pune',
    'Maharashtra',
    '411057',
    6,
    5
);

-- Transfer property P001 to Priya Patil (user_id 2)
-- Performed by registrar ID 5
-- Uncomment to perform the transfer:
-- CALL transfer_property(1, 2, 5);

-- ============================================================
-- PART 14: FINAL VERIFICATION
-- ============================================================

SELECT * FROM current_property_ownership;

SELECT * FROM complete_ownership_history;

SELECT * FROM property_verification;

SELECT * FROM TRANSACTIONS
ORDER BY transaction_id;

SELECT * FROM PROPERTY_QR;

SHOW TABLES;