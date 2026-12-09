import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent.parent  # repo root
BACKEND_DIR = Path(__file__).resolve().parent.parent     # backend/


def _resolve_writable_dir(env_var: str, default: Path, fallback_name: str) -> Path:
    candidate = Path(os.getenv(env_var, str(default)))
    try:
        candidate.mkdir(parents=True, exist_ok=True)
        return candidate
    except OSError:
        fallback = Path(os.getenv("TMPDIR", "/tmp")) / "intrasocial" / fallback_name
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback


DATA_DIR = _resolve_writable_dir("INTRASOCIAL_DATA_DIR", BASE_DIR / "data", "data")
UPLOAD_DIR = _resolve_writable_dir("INTRASOCIAL_UPLOAD_DIR", BASE_DIR / "uploads", "uploads")
FRONTEND_DIST_DIR = Path(
    os.getenv("INTRASOCIAL_FRONTEND_DIST", str(BASE_DIR / "frontend" / "dist"))
)

for _subdir in ("avatars", "posts", "documents"):
    (UPLOAD_DIR / _subdir).mkdir(parents=True, exist_ok=True)


def _load_or_create_jwt_secret() -> str:
    env_secret = os.getenv("INTRASOCIAL_JWT_SECRET")
    if env_secret:
        return env_secret
    secret_file = DATA_DIR / ".jwt_secret"
    try:
        if secret_file.exists():
            stored = secret_file.read_text(encoding="utf-8").strip()
            if stored:
                return stored
    except OSError:
        pass
    generated = secrets.token_urlsafe(48)
    try:
        secret_file.write_text(generated, encoding="utf-8")
    except OSError:
        # Serverless/read-only environments: keep an ephemeral secret for this process.
        pass
    return generated


HOST = os.getenv("INTRASOCIAL_HOST", "0.0.0.0")
PORT = int(os.getenv("INTRASOCIAL_PORT", "8000"))

DEFAULT_DB_PATH = (DATA_DIR / "intrasocial.db").as_posix()
# Use an env-provided DATABASE_URL when set (e.g. Postgres). On Vercel, prefer /tmp-backed SQLite.
DATABASE_URL = os.getenv("DATABASE_URL") or f"sqlite:///{DEFAULT_DB_PATH}"

JWT_SECRET = _load_or_create_jwt_secret()
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_MINUTES = int(os.getenv("INTRASOCIAL_JWT_EXPIRE_MINUTES", str(60 * 24 * 7)))

MAX_AVATAR_BYTES = int(os.getenv("INTRASOCIAL_MAX_AVATAR_MB", "5")) * 1024 * 1024
MAX_UPLOAD_BYTES = int(os.getenv("INTRASOCIAL_MAX_UPLOAD_MB", "25")) * 1024 * 1024
ALLOW_SELF_REGISTRATION = os.getenv("INTRASOCIAL_ALLOW_REGISTRATION", "true").lower() == "true"

DEFAULT_ADMIN_USERNAME = os.getenv("INTRASOCIAL_ADMIN_USER", "admin")
DEFAULT_ADMIN_PASSWORD = os.getenv("INTRASOCIAL_ADMIN_PASSWORD", "admin123")
