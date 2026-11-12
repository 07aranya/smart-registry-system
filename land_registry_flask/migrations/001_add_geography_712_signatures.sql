-- Additive migration for the existing Land Registry schema (MySQL 8.0+).
-- Safe to re-run: it creates only new tables and does not drop or rewrite old data.
USE land_registry;

CREATE TABLE IF NOT EXISTS PROPERTY_LOCATION (
    property_id INT NOT NULL,
    village VARCHAR(100) NOT NULL,
    taluka VARCHAR(100) NOT NULL,
    district VARCHAR(100) NOT NULL,
    latitude DECIMAL(10,7) NULL,
    longitude DECIMAL(10,7) NULL,
    coordinate_source ENUM('Synthetic demo', 'User entered', 'Verified survey') NOT NULL DEFAULT 'Synthetic demo',
    PRIMARY KEY (property_id),
    CONSTRAINT fk_location_property FOREIGN KEY (property_id)
        REFERENCES PROPERTY(property_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_location_latitude CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
    CONSTRAINT chk_location_longitude CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS MAHARASHTRA_712_EXTRACT (
    extract_id BIGINT NOT NULL AUTO_INCREMENT,
    property_id INT NOT NULL,
    extract_number VARCHAR(40) NOT NULL,
    survey_number VARCHAR(30) NOT NULL,
    recorded_owner_name VARCHAR(100) NOT NULL,
    area DECIMAL(10,2) NOT NULL,
    village VARCHAR(100) NOT NULL,
    taluka VARCHAR(100) NOT NULL,
    district VARCHAR(100) NOT NULL,
    record_hash CHAR(64) NOT NULL,
    is_synthetic BOOLEAN NOT NULL DEFAULT TRUE,
    generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (extract_id),
    UNIQUE KEY uq_712_extract_number (extract_number),
    KEY idx_712_property (property_id),
    CONSTRAINT fk_712_property FOREIGN KEY (property_id)
        REFERENCES PROPERTY(property_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_712_area CHECK (area > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS DIGITAL_SIGNATURES (
    signature_id BIGINT NOT NULL AUTO_INCREMENT,
    transaction_id INT NOT NULL,
    algorithm VARCHAR(40) NOT NULL DEFAULT 'Ed25519',
    payload_hash CHAR(64) NOT NULL,
    public_key_pem TEXT NOT NULL,
    signature_base64 TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (signature_id),
    UNIQUE KEY uq_signature_transaction (transaction_id),
    CONSTRAINT fk_signature_transaction FOREIGN KEY (transaction_id)
        REFERENCES TRANSACTIONS(transaction_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- Database-side search demonstrates a parameterized stored procedure.
DROP PROCEDURE IF EXISTS search_property;
DELIMITER $$
CREATE PROCEDURE search_property(IN p_search VARCHAR(100))
BEGIN
    SELECT p.property_id, p.property_number, p.property_type, p.area,
           p.location, p.city, p.state, p.pincode, p.property_status,
           u.full_name AS current_owner
    FROM PROPERTY p
    JOIN USERS u ON u.user_id = p.current_owner_id
    WHERE p.property_number LIKE CONCAT('%', p_search, '%')
       OR p.property_type LIKE CONCAT('%', p_search, '%')
       OR p.location LIKE CONCAT('%', p_search, '%')
       OR p.city LIKE CONCAT('%', p_search, '%')
       OR u.full_name LIKE CONCAT('%', p_search, '%')
    ORDER BY p.property_number;
END$$
DELIMITER ;
