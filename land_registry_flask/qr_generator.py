"""Generate property QR images that link to the local verification page."""

from pathlib import Path

import qrcode

from db import get_connection


def generate_qr_code(property_number):
    connection = get_connection()
    cursor = connection.cursor()
    cursor.execute("""
        SELECT q.qr_data FROM PROPERTY_QR q JOIN PROPERTY p ON p.property_id=q.property_id
        WHERE p.property_number=%s
    """, (property_number,))
    row = cursor.fetchone()
    cursor.close()
    connection.close()
    if not row:
        raise ValueError("No QR record found for that property number.")
    target_dir = Path(__file__).resolve().parent / "static" / "qr"
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / f"{property_number}.png"
    qrcode.make(row[0]).save(target)
    return target


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Generate a property verification QR image")
    parser.add_argument("property_number", help="Survey/property number, for example P001")
    args = parser.parse_args()
    print("Saved:", generate_qr_code(args.property_number))
