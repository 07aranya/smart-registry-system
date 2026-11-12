CREATE TABLE IF NOT EXISTS USER_AUTH (
    user_id INT NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('Registrar', 'Approver', 'Admin', 'Auditor') NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_user_auth_user FOREIGN KEY (user_id)
        REFERENCES USERS(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS TRANSFER_REQUEST (
    transfer_request_id BIGINT NOT NULL AUTO_INCREMENT,
    property_id INT NOT NULL,
    previous_owner_id INT NOT NULL,
    proposed_owner_id INT NOT NULL,
    requested_by INT NOT NULL,
    request_reason VARCHAR(255) NOT NULL,
    supporting_document_reference VARCHAR(120) NOT NULL,
    request_status ENUM('Pending', 'Approved', 'Rejected', 'Stale') NOT NULL DEFAULT 'Pending',
    reviewed_by INT NULL,
    review_note VARCHAR(500) NULL,
    requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMP NULL DEFAULT NULL,
    resulting_transaction_id INT NULL,
    PRIMARY KEY (transfer_request_id),
    KEY idx_transfer_request_status_date (request_status, requested_at),
    KEY idx_transfer_request_property (property_id, requested_at),
    CONSTRAINT fk_transfer_request_property FOREIGN KEY (property_id)
        REFERENCES PROPERTY(property_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_transfer_request_previous_owner FOREIGN KEY (previous_owner_id)
        REFERENCES USERS(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_transfer_request_proposed_owner FOREIGN KEY (proposed_owner_id)
        REFERENCES USERS(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_transfer_request_requester FOREIGN KEY (requested_by)
        REFERENCES USERS(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_transfer_request_reviewer FOREIGN KEY (reviewed_by)
        REFERENCES USERS(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_transfer_request_transaction FOREIGN KEY (resulting_transaction_id)
        REFERENCES TRANSACTIONS(transaction_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;
