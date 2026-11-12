ALTER TABLE USERS
    MODIFY user_type ENUM('Owner', 'Admin', 'Registrar', 'Approver', 'Auditor')
    NOT NULL DEFAULT 'Owner';

CREATE TABLE IF NOT EXISTS ACCOUNT_REGISTRATION_REQUEST (
    account_request_id BIGINT NOT NULL AUTO_INCREMENT,
    existing_user_id INT NULL,
    created_user_id INT NULL,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL,
    phone VARCHAR(15) NOT NULL,
    address VARCHAR(255) NULL,
    requested_role ENUM('Registrar', 'Approver', 'Admin', 'Auditor') NOT NULL,
    assigned_role ENUM('Registrar', 'Approver', 'Admin', 'Auditor') NULL,
    password_hash VARCHAR(255) NULL,
    request_status ENUM('Pending', 'Approved', 'Rejected') NOT NULL DEFAULT 'Pending',
    reviewed_by INT NULL,
    review_note VARCHAR(500) NULL,
    requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (account_request_id),
    KEY idx_account_request_status_date (request_status, requested_at),
    KEY idx_account_request_email (email),
    CONSTRAINT fk_account_request_existing_user FOREIGN KEY (existing_user_id)
        REFERENCES USERS(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_account_request_created_user FOREIGN KEY (created_user_id)
        REFERENCES USERS(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_account_request_reviewer FOREIGN KEY (reviewed_by)
        REFERENCES USERS(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;
