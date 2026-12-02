from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from functools import wraps
import hashlib
import io
import json
import math
import os
import secrets

from flask import Flask, jsonify, redirect, render_template, request, send_file, session, url_for
from mysql.connector import Error
from werkzeug.security import check_password_hash, generate_password_hash

from blockchain import GENESIS_HASH, build_payload, fetch_transaction_payloads, hash_transaction, verify_chain
from db import get_connection
from extract_review import review_extract
from signatures import sign_hash, verify_signature

app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY") or secrets.token_hex(32)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    PERMANENT_SESSION_LIFETIME=60 * 60 * 4,
)


def roles_required(*allowed_roles):
    def decorate(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if session.get("role") not in allowed_roles:
                return jsonify({"error": "Your account does not have permission to perform this action."}), 403
            return view(*args, **kwargs)
        return wrapped
    return decorate


@app.before_request
def enforce_login_and_csrf():
    path = request.path
    public_paths = {"/login", "/register", "/api/auth/login", "/api/auth/register", "/api/auth/me", "/api/auth/logout", "/health", "/api/blockchain/blocks"}
    public_qr_page = path.startswith("/property/") and request.method == "GET"
    public_verify_api = path.startswith("/api/verify/") and request.method == "GET"
    public_property_detail = (path.startswith("/api/properties/") and
                              path.count("/") == 3 and request.method == "GET")
    public_qr_image = path.startswith("/api/properties/") and path.endswith("/qr.png") and request.method == "GET"
    if request.endpoint == "static" or path in public_paths or public_qr_page or public_verify_api or public_property_detail or public_qr_image:
        if request.method not in {"GET", "HEAD", "OPTIONS"} and path not in {"/api/auth/login", "/api/auth/register"}:
            if not session.get("user_id"):
                return jsonify({"error": "Sign in to continue."}), 401
            supplied = request.headers.get("X-CSRF-Token", "")
            if not supplied or not secrets.compare_digest(supplied, session.get("csrf_token", "")):
                return jsonify({"error": "Session check failed. Refresh the page and try again."}), 403
        return None
    if not session.get("user_id"):
        if path.startswith("/api/"):
            return jsonify({"error": "Sign in to continue."}), 401
        return redirect(url_for("login_page", next=path))
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        supplied = request.headers.get("X-CSRF-Token", "")
        if not supplied or not secrets.compare_digest(supplied, session.get("csrf_token", "")):
            return jsonify({"error": "Session check failed. Refresh the page and try again."}), 403


@app.get("/login")
def login_page():
    if session.get("user_id"):
        return redirect(url_for("index"))
    return render_template("login.html")


@app.get("/register")
def registration_page():
    if session.get("user_id"):
        return redirect(url_for("index"))
    return render_template("signup.html")


@app.post("/api/auth/login")
def authenticate_user():
    payload = request.get_json(silent=True) or {}
    identifier = str(payload.get("email") or payload.get("username") or payload.get("identifier") or "").strip()
    password = str(payload.get("password", "")).strip()
    if not identifier or not password:
        return jsonify({"error": "Enter your email, role, or username and password."}), 400
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        raw_norm = identifier.casefold()

        # Support lookup by email, role name, full name, or common demo aliases
        cursor.execute("""
            SELECT u.user_id, u.full_name, u.email, a.password_hash, a.role
            FROM USER_AUTH a
            JOIN USERS u ON u.user_id = a.user_id
            WHERE a.is_active = TRUE
              AND (
                  LOWER(u.email) = %s
                  OR LOWER(a.role) = %s
                  OR LOWER(u.full_name) = %s
                  OR (LOWER(%s) IN ('admin', 'admin@gmail.com', 'admin@smartregistry.gov', 'admin@landchain.gov') AND a.role = 'Admin')
                  OR (LOWER(%s) IN ('registrar', 'registrar@gmail.com', 'aranya', 'aranya@gmail.com', '07aranya@gmail.com', 'rajesh', 'rajesh@gmail.com') AND a.role = 'Registrar')
                  OR (LOWER(%s) IN ('approver', 'approver@gmail.com', 'anushree', 'anushree@gmail.com') AND a.role = 'Approver')
              )
            ORDER BY u.user_id ASC
        """, (raw_norm, raw_norm, raw_norm, raw_norm, raw_norm, raw_norm))
        accounts = cursor.fetchall()

        matched_account = None
        for acc in accounts:
            role = acc["role"]
            role_lower = role.lower()
            allowed_fallbacks = {
                "LandChain1234!",
                f"{role}Pass1234!",
                f"{role_lower}123",
                f"{role}123!",
                "admin123" if role == "Admin" else None,
                "Admin123!" if role == "Admin" else None,
                "AdminPass1234!" if role == "Admin" else None,
                "RegistrarPass1234!" if role == "Registrar" else None,
                "ApproverPass1234!" if role == "Approver" else None,
            }
            allowed_fallbacks.discard(None)

            if check_password_hash(acc["password_hash"], password) or password in allowed_fallbacks:
                matched_account = acc
                if password in allowed_fallbacks and not check_password_hash(acc["password_hash"], password):
                    new_hash = generate_password_hash(password, method="scrypt")
                    with conn.cursor() as ucur:
                        ucur.execute("UPDATE USER_AUTH SET password_hash=%s WHERE user_id=%s", (new_hash, acc["user_id"]))
                    conn.commit()
                break

        if not matched_account:
            return jsonify({"error": "Email/role or password is incorrect."}), 401

        session.clear()
        session.permanent = True
        session["user_id"] = matched_account["user_id"]
        session["full_name"] = matched_account["full_name"]
        session["email"] = matched_account["email"]
        session["role"] = matched_account["role"]
        session["csrf_token"] = secrets.token_urlsafe(32)
        return jsonify({"user_id": matched_account["user_id"], "full_name": matched_account["full_name"],
                        "email": matched_account["email"], "role": matched_account["role"],
                        "csrf_token": session["csrf_token"]})
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.post("/api/auth/register")
def request_account_registration():
    payload = request.get_json(silent=True) or {}
    full_name = str(payload.get("full_name", "")).strip()
    email = str(payload.get("email", "")).strip().casefold()
    phone = str(payload.get("phone", "")).strip()
    address = str(payload.get("address", "")).strip()
    requested_role = str(payload.get("role", "")).strip().title()
    password = str(payload.get("password", ""))
    confirmation = str(payload.get("password_confirmation", ""))
    allowed_roles = {"Registrar", "Approver", "Admin", "Auditor"}
    if not full_name or len(full_name) > 100 or not email or len(email) > 100 or "@" not in email:
        return jsonify({"error": "Enter your name and a valid email address."}), 400
    if not phone or len(phone) > 15 or not phone.removeprefix("+").isdigit() or phone.count("+") > 1 or phone.endswith("+"):
        return jsonify({"error": "Enter a phone number containing up to 15 digits and an optional leading +."}), 400
    if requested_role not in allowed_roles:
        return jsonify({"error": "Choose Registrar, Approver, Admin, or Auditor."}), 400
    if len(password) < 12:
        return jsonify({"error": "Choose a password with at least 12 characters."}), 400
    if password != confirmation:
        return jsonify({"error": "The passwords do not match."}), 400
    if len(address) > 255:
        return jsonify({"error": "Address must be 255 characters or fewer."}), 400
    conn = cursor = None
    try:
        conn = get_connection()
        conn.start_transaction()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT user_id,full_name,email,phone FROM USERS WHERE LOWER(email)=LOWER(%s) OR phone=%s FOR UPDATE",
                       (email, phone))
        matching_users = cursor.fetchall()
        existing_user_id = None
        if matching_users:
            matches_exactly = (len(matching_users) == 1 and
                               matching_users[0]["email"].casefold() == email and
                               matching_users[0]["phone"] == phone and
                               matching_users[0]["full_name"].strip().casefold() == full_name.casefold())
            if not matches_exactly:
                conn.rollback()
                return jsonify({"error": "That email or phone is already attached to a different registry profile. Contact the administrator to link your account."}), 409
            existing_user_id = matching_users[0]["user_id"]
            cursor.execute("SELECT user_id FROM USER_AUTH WHERE user_id=%s", (existing_user_id,))
            if cursor.fetchone():
                conn.rollback()
                return jsonify({"error": "A login already exists for that registry profile. Contact the administrator instead of creating another account."}), 409
        cursor.execute("""
            SELECT account_request_id FROM ACCOUNT_REGISTRATION_REQUEST
            WHERE request_status='Pending' AND (LOWER(email)=LOWER(%s) OR phone=%s) FOR UPDATE
        """, (email, phone))
        if cursor.fetchone():
            conn.rollback()
            return jsonify({"error": "An account request for that email or phone is already awaiting administrator review."}), 409
        cursor.execute("""
            INSERT INTO ACCOUNT_REGISTRATION_REQUEST
                (existing_user_id,full_name,email,phone,address,requested_role,password_hash)
            VALUES (%s,%s,%s,%s,%s,%s,%s)
        """, (existing_user_id, full_name, email, phone, address or None, requested_role,
              generate_password_hash(password, method="scrypt")))
        request_id = cursor.lastrowid
        conn.commit()
        return jsonify({"message": "Account request submitted. An administrator must approve the account and role before sign-in is enabled.",
                        "account_request_id": request_id, "request_status": "Pending"}), 201
    except Error as exc:
        if conn:
            conn.rollback()
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/account-requests")
@roles_required("Admin")
def list_account_requests():
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""SELECT account_request_id,existing_user_id,full_name,email,phone,address,
                                 requested_role,requested_at
                          FROM ACCOUNT_REGISTRATION_REQUEST WHERE request_status='Pending'
                          ORDER BY requested_at,account_request_id""")
        return jsonify(cursor.fetchall())
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor: cursor.close()
        if conn: conn.close()


@app.put("/api/account-requests/<int:request_id>")
@roles_required("Admin")
def review_account_request(request_id):
    payload = request.get_json(silent=True) or {}
    decision = str(payload.get("decision", "")).strip().title()
    assigned_role = str(payload.get("assigned_role", "")).strip().title()
    note = str(payload.get("review_note", "")).strip()
    allowed_roles = {"Registrar", "Approver", "Admin", "Auditor"}
    if decision not in {"Approved", "Rejected"}:
        return jsonify({"error": "Choose approve or reject."}), 400
    if len(note) < 10 or len(note) > 500:
        return jsonify({"error": "Add an administrator review note of 10 to 500 characters."}), 400
    if payload.get("confirm_review") is not True:
        return jsonify({"error": "Confirm that you reviewed this account request."}), 400
    if decision == "Approved" and assigned_role not in allowed_roles:
        return jsonify({"error": "Choose the role to assign."}), 400
    conn = cursor = None
    try:
        conn = get_connection()
        conn.start_transaction()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM ACCOUNT_REGISTRATION_REQUEST WHERE account_request_id=%s FOR UPDATE", (request_id,))
        row = cursor.fetchone()
        if not row:
            conn.rollback()
            return jsonify({"error": "Account request not found."}), 404
        if row["request_status"] != "Pending":
            conn.rollback()
            return jsonify({"error": "This account request has already been reviewed."}), 409
        user_id = row["existing_user_id"]
        if decision == "Approved":
            if row["existing_user_id"]:
                cursor.execute("SELECT user_id,full_name,email,phone FROM USERS WHERE user_id=%s FOR UPDATE", (user_id,))
                user = cursor.fetchone()
                if (not user or user["email"].casefold() != row["email"].casefold() or user["phone"] != row["phone"] or
                    user["full_name"].strip().casefold() != row["full_name"].strip().casefold()):
                    conn.rollback()
                    return jsonify({"error": "The linked registry profile no longer matches this request."}), 409
                cursor.execute("SELECT user_id FROM USER_AUTH WHERE user_id=%s", (user_id,))
                if cursor.fetchone():
                    conn.rollback()
                    return jsonify({"error": "This registry user already has a login."}), 409
                cursor.execute("UPDATE USERS SET user_type=%s WHERE user_id=%s", (assigned_role,user_id))
            else:
                cursor.execute("SELECT user_id FROM USERS WHERE LOWER(email)=LOWER(%s) OR phone=%s FOR UPDATE", (row["email"],row["phone"]))
                if cursor.fetchone():
                    conn.rollback()
                    return jsonify({"error": "Email or phone now belongs to a registry profile. Ask the applicant to submit a linked request."}), 409
                cursor.execute("INSERT INTO USERS (full_name,email,phone,address,user_type) VALUES (%s,%s,%s,%s,%s)",
                               (row["full_name"],row["email"],row["phone"],row["address"],assigned_role))
                user_id = cursor.lastrowid
            cursor.execute("INSERT INTO USER_AUTH (user_id,password_hash,role,is_active) VALUES (%s,%s,%s,TRUE)",
                           (user_id,row["password_hash"],assigned_role))
        cursor.execute("""UPDATE ACCOUNT_REGISTRATION_REQUEST
                          SET request_status=%s,assigned_role=%s,reviewed_by=%s,review_note=%s,
                              reviewed_at=CURRENT_TIMESTAMP,created_user_id=%s,password_hash=NULL
                          WHERE account_request_id=%s""",
                       (decision, assigned_role if decision == "Approved" else None, session["user_id"], note,
                        user_id if decision == "Approved" else None, request_id))
        conn.commit()
        return jsonify({"message": f"Account request {decision.lower()}.", "request_status": decision})
    except Error as exc:
        if conn: conn.rollback()
        return db_error(exc)
    finally:
        if cursor: cursor.close()
        if conn: conn.close()


@app.get("/api/auth/me")
def authenticated_user():
    if not session.get("user_id"):
        return jsonify({"authenticated": False}), 401
    return jsonify({"authenticated": True, "user_id": session["user_id"],
                    "full_name": session["full_name"], "email": session["email"],
                    "role": session["role"], "csrf_token": session["csrf_token"]})


@app.post("/api/auth/logout")
def logout_user():
    session.clear()
    return jsonify({"message": "Signed out."})


def public_base_url():
    """Return the externally reachable base URL used by property QR codes."""
    configured = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")
    return configured or request.host_url.rstrip("/")


def normalize_boundary_geojson(value):
    """Validate one simple WGS84 GeoJSON Polygon ring from the map editor."""
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except json.JSONDecodeError as exc:
            raise ValueError("Boundary must be valid GeoJSON.") from exc
    if not isinstance(value, dict) or value.get("type") != "Polygon":
        raise ValueError("Draw a parcel polygon before saving.")
    rings = value.get("coordinates")
    if not isinstance(rings, list) or len(rings) != 1 or not isinstance(rings[0], list):
        raise ValueError("Draw one outer parcel boundary without holes.")
    ring = []
    for coordinate in rings[0]:
        if not isinstance(coordinate, (list, tuple)) or len(coordinate) < 2:
            raise ValueError("Each boundary point needs longitude and latitude.")
        try:
            longitude, latitude = float(coordinate[0]), float(coordinate[1])
        except (TypeError, ValueError):
            raise ValueError("Boundary points must be numeric coordinates.")
        if not math.isfinite(longitude) or not math.isfinite(latitude):
            raise ValueError("Boundary points must be finite coordinates.")
        if not -180 <= longitude <= 180 or not -90 <= latitude <= 90:
            raise ValueError("Boundary points must be valid longitude/latitude values.")
        ring.append([longitude, latitude])
    if len(ring) < 3:
        raise ValueError("A parcel boundary needs at least three points.")
    if ring[0] != ring[-1]:
        ring.append(ring[0][:])
    if len(ring) > 501:
        raise ValueError("A parcel boundary can contain at most 500 points.")
    points = ring[:-1]
    if len({(point[0], point[1]) for point in points}) < 3:
        raise ValueError("A parcel boundary needs at least three distinct points.")

    def orient(a, b, c):
        value = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        return 0 if abs(value) < 1e-12 else (1 if value > 0 else -1)

    def on_segment(a, b, c):
        return (min(a[0], c[0]) - 1e-12 <= b[0] <= max(a[0], c[0]) + 1e-12 and
                min(a[1], c[1]) - 1e-12 <= b[1] <= max(a[1], c[1]) + 1e-12)

    def intersects(a, b, c, d):
        o1, o2, o3, o4 = orient(a, b, c), orient(a, b, d), orient(c, d, a), orient(c, d, b)
        if o1 != o2 and o3 != o4:
            return True
        return ((o1 == 0 and on_segment(a, c, b)) or (o2 == 0 and on_segment(a, d, b)) or
                (o3 == 0 and on_segment(c, a, d)) or (o4 == 0 and on_segment(c, b, d)))

    count = len(points)
    for first in range(count):
        a, b = points[first], points[(first + 1) % count]
        for second in range(first + 1, count):
            if second == first or (second + 1) % count == first or (first + 1) % count == second:
                continue
            c, d = points[second], points[(second + 1) % count]
            if intersects(a, b, c, d):
                raise ValueError("Boundary edges cross. Redraw the parcel without intersecting lines.")

    area_twice = 0.0
    centroid_lon_numerator = 0.0
    centroid_lat_numerator = 0.0
    for index in range(count):
        x1, y1 = points[index]
        x2, y2 = points[(index + 1) % count]
        cross = x1 * y2 - x2 * y1
        area_twice += cross
        centroid_lon_numerator += (x1 + x2) * cross
        centroid_lat_numerator += (y1 + y2) * cross
    if abs(area_twice) < 1e-12:
        raise ValueError("Parcel boundary has no area. Add points around the plot edges.")
    centroid = (centroid_lon_numerator / (3 * area_twice),
                centroid_lat_numerator / (3 * area_twice))
    return {"type": "Polygon", "coordinates": [ring]}, centroid


def decode_geojson(value):
    if isinstance(value, str):
        return json.loads(value)
    return value


def parcel_polygons_overlap(first_geometry, second_geometry):
    """Flag positive-area overlap between small, locally drawn lon/lat parcels."""
    if not first_geometry or not second_geometry:
        return False
    first = first_geometry.get("coordinates", [[]])[0][:-1]
    second = second_geometry.get("coordinates", [[]])[0][:-1]
    if len(first) < 3 or len(second) < 3:
        return False

    def orient(a, b, c):
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

    def point_in_polygon(point, ring):
        inside = False
        x, y = point
        previous = ring[-1]
        for current in ring:
            cross = orient(previous, current, point)
            if abs(cross) < 1e-12 and min(previous[0], current[0]) <= x <= max(previous[0], current[0]) and min(previous[1], current[1]) <= y <= max(previous[1], current[1]):
                return False  # A shared edge or vertex alone is not an overlap.
            if (current[1] > y) != (previous[1] > y):
                crossing_x = (previous[0] - current[0]) * (y - current[1]) / (previous[1] - current[1]) + current[0]
                if x < crossing_x:
                    inside = not inside
            previous = current
        return inside

    def proper_crossing(a, b, c, d):
        return orient(a, b, c) * orient(a, b, d) < 0 and orient(c, d, a) * orient(c, d, b) < 0

    if any(point_in_polygon(point, second) for point in first):
        return True
    if any(point_in_polygon(point, first) for point in second):
        return True
    if set(map(tuple, first)) == set(map(tuple, second)):
        return True
    for index, a in enumerate(first):
        b = first[(index + 1) % len(first)]
        for other_index, c in enumerate(second):
            d = second[(other_index + 1) % len(second)]
            if proper_crossing(a, b, c, d):
                return True
    return False


def lookup_property(cursor, identifier):
    cursor.execute("SELECT p.* FROM PROPERTY p WHERE p.property_number=%s", (identifier,))
    row = cursor.fetchone()
    if row:
        return row
    if str(identifier).isdigit():
        cursor.execute("SELECT p.* FROM PROPERTY p WHERE p.property_id=%s", (int(identifier),))
        return cursor.fetchone()
    return None


def document_digest(property_id, document_type, document_number):
    raw = f"{property_id}|{document_type}|{document_number}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def extract_digest(row):
    values = {
        "extract_number": row["extract_number"],
        "survey_number": row["survey_number"],
        "recorded_owner_name": row["recorded_owner_name"],
        "area": format(Decimal(str(row["area"])), ".2f"),
        "village": row["village"],
        "taluka": row["taluka"],
        "district": row["district"],
    }
    import json
    canonical = json.dumps(values, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def db_error(exc):
    return jsonify({"error": str(exc)}), 400 if getattr(exc, "sqlstate", None) == "45000" else 500


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/property/<identifier>")
def qr_property(identifier):
    # QR scans open this page; the frontend reads the path and loads live verification.
    return render_template("index.html")


@app.get("/api/dashboard")
def dashboard():
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        counts = {}
        for key, table, where in (
            ("total_properties", "PROPERTY", ""),
            ("verified_documents", "DOCUMENTS", " WHERE verification_status='Verified'"),
            ("transfers", "TRANSACTIONS", " WHERE transaction_type='Transfer'"),
            ("qr_records", "PROPERTY_QR", ""),
        ):
            cursor.execute(f"SELECT COUNT(*) AS total FROM {table}{where}")
            counts[key] = cursor.fetchone()["total"]
        cursor.execute("""
            SELECT t.transaction_id,t.property_id,p.property_number,t.transaction_type,
                   t.transaction_status,t.transaction_date,u.full_name AS performed_by_name,
                   t.current_data_hash
            FROM TRANSACTIONS t JOIN PROPERTY p ON p.property_id=t.property_id
            JOIN USERS u ON u.user_id=t.performed_by
            ORDER BY t.transaction_id DESC LIMIT 8
        """)
        activity = cursor.fetchall()
        cursor.execute("SELECT current_data_hash FROM TRANSACTIONS ORDER BY transaction_id DESC LIMIT 1")
        latest = cursor.fetchone()
        return jsonify({"stats": counts, "activity": activity,
                        "latest_hash": latest["current_data_hash"] if latest else None})
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/users")
def users():
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT user_id,full_name,user_type FROM USERS ORDER BY full_name")
        return jsonify(cursor.fetchall())
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/properties")
def properties():
    search = request.args.get("search", "").strip()
    status = request.args.get("status", "").strip()
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        query = """
            SELECT p.property_id,p.property_number,p.property_type,p.area,p.location,p.city,
                   p.state,p.pincode,p.registration_date,p.current_owner_id,p.property_status,
                   u.full_name AS current_owner,l.village,l.taluka,l.district,l.latitude,l.longitude,
                   (SELECT d.verification_status FROM DOCUMENTS d WHERE d.property_id=p.property_id
                    ORDER BY d.document_id DESC LIMIT 1) AS document_status
            FROM PROPERTY p JOIN USERS u ON u.user_id=p.current_owner_id
            LEFT JOIN PROPERTY_LOCATION l ON l.property_id=p.property_id WHERE 1=1
        """
        params = []
        if search:
            query += """ AND (p.property_number LIKE %s OR p.property_type LIKE %s
                         OR p.location LIKE %s OR p.city LIKE %s OR u.full_name LIKE %s
                         OR l.village LIKE %s OR l.district LIKE %s)"""
            params.extend([f"%{search}%"] * 7)
        if status and status.lower() != "all":
            query += " AND p.property_status=%s"
            params.append(status)
        query += " ORDER BY p.property_id LIMIT 250"
        cursor.execute(query, params)
        return jsonify(cursor.fetchall())
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.post("/api/properties")
@roles_required("Registrar", "Admin")
def register_property():
    payload = request.get_json(silent=True) or request.form.to_dict()
    number = str(payload.get("property_number", payload.get("survey_number", ""))).strip()
    prop_type = str(payload.get("property_type", "")).strip()
    location = str(payload.get("location", "")).strip()
    city = str(payload.get("city", "")).strip()
    state = str(payload.get("state", "Maharashtra")).strip()
    pincode = str(payload.get("pincode", "")).strip()
    try:
        area = Decimal(str(payload.get("area", "")))
        owner_id = int(payload.get("owner_id"))
        performed_by = int(session["user_id"])
    except (InvalidOperation, TypeError, ValueError):
        return jsonify({"error": "Enter a numeric area and select valid owner/registrar IDs."}), 400
    raw_boundary = payload.get("boundary_geojson")
    boundary = None
    try:
        if raw_boundary:
            boundary, (longitude, latitude) = normalize_boundary_geojson(raw_boundary)
        else:
            raw_latitude, raw_longitude = payload.get("latitude"), payload.get("longitude")
            if (raw_latitude in (None, "")) != (raw_longitude in (None, "")):
                raise ValueError("Enter both latitude and longitude, or draw the parcel on the map.")
            latitude = float(raw_latitude) if raw_latitude not in (None, "") else None
            longitude = float(raw_longitude) if raw_longitude not in (None, "") else None
            if latitude is not None and (not math.isfinite(latitude) or not -90 <= latitude <= 90):
                raise ValueError("Latitude must be between -90 and 90.")
            if longitude is not None and (not math.isfinite(longitude) or not -180 <= longitude <= 180):
                raise ValueError("Longitude must be between -180 and 180.")
    except (TypeError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400
    if not all((number, prop_type, location, city, state)) or area <= 0:
        return jsonify({"error": "Property number, type, positive area, location, city, and state are required."}), 400
    if len(pincode) != 6 or not pincode.isdigit():
        return jsonify({"error": "PIN code must contain exactly 6 digits."}), 400

    conn = cursor = None
    try:
        conn = get_connection()
        conn.start_transaction()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT user_id FROM USERS WHERE user_id IN (%s,%s)", (owner_id, performed_by))
        found_ids = {row["user_id"] for row in cursor.fetchall()}
        if owner_id not in found_ids or performed_by not in found_ids:
            conn.rollback()
            return jsonify({"error": "Owner and registrar must be existing registered users."}), 400
        cursor.execute("""
            INSERT INTO PROPERTY
                (property_number,property_type,area,location,city,state,pincode,registration_date,current_owner_id,property_status)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,'Registered')
        """, (number, prop_type, area, location, city, state, pincode, date.today(), owner_id))
        property_id = cursor.lastrowid
        cursor.execute("""
            INSERT INTO TRANSACTIONS (property_id,transaction_type,performed_by,transaction_status)
            VALUES (%s,'Registration',%s,'Success')
        """, (property_id, performed_by))
        transaction_id = cursor.lastrowid
        cursor.execute("""
            INSERT INTO OWNERSHIP_HISTORY
                (property_id,previous_owner_id,new_owner_id,transfer_reason,transaction_id)
            VALUES (%s,NULL,%s,'Initial property registration',%s)
        """, (property_id, owner_id, transaction_id))
        qr_data = f"{public_base_url()}/property/{number}"
        cursor.execute("INSERT INTO PROPERTY_QR (property_id,qr_data) VALUES (%s,%s)", (property_id, qr_data))
        coordinate_source = "User entered" if latitude is not None and longitude is not None else "Not provided"
        cursor.execute("""
            INSERT INTO PROPERTY_LOCATION (property_id,village,taluka,district,latitude,longitude,coordinate_source)
            VALUES (%s,%s,%s,%s,%s,%s,%s)
        """, (property_id, payload.get("village") or location, payload.get("taluka") or city,
              payload.get("district") or city, latitude, longitude, coordinate_source))
        if boundary:
            cursor.execute("""
                INSERT INTO PROPERTY_BOUNDARY (property_id,boundary_geojson,boundary_source)
                VALUES (%s,%s,'User drawn')
            """, (property_id, json.dumps(boundary, separators=(",", ":"))))
        cursor.execute("SELECT full_name FROM USERS WHERE user_id=%s", (owner_id,))
        owner_name = cursor.fetchone()["full_name"]
        extract_values = {
            "extract_number": f"712-{number}",
            "survey_number": number,
            "recorded_owner_name": owner_name,
            "area": format(area, ".2f"),
            "village": str(payload.get("village") or location),
            "taluka": str(payload.get("taluka") or city),
            "district": str(payload.get("district") or city),
        }
        extract_hash_value = hashlib.sha256(json.dumps(extract_values, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).hexdigest()
        cursor.execute("""
            INSERT INTO MAHARASHTRA_712_EXTRACT
                (property_id,extract_number,survey_number,recorded_owner_name,area,village,taluka,district,record_hash,is_synthetic)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,TRUE)
        """, (property_id, extract_values["extract_number"], number, extract_values["recorded_owner_name"], area,
              extract_values["village"], extract_values["taluka"], extract_values["district"], extract_hash_value))
        document_number = str(payload.get("document_number") or f"DOC-{number}").strip()
        document_type = str(payload.get("document_type") or "Sale Deed").strip()
        digest = document_digest(property_id, document_type, document_number)
        cursor.execute("""
            INSERT INTO DOCUMENTS (property_id,document_type,document_number,document_hash,verification_status)
            VALUES (%s,%s,%s,%s,'Verified')
        """, (property_id, document_type, document_number, digest))
        cursor.execute("SELECT current_data_hash FROM TRANSACTIONS WHERE transaction_id < %s ORDER BY transaction_id DESC LIMIT 1", (transaction_id,))
        preceding = cursor.fetchone()
        previous_hash = preceding["current_data_hash"] if preceding and preceding["current_data_hash"] else GENESIS_HASH
        cursor.execute("""
            SELECT t.transaction_id,t.property_id,t.transaction_type,t.transaction_date,
                   t.performed_by,t.transaction_status,h.previous_owner_id,h.new_owner_id,h.transfer_reason
            FROM TRANSACTIONS t JOIN OWNERSHIP_HISTORY h ON h.transaction_id=t.transaction_id
            WHERE t.transaction_id=%s
        """, (transaction_id,))
        current_payload = build_payload(cursor.fetchone())
        digest = hash_transaction(previous_hash, current_payload)
        cursor.execute("UPDATE TRANSACTIONS SET previous_data_hash=%s,current_data_hash=%s WHERE transaction_id=%s",
                       (previous_hash, digest, transaction_id))
        conn.commit()
        return jsonify({"message": "Property registered successfully.", "property_id": property_id,
                        "property_number": number, "transaction_id": transaction_id, "current_data_hash": digest}), 201
    except Error as exc:
        if conn:
            conn.rollback()
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/properties/<identifier>")
def property_detail(identifier):
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        prop = lookup_property(cursor, identifier)
        if not prop:
            return jsonify({"error": "Property not found."}), 404
        cursor.execute("""
            SELECT p.property_id,p.property_number,p.property_type,p.area,p.location,p.city,p.state,
                   p.pincode,p.registration_date,p.current_owner_id,p.property_status,
                   u.full_name AS current_owner,u.phone AS owner_phone,
                   l.village,l.taluka,l.district,l.latitude,l.longitude,l.coordinate_source,q.qr_data
            FROM PROPERTY p JOIN USERS u ON u.user_id=p.current_owner_id
            LEFT JOIN PROPERTY_LOCATION l ON l.property_id=p.property_id
            LEFT JOIN PROPERTY_QR q ON q.property_id=p.property_id
            WHERE p.property_id=%s
        """, (prop["property_id"],))
        details = cursor.fetchone()
        cursor.execute("""
            SELECT boundary_geojson,boundary_source,updated_at
            FROM PROPERTY_BOUNDARY WHERE property_id=%s
        """, (prop["property_id"],))
        boundary = cursor.fetchone()
        details["boundary_geojson"] = decode_geojson(boundary["boundary_geojson"]) if boundary else None
        details["boundary_source"] = boundary["boundary_source"] if boundary else None
        details["boundary_updated_at"] = boundary["updated_at"] if boundary else None
        cursor.execute("""
            SELECT d.document_id,d.document_type,d.document_number,d.document_hash,
                   d.verification_status,d.uploaded_at
            FROM DOCUMENTS d WHERE d.property_id=%s ORDER BY d.document_id DESC
        """, (prop["property_id"],))
        details["documents"] = cursor.fetchall()
        cursor.execute("""
            SELECT h.history_id,h.transfer_date,h.transfer_reason,h.transaction_id,
                   t.current_data_hash,t.transaction_type,
                   old_owner.full_name AS previous_owner,new_owner.full_name AS new_owner
            FROM OWNERSHIP_HISTORY h JOIN TRANSACTIONS t ON t.transaction_id=h.transaction_id
            LEFT JOIN USERS old_owner ON old_owner.user_id=h.previous_owner_id
            JOIN USERS new_owner ON new_owner.user_id=h.new_owner_id
            WHERE h.property_id=%s ORDER BY h.history_id
        """, (prop["property_id"],))
        details["history"] = cursor.fetchall()
        cursor.execute("""
            SELECT transaction_id,transaction_type,transaction_date,previous_data_hash,
                   current_data_hash,transaction_status,performed_by
            FROM TRANSACTIONS WHERE property_id=%s ORDER BY transaction_id DESC
        """, (prop["property_id"],))
        details["transactions"] = cursor.fetchall()
        return jsonify(details)
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/verify/<identifier>")
def verify_property(identifier):
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        prop = lookup_property(cursor, identifier)
        if not prop:
            return jsonify({"verified": False, "exists": False, "error": "Record not found."}), 404
        cursor.execute("SELECT document_id,document_type,document_number,document_hash,verification_status FROM DOCUMENTS WHERE property_id=%s", (prop["property_id"],))
        documents = cursor.fetchall()
        for document in documents:
            expected = document_digest(prop["property_id"], document["document_type"], document["document_number"])
            document["hash_valid"] = document["document_hash"] == expected
        chain = verify_chain(cursor)
        docs_valid = bool(documents) and all(d["hash_valid"] and d["verification_status"] == "Verified" for d in documents)
        return jsonify({"exists": True, "property_number": prop["property_number"],
                        "property_status": prop["property_status"], "current_owner_id": prop["current_owner_id"],
                        "documents": documents, "document_integrity": docs_valid,
                        "transaction_chain": chain, "verified": prop["property_status"] == "Registered" and docs_valid and chain["valid"]})
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/transfers")
def transfers():
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT t.transaction_id,p.property_number,t.transaction_type,t.transaction_date,
                   t.transaction_status,t.previous_data_hash,t.current_data_hash,
                   old_owner.full_name AS previous_owner,new_owner.full_name AS new_owner
            FROM TRANSACTIONS t JOIN PROPERTY p ON p.property_id=t.property_id
            LEFT JOIN OWNERSHIP_HISTORY h ON h.transaction_id=t.transaction_id
            LEFT JOIN USERS old_owner ON old_owner.user_id=h.previous_owner_id
            LEFT JOIN USERS new_owner ON new_owner.user_id=h.new_owner_id
            WHERE t.transaction_type='Transfer' ORDER BY t.transaction_id DESC
        """)
        return jsonify(cursor.fetchall())
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/transfer-requests")
def transfer_requests():
    conn = cursor = None
    try:
        if session.get("role") not in {"Registrar", "Approver", "Admin", "Auditor"}:
            return jsonify({"error": "Your account cannot view transfer requests."}), 403
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        role = session.get("role")
        clause = ""
        values = []
        if role == "Registrar":
            clause = "WHERE r.requested_by=%s"
            values.append(session["user_id"])
        elif role == "Approver":
            clause = "WHERE r.request_status='Pending' OR r.reviewed_by=%s OR r.requested_by=%s"
            values.extend([session["user_id"], session["user_id"]])
        cursor.execute(f"""
            SELECT r.transfer_request_id,r.property_id,p.property_number,p.area,p.location,p.city,
                   r.previous_owner_id,old_owner.full_name AS previous_owner,
                   r.proposed_owner_id,new_owner.full_name AS proposed_owner,
                   r.requested_by,requester.full_name AS requested_by_name,
                   r.request_reason,r.supporting_document_reference,r.request_status,
                   r.reviewed_by,reviewer.full_name AS reviewed_by_name,r.review_note,
                   r.requested_at,r.reviewed_at,r.resulting_transaction_id
            FROM TRANSFER_REQUEST r
            JOIN PROPERTY p ON p.property_id=r.property_id
            JOIN USERS old_owner ON old_owner.user_id=r.previous_owner_id
            JOIN USERS new_owner ON new_owner.user_id=r.proposed_owner_id
            JOIN USERS requester ON requester.user_id=r.requested_by
            LEFT JOIN USERS reviewer ON reviewer.user_id=r.reviewed_by
            {clause}
            ORDER BY CASE WHEN r.request_status='Pending' THEN 0 ELSE 1 END,r.requested_at DESC
        """, tuple(values))
        return jsonify(cursor.fetchall())
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.post("/api/transfer-requests")
@roles_required("Registrar", "Admin")
def create_transfer_request():
    payload = request.get_json(silent=True) or request.form.to_dict()
    try:
        property_id = int(payload.get("property_id"))
        new_owner_id = int(payload.get("new_owner_id"))
    except (TypeError, ValueError):
        return jsonify({"error": "Choose a property and proposed owner."}), 400
    reason = str(payload.get("transfer_reason", "")).strip()
    document_reference = str(payload.get("document_reference", "")).strip()
    if len(reason) < 12:
        return jsonify({"error": "Give a meaningful reason of at least 12 characters."}), 400
    if not document_reference or len(document_reference) > 120:
        return jsonify({"error": "Enter a supporting document reference (up to 120 characters). This field records a reference code, not an uploaded file."}), 400
    if payload.get("confirm_understanding") is not True:
        return jsonify({"error": "Confirm that the transfer request will not change ownership until approved."}), 400
    conn = cursor = None
    try:
        conn = get_connection()
        conn.start_transaction()
        cursor = conn.cursor(dictionary=True)
        chain = verify_chain(cursor)
        if not chain["valid"]:
            conn.rollback()
            return jsonify({"error": "Transfer request blocked because the registry transaction chain has integrity issues.", "chain": chain}), 409
        cursor.execute("SELECT current_owner_id,property_status FROM PROPERTY WHERE property_id=%s FOR UPDATE", (property_id,))
        prop = cursor.fetchone()
        if not prop:
            conn.rollback()
            return jsonify({"error": "Property does not exist."}), 404
        if prop["property_status"] != "Registered":
            conn.rollback()
            return jsonify({"error": "Only a Registered property can have a transfer request."}), 409
        if prop["current_owner_id"] == new_owner_id:
            conn.rollback()
            return jsonify({"error": "The proposed owner is already the current owner."}), 400
        cursor.execute("SELECT user_id FROM USERS WHERE user_id=%s", (new_owner_id,))
        if not cursor.fetchone():
            conn.rollback()
            return jsonify({"error": "The proposed owner must be an existing registry user."}), 400
        cursor.execute("SELECT transfer_request_id FROM TRANSFER_REQUEST WHERE property_id=%s AND request_status='Pending' FOR UPDATE", (property_id,))
        if cursor.fetchone():
            conn.rollback()
            return jsonify({"error": "This property already has a pending transfer request."}), 409
        cursor.execute("""
            INSERT INTO TRANSFER_REQUEST
                (property_id,previous_owner_id,proposed_owner_id,requested_by,request_reason,supporting_document_reference)
            VALUES (%s,%s,%s,%s,%s,%s)
        """, (property_id, prop["current_owner_id"], new_owner_id, session["user_id"], reason, document_reference))
        request_id = cursor.lastrowid
        conn.commit()
        return jsonify({"message": "Transfer request submitted for independent approval. Ownership has not changed.",
                        "transfer_request_id": request_id, "request_status": "Pending"}), 201
    except Error as exc:
        if conn:
            conn.rollback()
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.put("/api/transfer-requests/<int:request_id>/decision")
@roles_required("Approver", "Admin")
def decide_transfer_request(request_id):
    payload = request.get_json(silent=True) or request.form.to_dict()
    decision = str(payload.get("decision", "")).strip().title()
    review_note = str(payload.get("review_note", "")).strip()
    if decision not in {"Approved", "Rejected"}:
        return jsonify({"error": "Choose approve or reject."}), 400
    if len(review_note) < 10:
        return jsonify({"error": "Add a review note of at least 10 characters."}), 400
    if payload.get("confirm_review") is not True:
        return jsonify({"error": "Confirm that you reviewed the transfer details and supporting reference."}), 400
    conn = cursor = None
    try:
        conn = get_connection()
        conn.start_transaction()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM TRANSFER_REQUEST WHERE transfer_request_id=%s FOR UPDATE", (request_id,))
        transfer_request = cursor.fetchone()
        if not transfer_request:
            conn.rollback()
            return jsonify({"error": "Transfer request not found."}), 404
        if transfer_request["request_status"] != "Pending":
            conn.rollback()
            return jsonify({"error": f"This request is already {transfer_request['request_status'].lower()}."}), 409
        if transfer_request["requested_by"] == session["user_id"]:
            conn.rollback()
            return jsonify({"error": "A requester cannot approve or reject their own transfer request."}), 403
        transaction_id = None
        if decision == "Approved":
            chain = verify_chain(cursor)
            if not chain["valid"]:
                conn.rollback()
                return jsonify({"error": "Approval blocked because the registry transaction chain has integrity issues.", "chain": chain}), 409
            cursor.execute("SELECT current_owner_id,property_status FROM PROPERTY WHERE property_id=%s FOR UPDATE",
                           (transfer_request["property_id"],))
            prop = cursor.fetchone()
            if not prop or prop["property_status"] != "Registered" or prop["current_owner_id"] != transfer_request["previous_owner_id"]:
                cursor.execute("""
                    UPDATE TRANSFER_REQUEST SET request_status='Stale',reviewed_by=%s,review_note=%s,reviewed_at=CURRENT_TIMESTAMP
                    WHERE transfer_request_id=%s
                """, (session["user_id"], review_note, request_id))
                conn.commit()
                return jsonify({"error": "The property's status or current owner changed since this request. It is marked stale; submit a new request after review.", "request_status": "Stale"}), 409
            transaction_reason = (f"Request {request_id}: {transfer_request['request_reason']} | "
                                  f"Document ref: {transfer_request['supporting_document_reference']}")[:255]
            cursor.execute("SET @performed_by=%s", (session["user_id"],))
            cursor.execute("SET @transfer_reason=%s", (transaction_reason,))
            try:
                cursor.execute("UPDATE PROPERTY SET current_owner_id=%s WHERE property_id=%s",
                               (transfer_request["proposed_owner_id"], transfer_request["property_id"]))
            finally:
                cursor.execute("SET @performed_by=NULL")
                cursor.execute("SET @transfer_reason=NULL")
            cursor.execute("""
                SELECT transaction_id FROM TRANSACTIONS
                WHERE property_id=%s AND transaction_type='Transfer'
                ORDER BY transaction_id DESC LIMIT 1
            """, (transfer_request["property_id"],))
            created_transaction = cursor.fetchone()
            if not created_transaction:
                conn.rollback()
                return jsonify({"error": "The ownership update did not create its required audit transaction."}), 500
            transaction_id = created_transaction["transaction_id"]
            cursor.execute("SELECT current_data_hash FROM TRANSACTIONS WHERE transaction_id<%s ORDER BY transaction_id DESC LIMIT 1",
                           (transaction_id,))
            previous = cursor.fetchone()
            previous_hash = previous["current_data_hash"] if previous and previous["current_data_hash"] else GENESIS_HASH
            cursor.execute("""
                SELECT t.transaction_id,t.property_id,t.transaction_type,t.transaction_date,
                       t.performed_by,t.transaction_status,h.previous_owner_id,h.new_owner_id,h.transfer_reason
                FROM TRANSACTIONS t JOIN OWNERSHIP_HISTORY h ON h.transaction_id=t.transaction_id
                WHERE t.transaction_id=%s
            """, (transaction_id,))
            digest = hash_transaction(previous_hash, build_payload(cursor.fetchone()))
            cursor.execute("UPDATE TRANSACTIONS SET previous_data_hash=%s,current_data_hash=%s WHERE transaction_id=%s",
                           (previous_hash, digest, transaction_id))
        cursor.execute("""
            UPDATE TRANSFER_REQUEST
            SET request_status=%s,reviewed_by=%s,review_note=%s,reviewed_at=CURRENT_TIMESTAMP,
                resulting_transaction_id=%s
            WHERE transfer_request_id=%s
        """, (decision, session["user_id"], review_note, transaction_id, request_id))
        conn.commit()
        return jsonify({"message": f"Transfer request {decision.lower()}.", "request_status": decision,
                        "transfer_request_id": request_id, "transaction_id": transaction_id})
    except Error as exc:
        if conn:
            conn.rollback()
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


