"""Apply the project's additive SQL migrations."""

from pathlib import Path

from db import get_connection


def apply_migration():
    sql_path = Path(__file__).resolve().parent / "migrations" / "001_add_geography_712_signatures.sql"
    source = sql_path.read_text(encoding="utf-8")
    before_routine, routine_part = source.split("DROP PROCEDURE IF EXISTS search_property;", 1)
    create_routine = routine_part.split("CREATE PROCEDURE search_property", 1)[1]
    create_routine = "CREATE PROCEDURE search_property" + create_routine.split("END$$", 1)[0] + "END"

    statements = [item.strip() for item in before_routine.split(";") if item.strip() and not item.strip().upper().startswith("USE ")]
    connection = get_connection()
    cursor = connection.cursor()
    try:
        for statement in statements:
            cursor.execute(statement)
        cursor.execute("DROP PROCEDURE IF EXISTS search_property")
        cursor.execute(create_routine)
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()
    print("Applied additive migration:", sql_path.name)

    # The trigger migration is separated so Workbench users can run it as a
    # familiar DELIMITER-based script, while this launcher installs it safely.
    trigger_path = Path(__file__).resolve().parent / "migrations" / "002_hash_history_transactions.sql"
    trigger_source = trigger_path.read_text(encoding="utf-8")
    before_trigger, trigger_part = trigger_source.split("DROP TRIGGER IF EXISTS history_hash_transaction;", 1)
    create_trigger = trigger_part.split("CREATE TRIGGER history_hash_transaction", 1)[1]
    create_trigger = "CREATE TRIGGER history_hash_transaction" + create_trigger.split("END$$", 1)[0] + "END"
    connection = get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute("DROP TRIGGER IF EXISTS history_hash_transaction")
        cursor.execute(create_trigger)
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()
    print("Applied additive migration:", trigger_path.name)

    boundary_path = Path(__file__).resolve().parent / "migrations" / "003_property_boundaries.sql"
    connection = get_connection()
    cursor = connection.cursor()
    try:
        for statement in boundary_path.read_text(encoding="utf-8").split(";"):
            statement = statement.strip()
            if statement and not statement.startswith("--"):
                cursor.execute(statement)
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()
    print("Applied additive migration:", boundary_path.name)

    demo_tamper_path = Path(__file__).resolve().parent / "migrations" / "004_demo_tamper.sql"
    connection = get_connection()
    cursor = connection.cursor()
    try:
        for statement in demo_tamper_path.read_text(encoding="utf-8").split(";"):
            statement = statement.strip()
            if statement and not statement.startswith("--"):
                cursor.execute(statement)
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()
    print("Applied additive migration:", demo_tamper_path.name)

    auth_transfer_path = Path(__file__).resolve().parent / "migrations" / "005_auth_transfer_approval.sql"
    connection = get_connection()
    cursor = connection.cursor()
    try:
        for statement in auth_transfer_path.read_text(encoding="utf-8").split(";"):
            statement = statement.strip()
            if statement and not statement.startswith("--"):
                cursor.execute(statement)
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()
    print("Applied additive migration:", auth_transfer_path.name)

    account_requests_path = Path(__file__).resolve().parent / "migrations" / "006_web_account_requests.sql"
    connection = get_connection()
    cursor = connection.cursor()
    try:
        for statement in account_requests_path.read_text(encoding="utf-8").split(";"):
            statement = statement.strip()
            if statement and not statement.startswith("--"):
                cursor.execute(statement)
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()
    print("Applied additive migration:", account_requests_path.name)

if __name__ == "__main__":
    apply_migration()
