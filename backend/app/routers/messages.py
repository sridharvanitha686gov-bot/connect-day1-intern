from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import and_, case, func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from ..auth import get_current_user
from ..database import get_db
from ..models import GroupChat, GroupMember, GroupMessage, Message, User
from ..serializers import (
    serialize_group,
    serialize_group_message,
    serialize_message,
    serialize_user,
)
from ..sockets import get_online_user_ids, sio

router = APIRouter(prefix="/api/messages", tags=["messages"])


class SendMessageRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=4000)


class CreateGroupRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    description: str = Field(default="", max_length=255)
    member_ids: List[int] = Field(default_factory=list)


@router.get("/conversations")
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    users = (
        db.query(User)
        .filter(User.id != current_user.id, User.is_active == True)  # noqa: E712
        .order_by(User.full_name.asc())
        .all()
    )
    online_ids = get_online_user_ids()

    peer_expr = case(
        (Message.sender_id == current_user.id, Message.receiver_id),
        else_=Message.sender_id,
    )
    latest_rows = (
        db.query(peer_expr.label("peer_id"), func.max(Message.id).label("max_id"))
        .filter(
            or_(
                Message.sender_id == current_user.id,
                Message.receiver_id == current_user.id,
            )
        )
        .group_by(peer_expr)
        .all()
    )
    max_msg_ids = [row.max_id for row in latest_rows if row.max_id is not None]
    last_msg_by_peer: dict[int, Message] = {}
    if max_msg_ids:
        for m in db.query(Message).filter(Message.id.in_(max_msg_ids)).all():
            peer_id = m.receiver_id if m.sender_id == current_user.id else m.sender_id
            last_msg_by_peer[peer_id] = m

    unread_rows = (
        db.query(Message.sender_id, func.count(Message.id))
        .filter(
            Message.receiver_id == current_user.id,
            Message.is_read == False,  # noqa: E712
        )
        .group_by(Message.sender_id)
        .all()
    )
    unread_by_peer = dict(unread_rows)

    conversations = []
    for u in users:
        last_msg = last_msg_by_peer.get(u.id)
        conversations.append(
            {
                "user": serialize_user(u, online_ids),
                "last_message": serialize_message(last_msg) if last_msg else None,
                "unread_count": unread_by_peer.get(u.id, 0),
            }
        )

    conversations.sort(
        key=lambda c: (
            0 if c["last_message"] else 1,
            -(datetime.fromisoformat(c["last_message"]["created_at"]).timestamp())
            if c["last_message"] and c["last_message"]["created_at"]
            else 0,
            c["user"]["full_name"].lower(),
        )
    )
    return conversations


@router.get("/groups")
def list_groups(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    memberships = (
        db.query(GroupMember.group_id)
        .filter(GroupMember.user_id == current_user.id)
        .all()
    )
    group_ids = [row[0] for row in memberships]
    if not group_ids:
        return []
    groups = (
        db.query(GroupChat)
        .options(selectinload(GroupChat.members).joinedload(GroupMember.user))
        .filter(GroupChat.id.in_(group_ids))
        .order_by(GroupChat.created_at.desc())
        .all()
    )
    online_ids = get_online_user_ids()
    return [serialize_group(g, online_ids) for g in groups]


@router.post("/groups", status_code=status.HTTP_201_CREATED)
async def create_group(
    payload: CreateGroupRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    member_ids = set(payload.member_ids)
    member_ids.add(current_user.id)

    valid_users = (
        db.query(User)
        .filter(User.id.in_(member_ids), User.is_active == True)  # noqa: E712
        .all()
    )
    if len(valid_users) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A group chat requires at least 2 active members.",
        )

    group = GroupChat(
        name=payload.name.strip(),
        description=payload.description.strip(),
        created_by=current_user.id,
    )
    db.add(group)
    db.flush()

    for u in valid_users:
        db.add(GroupMember(group_id=group.id, user_id=u.id))
    db.commit()

    loaded = (
        db.query(GroupChat)
        .options(joinedload(GroupChat.members).joinedload(GroupMember.user))
        .filter(GroupChat.id == group.id)
        .first()
    )
    data = serialize_group(loaded, get_online_user_ids())
    for u in valid_users:
        await sio.emit("group_created", data, room=f"user_{u.id}")
    return data


@router.get("/groups/{group_id}")
def get_group_messages(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    member = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group_id, GroupMember.user_id == current_user.id)
        .first()
    )
    if not member:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a group member.")
    msgs = (
        db.query(GroupMessage)
        .options(joinedload(GroupMessage.sender))
        .filter(GroupMessage.group_id == group_id)
        .order_by(GroupMessage.created_at.asc())
        .limit(200)
        .all()
    )
    online_ids = get_online_user_ids()
    return [serialize_group_message(m, online_ids) for m in msgs]


@router.post("/groups/{group_id}", status_code=status.HTTP_201_CREATED)
async def post_group_message(
    group_id: int,
    payload: SendMessageRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    member = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group_id, GroupMember.user_id == current_user.id)
        .first()
    )
    if not member:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a group member.")
    msg = GroupMessage(
        group_id=group_id,
        sender_id=current_user.id,
        content=payload.content.strip(),
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)
    data = serialize_group_message(msg, get_online_user_ids())
    await sio.emit("new_group_message", data, room=f"group_{group_id}")
    return data


@router.get("/{peer_id}")
def get_dm_history(
    peer_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    peer = db.query(User).filter(User.id == peer_id).first()
    if not peer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    msgs = (
        db.query(Message)
        .filter(
            or_(
                and_(Message.sender_id == current_user.id, Message.receiver_id == peer_id),
                and_(Message.sender_id == peer_id, Message.receiver_id == current_user.id),
            )
        )
        .order_by(Message.created_at.asc())
        .limit(250)
        .all()
    )
    return [serialize_message(m) for m in msgs]


@router.post("/{peer_id}", status_code=status.HTTP_201_CREATED)
async def send_dm_rest(
    peer_id: int,
    payload: SendMessageRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    peer = db.query(User).filter(User.id == peer_id, User.is_active == True).first()  # noqa: E712
    if not peer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recipient not found.")

    msg = Message(
        sender_id=current_user.id,
        receiver_id=peer_id,
        content=payload.content.strip(),
        is_read=False,
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)
    data = serialize_message(msg)
    await sio.emit("new_message", data, room=f"user_{peer_id}")
    await sio.emit("new_message", data, room=f"user_{current_user.id}")
    return data


@router.post("/{peer_id}/read")
async def mark_dm_read(
    peer_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    unread = (
        db.query(Message)
        .filter(
            Message.sender_id == peer_id,
            Message.receiver_id == current_user.id,
            Message.is_read == False,  # noqa: E712
        )
        .all()
    )
    msg_ids = []
    for m in unread:
        m.is_read = True
        m.read_at = now
        msg_ids.append(m.id)
    if msg_ids:
        db.commit()
        await sio.emit(
            "messages_read",
            {
                "reader_id": current_user.id,
                "sender_id": peer_id,
                "message_ids": msg_ids,
                "read_at": now.isoformat(),
            },
            room=f"user_{peer_id}",
        )
    return {"marked": len(msg_ids)}