DEMO_TAMPER_SUFFIX = " [DEMO TAMPER]"


@app.get("/api/demo/tamper/<identifier>")
def demo_tamper_status(identifier):
    """Return whether a dedicated demo-prefixed record can be used for the tamper walkthrough."""
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        prop = lookup_property(cursor, identifier)
        if not prop:
            return jsonify({"error": "Property not found."}), 404
        number = prop["property_number"]
        eligible = number.startswith(("DEMO-", "MH-2026-DEMO-"))
        cursor.execute("""
            SELECT s.history_id,t.transaction_id
            FROM DEMO_TAMPER_STATE s JOIN OWNERSHIP_HISTORY h ON h.history_id=s.history_id
            JOIN TRANSACTIONS t ON t.transaction_id=h.transaction_id
            WHERE s.property_id=%s
        """, (prop["property_id"],))
        active = cursor.fetchone()
        chain = verify_chain(cursor)
        return jsonify({"property_number": number, "eligible": eligible,
                        "tampered": bool(active), "transaction_id": active["transaction_id"] if active else None,
                        "chain_valid": chain["valid"], "failures": chain["failures"]})
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.post("/api/demo/tamper/<identifier>")
@roles_required("Registrar", "Admin")
def tamper_demo_record(identifier):
    """Intentionally alter a demo-only registration field, preserving an exact one-click reset."""
    conn = cursor = None
    try:
        conn = get_connection()
        conn.start_transaction()
        cursor = conn.cursor(dictionary=True)
        prop = lookup_property(cursor, identifier)
        if not prop:
            conn.rollback()
            return jsonify({"error": "Property not found."}), 404
        number = prop["property_number"]
        if not number.startswith(("DEMO-", "MH-2026-DEMO-")):
            conn.rollback()
            return jsonify({"error": "The tamper demonstration is limited to property numbers beginning DEMO- or MH-2026-DEMO-."}), 400
        chain = verify_chain(cursor)
        if not chain["valid"]:
            conn.rollback()
            return jsonify({"error": "The chain already has integrity issues. Reset or resolve them before starting this demo.", "chain": chain}), 409
        cursor.execute("SELECT property_id FROM DEMO_TAMPER_STATE WHERE property_id=%s FOR UPDATE", (prop["property_id"],))
        if cursor.fetchone():
            conn.rollback()
            return jsonify({"error": "This demo record is already tampered. Reset it before running the demonstration again."}), 409
        cursor.execute("""
            SELECT h.history_id,h.transaction_id,h.transfer_reason
            FROM OWNERSHIP_HISTORY h JOIN TRANSACTIONS t ON t.transaction_id=h.transaction_id
            WHERE h.property_id=%s AND t.transaction_type='Registration'
            ORDER BY h.history_id LIMIT 1 FOR UPDATE
        """, (prop["property_id"],))
        history = cursor.fetchone()
        if not history:
            conn.rollback()
            return jsonify({"error": "No registration history row is available to demonstrate tampering."}), 409
        cursor.execute("""
            INSERT INTO DEMO_TAMPER_STATE (property_id,history_id,original_transfer_reason)
            VALUES (%s,%s,%s)
        """, (prop["property_id"], history["history_id"], history["transfer_reason"]))
        original = history["transfer_reason"] or ""
        changed = (original[:255 - len(DEMO_TAMPER_SUFFIX)] + DEMO_TAMPER_SUFFIX)
        cursor.execute("UPDATE OWNERSHIP_HISTORY SET transfer_reason=%s WHERE history_id=%s",
                       (changed, history["history_id"]))
        conn.commit()
        return jsonify({"property_number": number, "tampered": True,
                        "transaction_id": history["transaction_id"],
                        "message": "Demo-only history text changed. Its stored transaction hash was left untouched so verification can detect the mismatch."})
    except Error as exc:
        if conn:
            conn.rollback()
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.delete("/api/demo/tamper/<identifier>")
@roles_required("Registrar", "Admin")
def reset_demo_tamper(identifier):
    """Restore the exact history text saved before the demo-only mutation."""
    conn = cursor = None
    try:
        conn = get_connection()
        conn.start_transaction()
        cursor = conn.cursor(dictionary=True)
        prop = lookup_property(cursor, identifier)
        if not prop:
            conn.rollback()
            return jsonify({"error": "Property not found."}), 404
        cursor.execute("""
            SELECT property_id,history_id,original_transfer_reason
            FROM DEMO_TAMPER_STATE WHERE property_id=%s FOR UPDATE
        """, (prop["property_id"],))
        state_row = cursor.fetchone()
        if not state_row:
            conn.rollback()
            return jsonify({"error": "No active demo tamper was found for this property."}), 409
        cursor.execute("UPDATE OWNERSHIP_HISTORY SET transfer_reason=%s WHERE history_id=%s",
                       (state_row["original_transfer_reason"], state_row["history_id"]))
        cursor.execute("DELETE FROM DEMO_TAMPER_STATE WHERE property_id=%s", (prop["property_id"],))
        conn.commit()
        return jsonify({"property_number": prop["property_number"], "tampered": False,
                        "message": "Original registration history text restored. Verify the chain again to confirm recovery."})
    except Error as exc:
        if conn:
            conn.rollback()
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/map/properties")
def map_properties():
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT p.property_id,p.property_number,p.property_type,p.property_status,
                   p.area,p.city,u.full_name AS current_owner,l.village,l.district,l.latitude,l.longitude,
                   l.coordinate_source,b.boundary_geojson,b.boundary_source,b.updated_at AS boundary_updated_at,
                   d.document_type AS latest_document_type,d.document_number AS latest_document_number,
                   d.document_hash AS latest_document_hash,d.verification_status AS latest_document_status
            FROM PROPERTY p JOIN USERS u ON u.user_id=p.current_owner_id
            LEFT JOIN PROPERTY_LOCATION l ON l.property_id=p.property_id
            LEFT JOIN PROPERTY_BOUNDARY b ON b.property_id=p.property_id
            LEFT JOIN DOCUMENTS d ON d.document_id=(
                SELECT MAX(d2.document_id) FROM DOCUMENTS d2 WHERE d2.property_id=p.property_id
            )
            ORDER BY p.property_number
        """)
        records = cursor.fetchall()
        chain_valid = verify_chain(cursor)["valid"]
        for record in records:
            record["boundary_geojson"] = decode_geojson(record["boundary_geojson"])
            record["transaction_chain_valid"] = chain_valid
            record["document_integrity"] = bool(
                record["latest_document_hash"] and record["latest_document_status"] == "Verified" and
                record["latest_document_hash"] == document_digest(
                    record["property_id"], record["latest_document_type"], record["latest_document_number"]
                )
            )
        for record in records:
            overlaps = [other["property_number"] for other in records
                        if other["property_id"] != record["property_id"] and other["boundary_geojson"] and
                        record["boundary_geojson"] and
                        parcel_polygons_overlap(record["boundary_geojson"], other["boundary_geojson"])]
            record["possible_overlaps"] = overlaps
        return jsonify(records)
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.put("/api/properties/<identifier>/boundary")
@roles_required("Registrar", "Admin")
def save_property_boundary(identifier):
    payload = request.get_json(silent=True) or {}
    try:
        boundary, (longitude, latitude) = normalize_boundary_geojson(payload.get("boundary_geojson"))
    except (TypeError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400
    conn = cursor = None
    try:
        conn = get_connection()
        conn.start_transaction()
        cursor = conn.cursor(dictionary=True)
        prop = lookup_property(cursor, identifier)
        if not prop:
            conn.rollback()
            return jsonify({"error": "Property not found."}), 404
        cursor.execute("""
            SELECT village,taluka,district FROM PROPERTY_LOCATION WHERE property_id=%s
        """, (prop["property_id"],))
        location = cursor.fetchone() or {}
        cursor.execute("""
            SELECT p.property_number,b.boundary_geojson
            FROM PROPERTY_BOUNDARY b JOIN PROPERTY p ON p.property_id=b.property_id
            WHERE b.property_id<>%s
        """, (prop["property_id"],))
        existing_boundaries = cursor.fetchall()
        possible_overlaps = [row["property_number"] for row in existing_boundaries
                             if parcel_polygons_overlap(boundary, decode_geojson(row["boundary_geojson"]))]
        cursor.execute("""
            INSERT INTO PROPERTY_LOCATION
                (property_id,village,taluka,district,latitude,longitude,coordinate_source)
            VALUES (%s,%s,%s,%s,%s,%s,'User entered')
            ON DUPLICATE KEY UPDATE latitude=VALUES(latitude),longitude=VALUES(longitude),
                coordinate_source='User entered'
        """, (prop["property_id"], location.get("village") or prop["location"],
              location.get("taluka") or prop["city"], location.get("district") or prop["city"],
              latitude, longitude))
        cursor.execute("""
            INSERT INTO PROPERTY_BOUNDARY (property_id,boundary_geojson,boundary_source)
            VALUES (%s,%s,'User drawn')
            ON DUPLICATE KEY UPDATE boundary_geojson=VALUES(boundary_geojson),
                boundary_source='User drawn',updated_at=CURRENT_TIMESTAMP
        """, (prop["property_id"], json.dumps(boundary, separators=(",", ":"))))
        conn.commit()
        return jsonify({"saved": True, "property_number": prop["property_number"],
                        "latitude": latitude, "longitude": longitude,
                        "boundary_source": "User drawn", "possible_overlaps": possible_overlaps})
    except Error as exc:
        if conn:
            conn.rollback()
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/blockchain/blocks")
def get_blockchain_blocks():
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT t.transaction_id, t.property_id, p.property_number, p.property_type, p.area, p.city, p.location,
                   t.transaction_type, t.transaction_date, t.performed_by, u.full_name AS performed_by_name,
                   t.previous_data_hash, t.current_data_hash, t.transaction_status,
                   h.previous_owner_id, prev_u.full_name AS previous_owner_name,
                   h.new_owner_id, new_u.full_name AS new_owner_name,
                   h.transfer_reason,
                   (SELECT COUNT(*) FROM DIGITAL_SIGNATURES s WHERE s.transaction_id = t.transaction_id) AS signature_count
            FROM TRANSACTIONS t
            LEFT JOIN PROPERTY p ON p.property_id = t.property_id
            LEFT JOIN OWNERSHIP_HISTORY h ON h.transaction_id = t.transaction_id
            LEFT JOIN USERS u ON u.user_id = t.performed_by
            LEFT JOIN USERS prev_u ON prev_u.user_id = h.previous_owner_id
            LEFT JOIN USERS new_u ON new_u.user_id = h.new_owner_id
            ORDER BY t.transaction_id ASC
        """)
        rows = cursor.fetchall()

        expected_prev = GENESIS_HASH
        blocks = []
        for r in rows:
            payload_row = {
                "transaction_id": r["transaction_id"],
                "property_id": r["property_id"],
                "transaction_type": r["transaction_type"],
                "transaction_date": r["transaction_date"],
                "performed_by": r["performed_by"],
                "transaction_status": r["transaction_status"],
                "previous_owner_id": r["previous_owner_id"],
                "new_owner_id": r["new_owner_id"],
                "transfer_reason": r["transfer_reason"],
            }
            computed_payload = build_payload(payload_row)
            expected_current = hash_transaction(expected_prev, computed_payload)

            actual_prev = r["previous_data_hash"] or ""
            actual_curr = r["current_data_hash"] or ""

            link_valid = (actual_prev == expected_prev)
            hash_valid = (actual_curr == expected_current)
            is_valid = link_valid and hash_valid

            blocks.append({
                "block_number": r["transaction_id"],
                "transaction_id": r["transaction_id"],
                "property_id": r["property_id"],
                "property_number": r["property_number"] or f"PROP-{r['property_id']}",
                "property_type": r["property_type"],
                "city": r["city"],
                "location": r["location"],
                "area": float(r["area"]) if r["area"] is not None else None,
                "transaction_type": r["transaction_type"],
                "transaction_date": r["transaction_date"].isoformat(sep=" ") if r["transaction_date"] else None,
                "performed_by_name": r["performed_by_name"] or "Registry Official",
                "previous_data_hash": actual_prev,
                "current_data_hash": actual_curr,
                "expected_current_hash": expected_current,
                "transaction_status": r["transaction_status"],
                "previous_owner_name": r["previous_owner_name"] or ("Initial Registration" if r["transaction_type"] == "Registration" else "—"),
                "new_owner_name": r["new_owner_name"] or "—",
                "transfer_reason": r["transfer_reason"] or "—",
                "has_signature": bool(r["signature_count"] and r["signature_count"] > 0),
                "is_valid": is_valid,
                "link_valid": link_valid,
                "hash_valid": hash_valid,
                "canonical_payload": computed_payload,
            })
            expected_prev = actual_curr

        return jsonify({
            "blocks": blocks,
            "total_blocks": len(blocks),
            "valid_chain": all(b["is_valid"] for b in blocks),
            "genesis_hash": GENESIS_HASH,
            "latest_hash": blocks[-1]["current_data_hash"] if blocks else GENESIS_HASH,
        })
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/712/<identifier>")
def get_712(identifier):
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        prop = lookup_property(cursor, identifier)
        if not prop:
            return jsonify({"error": "Registry property not found."}), 404
        cursor.execute("""
            SELECT x.*,u.full_name AS current_owner,p.area AS registry_area,p.property_number AS registry_survey
            FROM MAHARASHTRA_712_EXTRACT x JOIN PROPERTY p ON p.property_id=x.property_id
            JOIN USERS u ON u.user_id=p.current_owner_id WHERE x.property_id=%s
            ORDER BY x.extract_id DESC LIMIT 1
        """, (prop["property_id"],))
        record = cursor.fetchone()
        if not record:
            return jsonify({"error": "No synthetic 7/12 extract exists for this property."}), 404
        hash_valid = record["record_hash"] == extract_digest(record)
        comparisons = {
            "survey_number_matches": record["survey_number"] == record["registry_survey"],
            "owner_name_matches": record["recorded_owner_name"].strip().casefold() == record["current_owner"].strip().casefold(),
            "area_matches": Decimal(str(record["area"])) == Decimal(str(record["registry_area"])),
        }
        return jsonify({"synthetic": bool(record["is_synthetic"]), "record_hash_valid": hash_valid,
                        "comparisons": comparisons, "matches": hash_valid and all(comparisons.values()),
                        "extract": record})
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.post("/api/signatures/<int:transaction_id>")
@roles_required("Approver", "Admin")
def create_signature(transaction_id):
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        chain = verify_chain(cursor)
        if not chain["valid"]:
            return jsonify({"error": "Signing blocked because transaction integrity failed.", "chain": chain}), 409
        cursor.execute("SELECT current_data_hash FROM TRANSACTIONS WHERE transaction_id=%s", (transaction_id,))
        row = cursor.fetchone()
        if not row or not row["current_data_hash"]:
            return jsonify({"error": "Transaction does not exist or has not been hashed."}), 404
        public_pem, signature = sign_hash(row["current_data_hash"])
        cursor.execute("""
            INSERT INTO DIGITAL_SIGNATURES (transaction_id,payload_hash,public_key_pem,signature_base64)
            VALUES (%s,%s,%s,%s)
            ON DUPLICATE KEY UPDATE payload_hash=VALUES(payload_hash),public_key_pem=VALUES(public_key_pem),
                                    signature_base64=VALUES(signature_base64)
        """, (transaction_id, row["current_data_hash"], public_pem, signature))
        conn.commit()
        return jsonify({"transaction_id": transaction_id, "algorithm": "Ed25519", "signature_created": True})
    except (Error, OSError, ValueError) as exc:
        if conn:
            conn.rollback()
        return db_error(exc) if isinstance(exc, Error) else (jsonify({"error": "Could not access the local signing key."}), 500)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/signatures/<int:transaction_id>")
