"""Public role accounts for the dedicated, synthetic Railway registry."""

import secrets

from werkzeug.security import generate_password_hash

from db import get_connection


DEMO_ACCOUNTS = {
    "Registrar": ("Public Demo Registrar", "demo.registrar@example.invalid", "0000000091"),
    "Approver": ("Public Demo Approver", "demo.approver@example.invalid", "0000000092"),
}


def get_demo_account(role):
    """Create each shared demo identity once, without changing other accounts."""
    name, email, phone = DEMO_ACCOUNTS[role]
    with get_connection() as connection, connection.cursor(dictionary=True) as cursor:
        cursor.execute("SELECT id FROM RAILWAY_DEMO_SETUP WHERE id=1")
        if not cursor.fetchone():
            return None

        cursor.execute("""
            INSERT INTO USERS (full_name,email,phone,address,user_type)
            VALUES (%s,%s,%s,'Fictional public demo',%s)
            ON DUPLICATE KEY UPDATE user_id=user_id
        """, (name, email, phone, role))
        cursor.execute("""
            SELECT user_id, full_name, email FROM USERS
            WHERE email=%s AND phone=%s AND full_name=%s
              AND address='Fictional public demo' AND user_type=%s
            FOR UPDATE
        """, (email, phone, name, role))
        account = cursor.fetchone()
        if not account:
            connection.rollback()
            return None

        cursor.execute("SELECT role,is_active FROM USER_AUTH WHERE user_id=%s FOR UPDATE",
                       (account["user_id"],))
        auth = cursor.fetchone()
        if auth is None:
            password_hash = generate_password_hash(secrets.token_urlsafe(32), method="scrypt")
            cursor.execute("""
                INSERT INTO USER_AUTH (user_id,password_hash,role,is_active)
                VALUES (%s,%s,%s,TRUE)
            """, (account["user_id"], password_hash, role))
        elif auth["role"] != role or not auth["is_active"]:
            connection.rollback()
            return None

        connection.commit()
        return {**account, "role": role}
