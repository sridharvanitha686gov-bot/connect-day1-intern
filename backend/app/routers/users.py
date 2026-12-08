from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import User
from ..serializers import serialize_user
from ..sockets import broadcast_presence, get_online_user_ids
from ..storage import delete_upload_by_url, save_upload_file

router = APIRouter(prefix="/api/users", tags=["users"])


class UpdateProfileRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    department: Optional[str] = Field(default=None, max_length=100)
    bio: Optional[str] = Field(default=None, max_length=500)
    presence_status: Optional[str] = Field(default=None)


@router.get("")
def list_users(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    users = (
        db.query(User)
        .filter(User.is_active == True)  # noqa: E712
        .order_by(User.full_name.asc())
        .all()
    )
    online_ids = get_online_user_ids()
    return [serialize_user(u, online_ids) for u in users]


@router.get("/{user_id}")
def get_user(
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    return serialize_user(user, get_online_user_ids())


@router.patch("/me")
async def update_my_profile(
    payload: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.department is not None:
        current_user.department = payload.department.strip() or "General"
    if payload.bio is not None:
        current_user.bio = payload.bio.strip()
    presence_changed = False
    if payload.presence_status is not None:
        if payload.presence_status not in ("online", "away"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="presence_status must be 'online' or 'away'.",
            )
        current_user.presence_status = payload.presence_status
        presence_changed = True

    db.commit()
    db.refresh(current_user)
    if presence_changed:
        await broadcast_presence(current_user.id)
    return serialize_user(current_user, get_online_user_ids())


@router.post("/me/avatar")
async def upload_my_avatar(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rel_url, _, _, _ = await save_upload_file(file, category="avatars", images_only=True)
    old_avatar = current_user.avatar_path
    current_user.avatar_path = rel_url
    db.commit()
    db.refresh(current_user)

    if old_avatar and old_avatar != rel_url:
        delete_upload_by_url(old_avatar)

    return serialize_user(current_user, get_online_user_ids())
