"""Add 100 clearly synthetic Maharashtra demo properties without deleting data."""

import hashlib
import os
from decimal import Decimal

from blockchain import canonical_json
from db import get_connection


AREAS = [
    ("Pune", "Haveli", "Kothrud", 18.5074, 73.8077, "411038"),
    ("Pune", "Haveli", "Baner", 18.5590, 73.7868, "411045"),
    ("Nashik", "Nashik", "Gangapur Road", 20.0059, 73.7620, "422013"),
    ("Mumbai Suburban", "Andheri", "Andheri West", 19.1364, 72.8296, "400053"),
    ("Nagpur", "Nagpur", "Dharampeth", 21.1408, 79.0786, "440010"),
    ("Kolhapur", "Karveer", "Rajarampuri", 16.7050, 74.2433, "416008"),
    ("Satara", "Satara", "Powai Naka", 17.6805, 74.0183, "415001"),
    ("Aurangabad", "Chhatrapati Sambhajinagar", "CIDCO", 19.8762, 75.3433, "431003"),
]
TYPES = ["Residential Flat", "Residential Plot", "Agricultural Land", "Commercial Shop"]


def clean_results(cursor):
    for result_set in cursor.stored_results():
        result_set.fetchall()
        result_set.close()


def extract_hash(extract):
    fields = {
        "extract_number": extract["extract_number"],
        "survey_number": extract["survey_number"],
        "recorded_owner_name": extract["recorded_owner_name"],
        "area": format(extract["area"], ".2f"),
        "village": extract["village"],
        "taluka": extract["taluka"],
        "district": extract["district"],
    }
    return hashlib.sha256(canonical_json(fields).encode("utf-8")).hexdigest()


def upsert_related_records(cursor, property_row, owner_name, village, taluka, district, lat, lon, pincode, area):
    property_id = property_row["property_id"]
    prop_number = property_row["property_number"]
    cursor.execute("""
        INSERT INTO PROPERTY_LOCATION
            (property_id, village, taluka, district, latitude, longitude, coordinate_source)
        VALUES (%s,%s,%s,%s,%s,%s,'Synthetic demo')
        ON DUPLICATE KEY UPDATE village=VALUES(village), taluka=VALUES(taluka),
            district=VALUES(district), latitude=VALUES(latitude), longitude=VALUES(longitude),
            coordinate_source='Synthetic demo'
    """, (property_id, village, taluka, district, lat, lon))

    doc_number = "DOC-" + prop_number
    doc_digest = hashlib.sha256(f"{property_id}|Sale Deed|{doc_number}".encode("utf-8")).hexdigest()
    cursor.execute("""
        INSERT INTO DOCUMENTS
            (property_id, document_type, document_number, document_hash, verification_status)
        VALUES (%s,'Sale Deed',%s,%s,'Verified')
        ON DUPLICATE KEY UPDATE document_hash=VALUES(document_hash), verification_status='Verified'
    """, (property_id, doc_number, doc_digest))

    base_url = os.getenv("PUBLIC_BASE_URL", "http://127.0.0.1:5000").strip().rstrip("/")
    qr_url = f"{base_url}/property/{prop_number}"
    cursor.execute("""
        INSERT INTO PROPERTY_QR (property_id, qr_data)
        VALUES (%s,%s) ON DUPLICATE KEY UPDATE qr_data=VALUES(qr_data)
    """, (property_id, qr_url))

    extract_number = "712-" + prop_number
    extract = {
        "extract_number": extract_number,
        "survey_number": prop_number,
        "recorded_owner_name": owner_name,
        "area": Decimal(str(area)),
        "village": village,
        "taluka": taluka,
        "district": district,
    }
    cursor.execute("""
        INSERT INTO MAHARASHTRA_712_EXTRACT
            (property_id, extract_number, survey_number, recorded_owner_name, area,
             village, taluka, district, record_hash, is_synthetic)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,TRUE)
        ON DUPLICATE KEY UPDATE record_hash=VALUES(record_hash), recorded_owner_name=VALUES(recorded_owner_name)
    """, (property_id, extract_number, extract["survey_number"], owner_name, area,
          village, taluka, district, extract_hash(extract)))


def seed_demo_data():
    connection = get_connection()
    cursor = connection.cursor(dictionary=True)
    created = 0
    try:
        cursor.execute("SELECT user_id, full_name FROM USERS ORDER BY user_id")
        people = cursor.fetchall()
        if not people:
            raise RuntimeError("Create at least one user before seeding demo properties.")
        registrar_id = people[0]["user_id"]

        # Add location/document/QR/7/12 data for the five original properties too.
        cursor.execute("""
            SELECT p.property_id,p.property_number,p.property_type,p.area,p.city,p.state,
                   p.pincode,p.location,p.current_owner_id,u.full_name
            FROM PROPERTY p JOIN USERS u ON u.user_id=p.current_owner_id
            ORDER BY p.property_id
        """)
        for row in cursor.fetchall():
            area_row = next((item for item in AREAS if item[0].lower() in row["city"].lower()), AREAS[0])
            district, taluka, village, lat, lon, pincode = area_row
            upsert_related_records(cursor, row, row["full_name"], village, taluka, district,
                                   lat, lon, row["pincode"] or pincode, row["area"])

        for number in range(1, 101):
            property_number = f"MH-2026-DEMO-{number:04d}"
            cursor.execute("SELECT property_id FROM PROPERTY WHERE property_number=%s", (property_number,))
            found = cursor.fetchone()
            area_row = AREAS[(number - 1) % len(AREAS)]
            district, taluka, village, lat, lon, pincode = area_row
            owner = people[(number - 1) % len(people)]
            prop_type = TYPES[(number - 1) % len(TYPES)]
            area = Decimal(800 + (number % 12) * 125)

            if found is None:
                cursor.callproc("register_property", (
                    property_number, prop_type, area, village, district, "Maharashtra", pincode,
                    owner["user_id"], registrar_id,
                ))
                clean_results(cursor)
                created += 1
                cursor.execute("SELECT property_id FROM PROPERTY WHERE property_number=%s", (property_number,))
                found = cursor.fetchone()

            cursor.execute("SELECT property_id,property_number FROM PROPERTY WHERE property_id=%s", (found["property_id"],))
            property_row = cursor.fetchone()
            upsert_related_records(cursor, property_row, owner["full_name"], village, taluka,
                                   district, lat + (number % 20) * 0.0001,
                                   lon + (number % 25) * 0.0001, pincode, area)

        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()
    print(f"Added {created} synthetic properties. Existing registry rows were retained.")


if __name__ == "__main__":
    seed_demo_data()