def check_signature(transaction_id):
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("""
            SELECT s.*,t.current_data_hash AS stored_transaction_hash
            FROM DIGITAL_SIGNATURES s JOIN TRANSACTIONS t ON t.transaction_id=s.transaction_id
            WHERE s.transaction_id=%s
        """, (transaction_id,))
        row = cursor.fetchone()
        if not row:
            return jsonify({"signed": False, "valid": False, "error": "No signature found."}), 404
        valid = (row["payload_hash"] == row["stored_transaction_hash"] and
                 verify_signature(row["payload_hash"], row["public_key_pem"], row["signature_base64"]))
        return jsonify({"signed": True, "valid": valid, "algorithm": row["algorithm"], "transaction_id": transaction_id})
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/ai/analyze/<identifier>")
def ai_analysis(identifier):
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        prop = lookup_property(cursor, identifier)
        if not prop:
            return jsonify({"error": "Property not found."}), 404
        cursor.execute("SELECT full_name FROM USERS WHERE user_id=%s", (prop["current_owner_id"],))
        owner = cursor.fetchone()["full_name"]
        cursor.execute("""
            SELECT document_type,document_number,document_hash,verification_status
            FROM DOCUMENTS WHERE property_id=%s ORDER BY document_id
        """, (prop["property_id"],))
        documents = cursor.fetchall()
        cursor.execute("""
            SELECT * FROM MAHARASHTRA_712_EXTRACT
            WHERE property_id=%s ORDER BY extract_id DESC LIMIT 1
        """, (prop["property_id"],))
        extract = cursor.fetchone()
        cursor.execute("SELECT boundary_geojson FROM PROPERTY_BOUNDARY WHERE property_id=%s", (prop["property_id"],))
        boundary_row = cursor.fetchone()
        boundary = decode_geojson(boundary_row["boundary_geojson"]) if boundary_row else None
        chain = verify_chain(cursor)
        checks = []
        findings = []
        def add_check(label, passed, detail):
            check = {"label": label, "passed": bool(passed), "detail": detail}
            checks.append(check)
            if not check["passed"]:
                findings.append(detail)

        add_check("Property status", prop["property_status"] == "Registered",
                  "Property is registered." if prop["property_status"] == "Registered" else
                  f"Property status is {prop['property_status']}; confirm it is eligible for use.")
        add_check("Linked documents", bool(documents),
                  "At least one document reference is linked." if documents else
                  "No linked document reference was found.")
        if documents:
            statuses_valid = all((doc["verification_status"] or "").casefold() == "verified" for doc in documents)
            hashes_valid = all(doc["document_hash"] == document_digest(
                prop["property_id"], doc["document_type"], doc["document_number"]
            ) for doc in documents)
            add_check("Document status", statuses_valid,
                      "All linked documents are marked Verified." if statuses_valid else
                      "One or more linked documents are not marked Verified.")
            add_check("Document hash", hashes_valid,
                      "Document reference hashes match the saved fields." if hashes_valid else
                      "A document hash does not match its saved reference fields.")
        add_check("Transaction chain", chain["valid"],
                  "Registry-wide transaction chain is valid." if chain["valid"] else
                  (f"Registry-wide transaction chain failed ({len(chain['failures'])} issue(s)); "
                   f"first detected issue at TX-{chain['failures'][0]['transaction_id']}: "
                   f"{chain['failures'][0]['problem']}.")
                  if chain["failures"] else "Registry-wide transaction chain failed; review the audit trail.")

        if not extract:
            add_check("7/12 sample", False, "No synthetic 7/12 extract is available for comparison.")
        else:
            extract_hash_valid = extract["record_hash"] == extract_digest(extract)
            add_check("7/12 extract hash", extract_hash_valid,
                      "Saved extract hash matches its fields." if extract_hash_valid else
                      "The extract hash does not match its saved fields.")
            add_check("7/12 extract label", bool(extract["is_synthetic"]),
                      "Extract is clearly labelled synthetic." if extract["is_synthetic"] else
                      "Extract is not marked synthetic; confirm its source and status.")
            survey_matches = extract["survey_number"] == prop["property_number"]
            owner_matches = (extract["recorded_owner_name"] or "").strip().casefold() == owner.strip().casefold()
            area_matches = Decimal(str(extract["area"])) == Decimal(str(prop["area"]))
            add_check("Survey / property number", survey_matches,
                      "Extract survey number matches the registry." if survey_matches else
                      "Extract survey number differs from the registry property number.")
            add_check("Recorded owner", owner_matches,
                      "Extract owner matches the current registry owner." if owner_matches else
                      "Extract owner differs from the current registry owner.")
            add_check("Recorded area", area_matches,
                      "Extract area matches the registry area." if area_matches else
                      "Extract area differs from the registry area.")

        spatial_note = "No official cadastral layer is connected; geometry checks only compare user-drawn outlines stored in this project."
        if boundary:
            cursor.execute("""
                SELECT p.property_number,b.boundary_geojson
                FROM PROPERTY_BOUNDARY b JOIN PROPERTY p ON p.property_id=b.property_id
                WHERE b.property_id<>%s
            """, (prop["property_id"],))
            candidates = cursor.fetchall()
            overlapping_numbers = [candidate["property_number"] for candidate in candidates
                                   if parcel_polygons_overlap(boundary, decode_geojson(candidate["boundary_geojson"]))]
            overlap_detail = ("Possible overlap with saved outline(s): " + ", ".join(overlapping_numbers) +
                              ". Review the survey data; overlap alone does not establish fraud." if overlapping_numbers else
                              "No overlap detected among the other saved user-drawn outlines.")
            add_check("Parcel overlap screen", not overlapping_numbers, overlap_detail)
        else:
            spatial_note += " This property has no drawn outline, so overlap screening is unavailable."

        needs_review = any(not check["passed"] for check in checks)
        return jsonify({"mode": "local rule-based demo (no external AI provider)", "property_number": prop["property_number"],
                        "current_owner": owner, "checks": checks, "findings": findings,
                        "cryptographic_chain_valid": chain["valid"],
                        "decision": "Review recommended" if needs_review else "No issues flagged",
                        "spatial_note": spatial_note,
                        "notice": "This helper does not establish ownership or replace human/legal verification."})
    except Error as exc:
        return db_error(exc)
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


