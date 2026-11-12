"""Create or update an application login for an existing registry user."""

from getpass import getpass

from werkzeug.security import generate_password_hash

from db import get_connection


ROLES = ("Registrar", "Approver", "Admin", "Auditor")


def provision_login():
    email = input("Existing registry user's email: ").strip().casefold()
    role = input("Role (Registrar / Approver / Admin / Auditor): ").strip().title()
    if role not in ROLES:
        raise ValueError("Choose Registrar, Approver, Admin, or Auditor.")
    password = getpass("Set password (at least 12 characters): ")
    confirmation = getpass("Confirm password: ")
    if len(password) < 12:
        raise ValueError("Password must contain at least 12 characters.")
    if password != confirmation:
        raise ValueError("Passwords do not match.")

    connection = get_connection()
    cursor = connection.cursor(dictionary=True)
    try:
        cursor.execute("SELECT user_id,full_name FROM USERS WHERE LOWER(email)=LOWER(%s)", (email,))
        user = cursor.fetchone()
        if not user:
            raise ValueError("No registry user has that email. Add the registry user before provisioning a login.")
        cursor.execute("""
            INSERT INTO USER_AUTH (user_id,password_hash,role,is_active)
            VALUES (%s,%s,%s,TRUE)
            ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash),role=VALUES(role),is_active=TRUE
        """, (user["user_id"], generate_password_hash(password, method="scrypt"), role))
        connection.commit()
        print(f"Login provisioned for {user['full_name']} as {role}.")
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()


if __name__ == "__main__":
    provision_login()
