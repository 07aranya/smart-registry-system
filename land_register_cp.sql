USE land_registry;

DELIMITER $$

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

    -- Check whether owner exists
    IF NOT EXISTS (
        SELECT 1
        FROM USERS
        WHERE user_id = p_owner_id
    ) THEN

        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Owner does not exist';

    END IF;

    -- Check whether registrar exists
    IF NOT EXISTS (
        SELECT 1
        FROM USERS
        WHERE user_id = p_registrar_id
    ) THEN

        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Registrar does not exist';

    END IF;

    -- Insert property
    INSERT INTO PROPERTY
    (
        property_number,
        property_type,
        area,
        location,
        city,
        state,
        pincode,
        registration_date,
        current_owner_id,
        property_status
    )
    VALUES
    (
        p_number,
        p_type,
        p_area,
        p_location,
        p_city,
        p_state,
        p_pincode,
        CURDATE(),
        p_owner_id,
        'Registered'
    );

    -- Get newly generated property ID
    SET new_property_id = LAST_INSERT_ID();

    -- Create transaction record
    INSERT INTO TRANSACTIONS
    (
        property_id,
        transaction_type,
        performed_by,
        previous_data_hash,
        current_data_hash,
        transaction_status
    )
    VALUES
    (
        new_property_id,
        'Registration',
        p_registrar_id,
        NULL,
        NULL,
        'Success'
    );

    -- Get transaction ID
    SET new_transaction_id = LAST_INSERT_ID();

    -- Create ownership history
    INSERT INTO OWNERSHIP_HISTORY
    (
        property_id,
        previous_owner_id,
        new_owner_id,
        transfer_reason,
        transaction_id
    )
    VALUES
    (
        new_property_id,
        NULL,
        p_owner_id,
        'Initial property registration',
        new_transaction_id
    );

    -- Create QR record
    INSERT INTO PROPERTY_QR
    (
        property_id,
        qr_data
    )
    VALUES
    (
        new_property_id,
        CONCAT(
            'http://127.0.0.1:5000/property/',
            new_property_id
        )
    );

    COMMIT;

    SELECT
        'Property registered successfully' AS message,
        new_property_id AS property_id,
        new_transaction_id AS transaction_id;

END$$

DELIMITER ;