"""
Owner login for the inventory app.

Set OWNER_PASSWORD to turn it on. Without it the app stays open, as before,
which is handy on your own computer but should never be the case once deployed.

Tokens are signed with HMAC (standard library only, no extra packages) and last
7 days. Changing OWNER_PASSWORD logs everyone out, because the signing key is
derived from it.
"""

import base64
import hashlib
import hmac
import json
import os
import time
from collections import defaultdict, deque

from fastapi import APIRouter, HTTPException, Request

import accounts
from schemas import OwnerLogin, SignupBody

OWNER_PASSWORD = os.getenv("OWNER_PASSWORD", "")
TOKEN_DAYS = 7
_SIGNING_KEY = (
    os.getenv("OWNER_TOKEN_SECRET")
    or hashlib.sha256(f"owner:{OWNER_PASSWORD}:{os.getenv('INTEGRATION_SECRET', '')}".encode()).hexdigest()
).encode()

if not OWNER_PASSWORD:
    print("[auth] OWNER_PASSWORD is not set: the inventory app is open to anyone with its link.")

router = APIRouter(prefix="/api/auth", tags=["auth"])


def auth_enabled() -> bool:
    return bool(OWNER_PASSWORD)


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _sign(payload: str) -> str:
    return _b64(hmac.new(_SIGNING_KEY, payload.encode(), hashlib.sha256).digest())


def create_token(uid: str = "admin", role: str = "owner") -> tuple[str, int]:
    expires_at = int(time.time()) + TOKEN_DAYS * 86400
    payload = _b64(json.dumps({"exp": expires_at, "role": role, "uid": uid}).encode())
    return f"{payload}.{_sign(payload)}", expires_at


def read_token(token: str | None) -> dict | None:
    """Returns the token's contents if it is genuine and not expired, otherwise None.
    Tokens issued before accounts existed have no "uid" and count as the admin."""
    if not token or "." not in token:
        return None
    payload, signature = token.rsplit(".", 1)
    if not hmac.compare_digest(signature, _sign(payload)):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    except ValueError:
        return None
    if data.get("exp", 0) <= time.time():
        return None
    data.setdefault("uid", "admin")
    return data


def verify_token(token: str | None) -> bool:
    return read_token(token) is not None


def token_from_header(authorization: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return None


# Slow down password guessing: at most 5 attempts per minute per address
_attempts: dict[str, deque] = defaultdict(deque)


def _check_rate_limit(ip: str):
    now = time.time()
    window = _attempts[ip]
    while window and now - window[0] > 60:
        window.popleft()
    if len(window) >= 5:
        raise HTTPException(status_code=429, detail="Too many attempts. Wait a minute and try again.")
    window.append(now)


@router.get("/status")
def auth_status():
    return {"auth_required": auth_enabled(), "signup_enabled": True}


@router.post("/login")
def login(body: OwnerLogin, request: Request):
    ip = request.client.host if request.client else "unknown"

    # A customer account: email + password
    if body.email and body.email.strip():
        _check_rate_limit(ip)
        user = accounts.authenticate(body.email, body.password)
        if not user:
            raise HTTPException(status_code=401, detail="That email or password is not right.")
        token, expires_at = create_token(user["id"], "user")
        return {"token": token, "expires_at": expires_at, "user": {**user, "role": "user"}}

    # The owner (admin): password only
    if not auth_enabled():
        token, expires_at = create_token()
        return {"token": token, "expires_at": expires_at, "user": _admin_user()}
    _check_rate_limit(ip)
    if not hmac.compare_digest(body.password.encode(), OWNER_PASSWORD.encode()):
        raise HTTPException(status_code=401, detail="That password is not right.")
    token, expires_at = create_token()
    return {"token": token, "expires_at": expires_at, "user": _admin_user()}


@router.post("/signup", status_code=201)
def signup(body: SignupBody, request: Request):
    _check_rate_limit(request.client.host if request.client else "unknown")
    try:
        user = accounts.create_user(body.name, body.email, body.password)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    token, expires_at = create_token(user["id"], "user")
    return {"token": token, "expires_at": expires_at, "user": {**user, "role": "user"}}


@router.get("/me")
def me(request: Request):
    data = read_token(token_from_header(request.headers.get("authorization")))
    if data is None:
        if auth_enabled():
            raise HTTPException(status_code=401, detail="Please log in.")
        return _admin_user()
    if data["uid"] == "admin":
        return _admin_user()
    user = accounts.get_user(data["uid"])
    if not user:
        raise HTTPException(status_code=401, detail="Please log in.")
    return {**user, "role": "user"}


def _admin_user() -> dict:
    return {"id": "admin", "name": "Owner", "email": None, "role": "admin"}
