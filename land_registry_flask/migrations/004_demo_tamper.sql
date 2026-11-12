CREATE TABLE IF NOT EXISTS DEMO_TAMPER_STATE (
    property_id INT NOT NULL,
    history_id INT NOT NULL,
    original_transfer_reason VARCHAR(255) NULL,
    tampered_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (property_id),
    UNIQUE KEY uq_demo_tamper_history (history_id),
    CONSTRAINT fk_demo_tamper_property FOREIGN KEY (property_id)
        REFERENCES PROPERTY(property_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_demo_tamper_history FOREIGN KEY (history_id)
        REFERENCES OWNERSHIP_HISTORY(history_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;
