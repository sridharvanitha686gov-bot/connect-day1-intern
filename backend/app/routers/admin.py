import csv
import io
import re
import socket
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..auth import hash_password, require_admin
from ..config import PORT
from ..database import get_db
from ..models import Channel, Comment, Message, Post, PostAttachment, User
from ..serializers import serialize_user
from ..sockets import get_online_user_ids
from ..storage import compute_storage_stats, delete_upload_by_url

router = APIRouter(prefix="/api/admin", tags=["admin"])

USERNAME_RE = re.compile(r"^[a-zA-Z0-9_.-]{3,32}$")


class AdminCreateUserRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=32)
    password: str = Field(..., min_length=6, max_length=128)
    full_name: str = Field(..., min_length=1, max_length=120)
    department: str = Field(default="General", max_length=100)
    role: str = Field(default="member")


class AdminUpdateUserRequest(BaseModel):
    role: Optional[str] = None
    is_active: Optional[bool] = None
    department: Optional[str] = None
    full_name: Optional[str] = None


class AdminResetPasswordRequest(BaseModel):
    new_password: str = Field(..., min_length=6, max_length=128)


def _referenced_media_urls(db: Session) -> set[str]:
    urls: set[str] = set()
    for (avatar,) in db.query(User.avatar_path).filter(User.avatar_path.isnot(None)).all():
        if avatar:
            urls.add(avatar)
    for (att,) in db.query(Post.attachment_path).filter(Post.attachment_path.isnot(None)).all():
        if att:
            urls.add(att)
    for (fpath,) in db.query(PostAttachment.file_path).all():
        if fpath:
            urls.add(fpath)
    return urls


def get_lan_ips() -> list[str]:
    ips: list[str] = []
    try:
        # UDP socket probe does not send packets; identifies primary LAN interface IP
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(0.2)
        sock.connect(("10.255.255.255", 1))
        ip = sock.getsockname()[0]
        sock.close()
        if ip and not ip.startswith("127."):
            ips.append(ip)
    except Exception:
        pass
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127.") and ip not in ips:
                ips.append(ip)
    except Exception:
        pass
    return ips


@router.get("/stats")
def get_admin_stats(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    storage = compute_storage_stats(_referenced_media_urls(db))
    return {
        "users_total": db.query(User).count(),
        "users_active": db.query(User).filter(User.is_active == True).count(),  # noqa: E712
        "online_now": len(get_online_user_ids()),
        "channels_total": db.query(Channel).count(),
        "posts_total": db.query(Post).count(),
        "comments_total": db.query(Comment).count(),
        "messages_total": db.query(Message).count(),
        "storage": storage,
    }


@router.get("/network-info")
def get_network_info(admin_user: User = Depends(require_admin)):
    ips = get_lan_ips()
    return {
        "hostname": socket.gethostname(),
        "port": PORT,
        "lan_ips": ips,
        "urls": [f"http://{ip}:{PORT}" for ip in ips],
    }


@router.get("/users")
def admin_list_users(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    users = db.query(User).order_by(User.created_at.desc()).all()
    online_ids = get_online_user_ids()
    return [serialize_user(u, online_ids) for u in users]


@router.post("/users", status_code=status.HTTP_201_CREATED)
def admin_create_user(
    payload: AdminCreateUserRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    username = payload.username.strip().lower()
    if not USERNAME_RE.match(username):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid username format.",
        )
    if payload.role not in ("admin", "member"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Role must be 'admin' or 'member'.",
        )
    if db.query(User).filter(User.username == username).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username already exists.")

    user = User(
        username=username,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        department=payload.department.strip() or "General",
        role=payload.role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return serialize_user(user, get_online_user_ids())


@router.patch("/users/{user_id}")
def admin_update_user(
    user_id: int,
    payload: AdminUpdateUserRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if payload.role is not None:
        if payload.role not in ("admin", "member"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid role.")
        if user.id == admin_user.id and payload.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot demote your own administrator account.",
            )
        user.role = payload.role

    if payload.is_active is not None:
        if user.id == admin_user.id and not payload.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own account.",
            )
        user.is_active = payload.is_active

    if payload.department is not None:
        user.department = payload.department.strip() or "General"
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()

    db.commit()
    db.refresh(user)
    return serialize_user(user, get_online_user_ids())


@router.post("/users/{user_id}/reset-password")
def admin_reset_password(
    user_id: int,
    payload: AdminResetPasswordRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"message": f"Password reset for @{user.username}."}


@router.post("/users/import-csv")
async def admin_import_csv(
    file: UploadFile = File(...),
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    raw = await file.read()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="CSV must be UTF-8 encoded.")

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames or "username" not in [f.strip().lower() for f in reader.fieldnames]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CSV must include headers: username, full_name, department, role, password",
        )

    created = []
    skipped = []
    errors = []

    for row_num, raw_row in enumerate(reader, start=2):
        row = {(k or "").strip().lower(): (v or "").strip() for k, v in raw_row.items()}
        username = row.get("username", "").lower()
        full_name = row.get("full_name", "") or username
        department = row.get("department", "") or "General"
        role = row.get("role", "member").lower() or "member"
        password = row.get("password", "") or "Welcome123!"

        if not username or not USERNAME_RE.match(username):
            errors.append(f"Row {row_num}: invalid username '{username}'")
            continue
        if role not in ("admin", "member"):
            role = "member"
        if db.query(User).filter(User.username == username).first():
            skipped.append(username)
            continue

        user = User(
            username=username,
            password_hash=hash_password(password),
            full_name=full_name,
            department=department,
            role=role,
        )
        db.add(user)
        created.append(username)

    db.commit()
    return {
        "created_count": len(created),
        "created": created,
        "skipped": skipped,
        "errors": errors,
    }


@router.get("/storage")
def admin_storage_metrics(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return compute_storage_stats(_referenced_media_urls(db))


@router.post("/storage/cleanup")
def admin_storage_cleanup(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    stats = compute_storage_stats(_referenced_media_urls(db))
    removed = []
    freed_bytes = 0
    for item in stats["stale_files"]:
        if delete_upload_by_url(item["path"]):
            removed.append(item["path"])
            freed_bytes += item["size_bytes"]
    return {
        "removed_count": len(removed),
        "freed_bytes": freed_bytes,
        "removed_files": removed,
    }
