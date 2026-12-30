"""Role-based access control (Public vs. Admin) for HydroGuard B16.

Uses pure Python stdlib HMAC-SHA256 signed session tokens with constant-time
``hmac.compare_digest`` comparisons so zero extra packages are required.

Environment variables:
- ``HYDROGUARD_ADMIN_PIN``: Admin passcode (defaults to ``"B16-ADMIN"`` for local dev only).
- ``HYDROGUARD_SECRET_KEY``: Signing secret (defaults to a random runtime key per process).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import time
from typing import Optional

from fastapi import Header, HTTPException

DEFAULT_ADMIN_PIN = "B16-ADMIN"
DEFAULT_TOKEN_TTL_SECONDS = 12 * 60 * 60  # 12 hours

_RUNTIME_SECRET_KEY = secrets.token_hex(32)
logger = logging.getLogger("hydroguard.auth")


def is_using_default_pin() -> bool:
    return not os.getenv("HYDROGUARD_ADMIN_PIN", "").strip()


def get_admin_pin() -> str:
    env_pin = os.getenv("HYDROGUARD_ADMIN_PIN", "").strip()
    return env_pin if env_pin else DEFAULT_ADMIN_PIN


def get_secret_key() -> bytes:
    env_secret = os.getenv("HYDROGUARD_SECRET_KEY", "").strip()
    raw = env_secret if env_secret else _RUNTIME_SECRET_KEY
    return raw.encode("utf-8")


def log_auth_startup_notice() -> None:
    if is_using_default_pin():
        logger.warning(
            "HYDROGUARD_ADMIN_PIN is not set; using local development default '%s'. "
            "Set HYDROGUARD_ADMIN_PIN in your environment before deploying publicly.",
            DEFAULT_ADMIN_PIN,
        )
    if not os.getenv("HYDROGUARD_SECRET_KEY", "").strip():
        logger.warning(
            "HYDROGUARD_SECRET_KEY is not set; generated ephemeral runtime signing key "
            "(admin sessions reset on server restart)."
        )


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode((segment + padding).encode("ascii"))


def verify_admin_pin(pin: str) -> bool:
    if not isinstance(pin, str):
        return False
    expected = get_admin_pin().encode("utf-8")
    provided = pin.encode("utf-8")
    return hmac.compare_digest(provided, expected)


def create_admin_token(ttl_seconds: int = DEFAULT_TOKEN_TTL_SECONDS) -> str:
    now = int(time.time())
    payload = {
        "role": "ADMIN",
        "iat": now,
        "exp": now + int(ttl_seconds),
    }
    payload_bytes = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    payload_b64 = _b64url_encode(payload_bytes)
    sig = hmac.new(get_secret_key(), payload_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{payload_b64}.{_b64url_encode(sig)}"


def verify_admin_token(token: Optional[str]) -> bool:
    if not token or not isinstance(token, str):
        return False
    parts = token.strip().split(".")
    if len(parts) != 2:
        return False
    payload_b64, sig_b64 = parts
    if not payload_b64 or not sig_b64:
        return False

    expected_sig = hmac.new(
        get_secret_key(), payload_b64.encode("ascii"), hashlib.sha256
    ).digest()
    expected_sig_b64 = _b64url_encode(expected_sig)
    if not hmac.compare_digest(sig_b64.encode("ascii"), expected_sig_b64.encode("ascii")):
        return False

    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception:
        return False

    if not isinstance(payload, dict):
        return False
    if payload.get("role") != "ADMIN":
        return False
    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or exp <= time.time():
        return False
    return True


def require_admin(
    x_admin_token: Optional[str] = Header(default=None, alias="X-Admin-Token"),
) -> str:
    """FastAPI dependency rejecting unauthenticated/expired requests with HTTP 401."""
    if not verify_admin_token(x_admin_token):
        raise HTTPException(
            status_code=401,
            detail="Admin authorization required",
        )
    return "ADMIN"
