
USE land_registry;

DROP PROCEDURE IF EXISTS transfer_property;

DELIMITER $$

CREATE PROCEDURE transfer_property(
    IN p_property_id INT,
    IN p_new_owner_id INT,
    IN p_performed_by INT
)
BEGIN
    DECLARE v_old_owner_id INT;
    DECLARE v_property_count INT DEFAULT 0;
    DECLARE v_owner_count INT DEFAULT 0;
    DECLARE v_performer_count INT DEFAULT 0;

    -- Roll back if any SQL error occurs
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;

        SET @performed_by = NULL;
        SET @transfer_reason = NULL;

        RESIGNAL;
    END;

    START TRANSACTION;

    -- 1. Check whether property exists
    SELECT COUNT(*)
    INTO v_property_count
    FROM PROPERTY
    WHERE property_id = p_property_id;

    IF v_property_count = 0 THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Property does not exist';
    END IF;

    -- 2. Lock the property row and get current owner
    SELECT current_owner_id
    INTO v_old_owner_id
    FROM PROPERTY
    WHERE property_id = p_property_id
    FOR UPDATE;

    -- 3. Check whether new owner exists
    SELECT COUNT(*)
    INTO v_owner_count
    FROM USERS
    WHERE user_id = p_new_owner_id;

    IF v_owner_count = 0 THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'New owner does not exist';
    END IF;

    -- 4. Check whether performing user exists
    SELECT COUNT(*)
    INTO v_performer_count
    FROM USERS
    WHERE user_id = p_performed_by;

    IF v_performer_count = 0 THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Performing user does not exist';
    END IF;

    -- 5. Prevent transfer to the same owner
    IF v_old_owner_id = p_new_owner_id THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT =
        'New owner is already the current owner';
    END IF;

    -- 6. Set session variables for the triggers
    SET @performed_by = p_performed_by;
    SET @transfer_reason = 'Ownership transferred';

    -- 7. Update current owner
    -- BEFORE and AFTER triggers will execute automatically.
    UPDATE PROPERTY
    SET current_owner_id = p_new_owner_id
    WHERE property_id = p_property_id;

    -- 8. Commit all changes
    COMMIT;

    -- 9. Reset session variables
    SET @performed_by = NULL;
    SET @transfer_reason = NULL;

    -- 10. Display success
    SELECT
        'Ownership transferred successfully' AS message,
        p_property_id AS property_id,
        v_old_owner_id AS previous_owner_id,
        p_new_owner_id AS new_owner_id;

END$$

DELIMITER ;
SHOW TRIGGERS FROM land_registry;