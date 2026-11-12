"""Back up SQL views, stored routines, and triggers before logic migrations."""

from datetime import datetime
from pathlib import Path

from db import get_connection


def backup_logic():
    connection = get_connection()
    cursor = connection.cursor()
    cursor.execute("SELECT DATABASE()")
    database = cursor.fetchone()[0]
    statements = ["-- Logic backup for " + database, "-- Generated before trigger updates."]
    for kind in ("VIEWS", "ROUTINES", "TRIGGERS"):
        cursor.execute(
            "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=%s AND TABLE_TYPE='VIEW' ORDER BY TABLE_NAME"
            if kind == "VIEWS" else
            "SELECT ROUTINE_NAME FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=%s ORDER BY ROUTINE_NAME"
            if kind == "ROUTINES" else
            "SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=%s ORDER BY TRIGGER_NAME",
            (database,),
        )
        names = [row[0] for row in cursor.fetchall()]
        for name in names:
            quoted = "`" + name.replace("`", "``") + "`"
            if kind == "VIEWS":
                cursor.execute("SHOW CREATE VIEW " + quoted)
                definition = cursor.fetchone()[1]
            elif kind == "ROUTINES":
                cursor.execute("SHOW CREATE PROCEDURE " + quoted)
                definition = cursor.fetchone()[2]
            else:
                cursor.execute("SHOW CREATE TRIGGER " + quoted)
                definition = cursor.fetchone()[2]
            statements.extend(["", "-- " + kind + " " + name, definition + ";"])
    cursor.close()
    connection.close()
    folder = Path(__file__).resolve().parent / ".local_backups"
    folder.mkdir(exist_ok=True)
    target = folder / (datetime.now().strftime("logic_%Y%m%d_%H%M%S") + ".sql")
    target.write_text("\n".join(statements) + "\n", encoding="utf-8")
    return target


if __name__ == "__main__":
    print("Logic backup created:", backup_logic())
