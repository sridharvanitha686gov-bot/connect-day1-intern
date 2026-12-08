import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent.parent  # d:\intern1
BACKEND_DIR = Path(__file__).resolve().parent.parent     # d:\intern1\backend
DATA_DIR = Path(os.getenv("INTRASOCIAL_DATA_DIR", str(BASE_DIR / "data")))
UPLOAD_DIR = Path(os.getenv("INTRASOCIAL_UPLOAD_DIR", str(BASE_DIR / "uploads")))
FRONTEND_DIST_DIR = Path(
    os.getenv("INTRASOCIAL_FRONTEND_DIST", str(BASE_DIR / "frontend" / "dist"))
)

DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
(UPLOAD_DIR / "avatars").mkdir(parents=True, exist_ok=True)
(UPLOAD_DIR / "posts").mkdir(parents=True, exist_ok=True)
(UPLOAD_DIR / "documents").mkdir(parents=True, exist_ok=True)


def _load_or_create_jwt_secret() -> str:
    env_secret = os.getenv("INTRASOCIAL_JWT_SECRET")
    if env_secret:
        return env_secret
    secret_file = DATA_DIR / ".jwt_secret"
    if secret_file.exists():
        stored = secret_file.read_text(encoding="utf-8").strip()
        if stored:
            return stored
    generated = secrets.token_urlsafe(48)
    secret_file.write_text(generated, encoding="utf-8")
    return generated


HOST = os.getenv("INTRASOCIAL_HOST", "0.0.0.0")
PORT = int(os.getenv("INTRASOCIAL_PORT", "8000"))

DEFAULT_DB_PATH = (DATA_DIR / "intrasocial.db").as_posix()
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH}")

JWT_SECRET = _load_or_create_jwt_secret()
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_MINUTES = int(os.getenv("INTRASOCIAL_JWT_EXPIRE_MINUTES", str(60 * 24 * 7)))

MAX_AVATAR_BYTES = int(os.getenv("INTRASOCIAL_MAX_AVATAR_MB", "5")) * 1024 * 1024
MAX_UPLOAD_BYTES = int(os.getenv("INTRASOCIAL_MAX_UPLOAD_MB", "25")) * 1024 * 1024
ALLOW_SELF_REGISTRATION = os.getenv("INTRASOCIAL_ALLOW_REGISTRATION", "true").lower() == "true"

DEFAULT_ADMIN_USERNAME = os.getenv("INTRASOCIAL_ADMIN_USER", "admin")
DEFAULT_ADMIN_PASSWORD = os.getenv("INTRASOCIAL_ADMIN_PASSWORD", "admin123")
