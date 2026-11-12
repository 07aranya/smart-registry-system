"""Local Ed25519 signing demo. The private key stays in an ignored local folder."""

import base64
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey


KEY_DIR = Path(__file__).resolve().parent / ".keys"
PRIVATE_KEY_PATH = KEY_DIR / "registry_ed25519_private.pem"


def load_or_create_private_key():
    KEY_DIR.mkdir(exist_ok=True)
    if PRIVATE_KEY_PATH.exists():
        return serialization.load_pem_private_key(PRIVATE_KEY_PATH.read_bytes(), password=None)
    private_key = Ed25519PrivateKey.generate()
    PRIVATE_KEY_PATH.write_bytes(private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ))
    return private_key


def public_key_pem(private_key):
    return private_key.public_key().public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode("ascii")


def sign_hash(payload_hash):
    key = load_or_create_private_key()
    signature = key.sign(payload_hash.encode("ascii"))
    return public_key_pem(key), base64.b64encode(signature).decode("ascii")


def verify_signature(payload_hash, public_pem, signature_b64):
    from cryptography.exceptions import InvalidSignature

    try:
        public_key = serialization.load_pem_public_key(public_pem.encode("ascii"))
        signature = base64.b64decode(signature_b64, validate=True)
        public_key.verify(signature, payload_hash.encode("ascii"))
        return True
    except (ValueError, TypeError, InvalidSignature):
        return False
