"""SHA-256 tamper-evident logging helpers (not a decentralized blockchain)."""

import hashlib
import json


GENESIS_HASH = "0" * 64


def canonical_json(payload):
    return json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def hash_transaction(previous_hash, payload):
    """Hash the exact canonical transaction payload and preceding hash."""
    return hashlib.sha256((previous_hash + canonical_json(payload)).encode("utf-8")).hexdigest()


def _date_string(value):
    if value is None:
        return None
    return value.isoformat(sep=" ") if hasattr(value, "hour") else value.isoformat()


def build_payload(row):
    """Use persisted transaction and linked history fields so edits are detectable."""
    return {
        "transaction_id": int(row["transaction_id"]),
        "property_id": int(row["property_id"]),
        "transaction_type": row["transaction_type"],
        "transaction_date": _date_string(row["transaction_date"]),
        "performed_by": int(row["performed_by"]),
        "transaction_status": row["transaction_status"],
        "previous_owner_id": int(row["previous_owner_id"]) if row["previous_owner_id"] is not None else None,
        "new_owner_id": int(row["new_owner_id"]) if row["new_owner_id"] is not None else None,
        "transfer_reason": row["transfer_reason"],
    }


def fetch_transaction_payloads(cursor):
    cursor.execute("""
        SELECT t.transaction_id, t.property_id, t.transaction_type,
               t.transaction_date, t.performed_by, t.transaction_status,
               h.previous_owner_id, h.new_owner_id, h.transfer_reason,
               t.previous_data_hash, t.current_data_hash
        FROM TRANSACTIONS t
        LEFT JOIN OWNERSHIP_HISTORY h ON h.transaction_id = t.transaction_id
        ORDER BY t.transaction_id
    """)
    return cursor.fetchall()


def rebuild_hashes(cursor):
    """Initialize/rebuild hash fields after backing up; used by the one-time seeder."""
    previous_hash = GENESIS_HASH
    rows = fetch_transaction_payloads(cursor)
    for row in rows:
        payload = build_payload(row)
        current_hash = hash_transaction(previous_hash, payload)
        cursor.execute(
            "UPDATE TRANSACTIONS SET previous_data_hash=%s, current_data_hash=%s WHERE transaction_id=%s",
            (previous_hash, current_hash, row["transaction_id"]),
        )
        previous_hash = current_hash
    return len(rows)


def initialize_missing_hashes(cursor):
    """Initialize legacy rows once; never replace an already-stored hash."""
    previous_hash = GENESIS_HASH
    initialized = 0
    for row in fetch_transaction_payloads(cursor):
        if row["current_data_hash"]:
            previous_hash = row["current_data_hash"]
            continue
        current_hash = hash_transaction(previous_hash, build_payload(row))
        cursor.execute(
            "UPDATE TRANSACTIONS SET previous_data_hash=%s, current_data_hash=%s WHERE transaction_id=%s",
            (previous_hash, current_hash, row["transaction_id"]),
        )
        previous_hash = current_hash
        initialized += 1
    return initialized


def verify_chain(cursor):
    """Verify links and recomputed hashes without modifying stored data."""
    rows = fetch_transaction_payloads(cursor)
    expected_previous = GENESIS_HASH
    failures = []
    for row in rows:
        transaction_id = int(row["transaction_id"])
        payload = build_payload(row)
        actual_previous = row["previous_data_hash"] or ""
        actual_hash = row["current_data_hash"] or ""
        expected_hash = hash_transaction(expected_previous, payload)
        if actual_previous != expected_previous:
            failures.append({"transaction_id": transaction_id, "problem": "previous hash link mismatch"})
        if actual_hash != expected_hash:
            failures.append({"transaction_id": transaction_id, "problem": "transaction data hash mismatch"})
        expected_previous = actual_hash
    return {"valid": not failures, "checked": len(rows), "failures": failures}
