"""
Customer accounts.

Each person who signs up gets their own private database (see database.py), so
a new account starts completely empty and nobody can see anyone else's stock,
orders or expenses. This file only stores who the accounts are: name, email and
a salted, slow-hashed password (never the password itself).
"""

import hashlib
import hmac
import os
import re
import sqlite3
import uuid

from database import DATA_DIR

ACCOUNTS_DB = os.path.join(DATA_DIR, "accounts.db")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _conn():
    conn = sqlite3.connect(ACCOUNTS_DB, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_accounts():
    conn = _conn()
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    conn.commit()
    conn.close()


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt${salt.hex()}${digest.hex()}"


def _check_password(password: str, stored: str) -> bool:
    try:
        _, salt_hex, digest_hex = stored.split("$")
        digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt_hex), n=2**14, r=8, p=1, dklen=32)
        return hmac.compare_digest(digest.hex(), digest_hex)
    except Exception:
        return False


_DUMMY_HASH = None


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def create_user(name: str, email: str, password: str) -> dict:
    email = normalize_email(email)
    if not _EMAIL_RE.match(email):
        raise ValueError("Please enter a valid email address.")
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters.")
    user_id = uuid.uuid4().hex
    conn = _conn()
    try:
        conn.execute(
            "INSERT INTO users (id, email, name, password_hash) VALUES (?, ?, ?, ?)",
            (user_id, email, name.strip(), hash_password(password)),
        )
        conn.commit()
    except sqlite3.IntegrityError:
        raise ValueError("An account with this email already exists. Try logging in.")
    finally:
        conn.close()
    return {"id": user_id, "email": email, "name": name.strip()}


def authenticate(email: str, password: str):
    global _DUMMY_HASH
    conn = _conn()
    row = conn.execute("SELECT * FROM users WHERE email = ?", (normalize_email(email),)).fetchone()
    conn.close()
    if row is None:
        # spend the same time as a real check so response time doesn't reveal which emails exist
        _DUMMY_HASH = _DUMMY_HASH or hash_password("dummy-password")
        _check_password(password, _DUMMY_HASH)
        return None
    if not _check_password(password, row["password_hash"]):
        return None
    return {"id": row["id"], "email": row["email"], "name": row["name"]}


def get_user(user_id: str):
    conn = _conn()
    row = conn.execute("SELECT id, email, name FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()
    return dict(row) if row else None
