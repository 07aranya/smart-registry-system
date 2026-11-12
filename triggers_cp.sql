
USE land_registry;

DELIMITER $$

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

CREATE TRIGGER after_property_owner_update
AFTER UPDATE ON PROPERTY
FOR EACH ROW
BEGIN
    DECLARE new_transaction_id INT;

    IF OLD.current_owner_id <> NEW.current_owner_id THEN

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
            NEW.property_id,
            'Transfer',
            @performed_by,
            NULL,
            NULL,
            'Success'
        );

        SET new_transaction_id = LAST_INSERT_ID();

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
            NEW.property_id,
            OLD.current_owner_id,
            NEW.current_owner_id,
            COALESCE(
                @transfer_reason,
                'Ownership transferred'
            ),
            new_transaction_id
        );

    END IF;
END$$

DELIMITER ;
CALL transfer_property(1, 2, 5);
SELECT property_number, current_owner
FROM current_property_ownership
WHERE property_id = 1;