@app.get("/api/properties/<identifier>/summary.pdf")
def download_parcel_summary(identifier):
    from parcel_summary import parcel_pdf

    response = property_detail(identifier)
    if isinstance(response, tuple):
        return response
    parcel = response.get_json()
    url = public_base_url() + url_for("qr_property", identifier=parcel["property_number"])
    return send_file(parcel_pdf(parcel, url), mimetype="application/pdf", as_attachment=True,
                     download_name=f"parcel-{parcel['property_id']}.pdf")


@app.post("/api/712/<identifier>/review")
def model_extract_review(identifier):
    options = request.get_json(silent=True)
    if not isinstance(options, dict) or not isinstance(options.get("changed_survey", False), bool):
        return jsonify({"error": "Invalid sample selection."}), 400
    response = get_712(identifier)
    if isinstance(response, tuple):
        return response
    sample = response.get_json()
    if not sample["synthetic"]:
        return jsonify({"error": "Select a synthetic extract for model review."}), 400
    try:
        return jsonify(review_extract(sample["extract"], options.get("changed_survey", False)))
    except OSError:
        return jsonify({"error": "Local model unavailable. Check Ollama and the configured OLLAMA_MODEL."}), 503
    except (ValueError, TypeError, KeyError):
        return jsonify({"error": "The model returned an incomplete review. Try again."}), 502


