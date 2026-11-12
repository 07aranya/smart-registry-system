"""One-time initialization for legacy transactions with placeholder/empty hashes."""

from blockchain import rebuild_hashes
from db import get_connection


def initialize_hash_chain():
    connection = get_connection()
    cursor = connection.cursor(dictionary=True)
    try:
        cursor.execute("SELECT COUNT(*) AS n FROM TRANSACTIONS")
        count = cursor.fetchone()["n"]
        if not count:
            print("No transaction rows to initialize.")
            return
        # This one-time setup intentionally recalculates only integrity metadata.
        # The pre-migration SQL backup must exist before running it.
        initialized = rebuild_hashes(cursor)
        connection.commit()
        print(f"Initialized SHA-256 links for {initialized} existing transactions.")
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()


if __name__ == "__main__":
    initialize_hash_chain()
