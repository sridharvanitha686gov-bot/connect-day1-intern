import re
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_admin
from ..database import get_db
from ..models import Channel, Post, User
from ..serializers import serialize_channel
from ..sockets import sio

router = APIRouter(prefix="/api/channels", tags=["channels"])

CHANNEL_NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-_]{1,50}$")


class CreateChannelRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=50)
    description: str = Field(default="", max_length=300)
    is_announcement: bool = False


@router.get("")
def list_channels(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    counts = dict(
        db.query(Post.channel_id, func.count(Post.id)).group_by(Post.channel_id).all()
    )
    channels = db.query(Channel).order_by(Channel.is_announcement.desc(), Channel.name.asc()).all()
    return [serialize_channel(ch, counts.get(ch.id, 0)) for ch in channels]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_channel(
    payload: CreateChannelRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    slug = payload.name.strip().lower().lstrip("#").replace(" ", "-")
    if not CHANNEL_NAME_RE.match(slug):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Channel name must be 2-50 lowercase letters, numbers, '-' or '_'.",
        )
    if db.query(Channel).filter(Channel.name == slug).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Channel #{slug} already exists.",
        )

    channel = Channel(
        name=slug,
        description=payload.description.strip(),
        is_announcement=payload.is_announcement,
        created_by=admin_user.id,
    )
    db.add(channel)
    db.commit()
    db.refresh(channel)

    data = serialize_channel(channel, 0)
    await sio.emit("channel_created", data)
    return data


@router.delete("/{channel_id}")
async def delete_channel(
    channel_id: int,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    channel = db.query(Channel).filter(Channel.id == channel_id).first()
    if not channel:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found.")
    if channel.name in ("general", "announcements"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Default core channels (#general, #announcements) cannot be deleted.",
        )
    db.delete(channel)
    db.commit()
    await sio.emit("channel_deleted", {"id": channel_id})
    return {"message": "Channel deleted."}
