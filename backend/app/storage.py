import os
import uuid
from pathlib import Path
from typing import Iterable, Tuple

from fastapi import HTTPException, UploadFile, status

from .config import MAX_AVATAR_BYTES, MAX_UPLOAD_BYTES, UPLOAD_DIR

ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "image/webp": ".webp",
}

ALLOWED_DOCUMENT_TYPES = {
    "application/pdf": ".pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "text/plain": ".txt",
}

ALLOWED_DOC_EXTENSIONS = {".pdf", ".docx", ".txt"}
ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp"}


def _detect_magic_kind(data: bytes, ext: str) -> str | None:
    """Basic offline magic-byte sanity check for uploaded files."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "image"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image"
    if data.startswith(b"%PDF-"):
        return "document"
    # DOCX is a ZIP container starting with PK\x03\x04
    if data.startswith(b"PK\x03\x04") and ext == ".docx":
        return "document"
    if ext == ".txt":
        # Reject binary null bytes for plain text
        if b"\x00" not in data[:2048]:
            return "document"
    return None


async def save_upload_file(
    upload: UploadFile,
    category: str = "posts",
    images_only: bool = False,
) -> Tuple[str, str, str, int]:
    """
    Validate and save an uploaded file locally inside ./uploads/<subdir>/.
    Returns (relative_url_path, file_type, original_filename, byte_size).
    """
    content_type = (upload.content_type or "").lower().split(";")[0].strip()
    orig_name = os.path.basename(upload.filename or "file")
    ext = Path(orig_name).suffix.lower()

    if images_only:
        if content_type not in ALLOWED_IMAGE_TYPES and ext not in ALLOWED_IMAGE_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only PNG, JPG, GIF, or WEBP images are allowed.",
            )
        file_type = "image"
        canonical_ext = ALLOWED_IMAGE_TYPES.get(content_type, ext if ext in ALLOWED_IMAGE_EXTENSIONS else ".png")
        max_bytes = MAX_AVATAR_BYTES
        subdir = "avatars"
    else:
        if content_type in ALLOWED_IMAGE_TYPES or ext in ALLOWED_IMAGE_EXTENSIONS:
            file_type = "image"
            canonical_ext = ALLOWED_IMAGE_TYPES.get(content_type, ext if ext in ALLOWED_IMAGE_EXTENSIONS else ".png")
            subdir = "posts"
        elif content_type in ALLOWED_DOCUMENT_TYPES or ext in ALLOWED_DOC_EXTENSIONS:
            file_type = "document"
            canonical_ext = ALLOWED_DOCUMENT_TYPES.get(content_type, ext if ext in ALLOWED_DOC_EXTENSIONS else ".pdf")
            subdir = "documents"
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported file type. Allowed: PNG, JPG, GIF, WEBP, PDF, DOCX, TXT.",
            )
        max_bytes = MAX_UPLOAD_BYTES

    data = await upload.read()
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(data) > max_bytes:
        limit_mb = max_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the {limit_mb} MB size limit.",
        )

    detected = _detect_magic_kind(data, canonical_ext)
    if detected != file_type:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File contents do not match an allowed image or document format.",
        )

    if category == "avatars":
        subdir = "avatars"

    target_dir = (UPLOAD_DIR / subdir).resolve()
    target_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid.uuid4().hex}{canonical_ext}"
    dest = (target_dir / stored_name).resolve()

    if not str(dest).startswith(str(UPLOAD_DIR.resolve())):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid upload path.")

    dest.write_bytes(data)
    rel_url = f"/uploads/{subdir}/{stored_name}"
    return rel_url, file_type, orig_name, len(data)


def delete_upload_by_url(rel_url: str | None) -> bool:
    if not rel_url or not rel_url.startswith("/uploads/"):
        return False
    rel = rel_url[len("/uploads/"):].lstrip("/")
    target = (UPLOAD_DIR / rel).resolve()
    root = UPLOAD_DIR.resolve()
    if not str(target).startswith(str(root)):
        return False
    if target.is_file():
        target.unlink()
        return True
    return False


def compute_storage_stats(referenced_urls: Iterable[str]) -> dict:
    ref_set = {u for u in referenced_urls if u}
    total_bytes = 0
    total_files = 0
    by_folder = {}
    stale_files = []

    root = UPLOAD_DIR.resolve()
    for subdir in ("avatars", "posts", "documents"):
        folder = root / subdir
        folder_bytes = 0
        folder_count = 0
        if folder.exists():
            for entry in folder.iterdir():
                if entry.is_file():
                    size = entry.stat().st_size
                    rel_url = f"/uploads/{subdir}/{entry.name}"
                    total_bytes += size
                    total_files += 1
                    folder_bytes += size
                    folder_count += 1
                    if rel_url not in ref_set:
                        stale_files.append({"path": rel_url, "size_bytes": size})
        by_folder[subdir] = {"files": folder_count, "bytes": folder_bytes}

    stale_bytes = sum(item["size_bytes"] for item in stale_files)
    return {
        "total_files": total_files,
        "total_bytes": total_bytes,
        "by_folder": by_folder,
        "stale_count": len(stale_files),
        "stale_bytes": stale_bytes,
        "stale_files": stale_files,
    }
