-- MySQL-side hash trigger so transfers made by the stored procedure are hashed too.
USE land_registry;
DROP TRIGGER IF EXISTS history_hash_transaction;
DELIMITER $$
CREATE TRIGGER history_hash_transaction
AFTER INSERT ON OWNERSHIP_HISTORY
FOR EACH ROW
BEGIN
    DECLARE v_previous_hash CHAR(64);
    DECLARE v_payload LONGTEXT;

    SELECT current_data_hash INTO v_previous_hash
    FROM TRANSACTIONS
    WHERE transaction_id < NEW.transaction_id
    ORDER BY transaction_id DESC
    LIMIT 1;

    IF v_previous_hash IS NULL THEN
        SET v_previous_hash = REPEAT('0', 64);
    END IF;

    SELECT CONCAT(
        '{"new_owner_id":', CAST(h.new_owner_id AS CHAR),
        ',"performed_by":', CAST(t.performed_by AS CHAR),
        ',"previous_owner_id":', IF(h.previous_owner_id IS NULL, 'null', CAST(h.previous_owner_id AS CHAR)),
        ',"property_id":', CAST(t.property_id AS CHAR),
        ',"transaction_date":', JSON_QUOTE(DATE_FORMAT(t.transaction_date, '%Y-%m-%d %H:%i:%s')),
        ',"transaction_id":', CAST(t.transaction_id AS CHAR),
        ',"transaction_status":', JSON_QUOTE(t.transaction_status),
        ',"transaction_type":', JSON_QUOTE(t.transaction_type),
        ',"transfer_reason":', IF(h.transfer_reason IS NULL, 'null', JSON_QUOTE(h.transfer_reason)),
        '}'
    ) INTO v_payload
    FROM TRANSACTIONS t
    JOIN OWNERSHIP_HISTORY h ON h.transaction_id = t.transaction_id
    WHERE t.transaction_id = NEW.transaction_id;

    UPDATE TRANSACTIONS
    SET previous_data_hash = v_previous_hash,
        current_data_hash = SHA2(CONCAT(v_previous_hash, v_payload), 256)
    WHERE transaction_id = NEW.transaction_id;
END$$
DELIMITER ;
