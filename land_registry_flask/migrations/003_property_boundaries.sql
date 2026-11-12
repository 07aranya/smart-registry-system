CREATE TABLE IF NOT EXISTS PROPERTY_BOUNDARY (
    property_id INT NOT NULL,
    boundary_geojson JSON NOT NULL,
    boundary_source ENUM('User drawn', 'Verified survey') NOT NULL DEFAULT 'User drawn',
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (property_id),
    CONSTRAINT fk_boundary_property FOREIGN KEY (property_id)
        REFERENCES PROPERTY(property_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

ALTER TABLE PROPERTY_LOCATION
    MODIFY coordinate_source ENUM('Synthetic demo', 'User entered', 'Verified survey', 'Not provided')
    NOT NULL DEFAULT 'Not provided';

UPDATE PROPERTY_LOCATION
SET coordinate_source='Not provided'
WHERE latitude IS NULL OR longitude IS NULL;