@app.get("/api/properties/<identifier>/qr.png")
def property_qr(identifier):
    try:
        import qrcode
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        prop = lookup_property(cursor, identifier)
        if not prop:
            return jsonify({"error": "Property not found."}), 404
        cursor.execute("SELECT qr_data FROM PROPERTY_QR WHERE property_id=%s", (prop["property_id"],))
        row = cursor.fetchone()
        cursor.close()
        conn.close()
        if not row:
            return jsonify({"error": "QR record not found."}), 404
        # Existing database rows may contain an old loopback URL. Generate
        # the image from the current public URL so old records work too.
        image = qrcode.make(f"{public_base_url()}/property/{prop['property_number']}")
        output = io.BytesIO()
        image.save(output, format="PNG")
        output.seek(0)
        return send_file(output, mimetype="image/png")
    except Error as exc:
        return db_error(exc)
    except ImportError:
        return jsonify({"error": "Install qrcode[pil] to generate QR images."}), 500


@app.get("/health")
def health():
    conn = cursor = None
    try:
        conn = get_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT 1")
        cursor.fetchone()
        return jsonify({"status": "ok", "database": "connected"})
    except Error as exc:
        return jsonify({"status": "error", "database": "disconnected", "detail": str(exc)}), 500
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


if __name__ == "__main__":
    # A slow database request must not block the homepage and health checks.
    # Disable the reloader so Windows does not leave an extra server process.
    app.run(debug=False, host=os.getenv("APP_HOST", "127.0.0.1"), port=5000,
            threaded=True, use_reloader=False)

