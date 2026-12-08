from datetime import datetime, timezone
from typing import Dict, Set

import socketio

from .auth import decode_access_token
from .database import SessionLocal
from .models import GroupMember, GroupMessage, Message, User
from .serializers import serialize_group_message, serialize_message

sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins="*",
    logger=False,
    engineio_logger=False,
)

# Maps socket sid -> user_id, and user_id -> set of active socket sids
_sid_to_user: Dict[str, int] = {}
_user_sids: Dict[int, Set[str]] = {}


def get_online_user_ids() -> set[int]:
    return {uid for uid, sids in _user_sids.items() if sids}


async def broadcast_presence(user_id: int) -> None:
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            return
        online_ids = get_online_user_ids()
        if user_id in online_ids:
            status = "away" if user.presence_status == "away" else "online"
        else:
            status = "offline"
        await sio.emit(
            "presence_update",
            {
                "user_id": user_id,
                "presence": status,
                "last_seen": user.last_seen.isoformat() if user.last_seen else None,
            },
        )
    finally:
        db.close()


@sio.event
async def connect(sid, environ, auth):
    token = None
    if isinstance(auth, dict):
        token = auth.get("token")
    if not token:
        query_string = environ.get("QUERY_STRING", "")
        for part in query_string.split("&"):
            if part.startswith("token="):
                token = part.split("=", 1)[1]
                break

    if not token:
        return False

    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        return False

    try:
        user_id = int(payload["sub"])
    except (TypeError, ValueError):
        return False

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id, User.is_active == True).first()  # noqa: E712
        if not user:
            return False
        user.last_seen = datetime.now(timezone.utc)
        db.commit()
        group_ids = [
            gm.group_id
            for gm in db.query(GroupMember).filter(GroupMember.user_id == user_id).all()
        ]
    finally:
        db.close()

    _sid_to_user[sid] = user_id
    _user_sids.setdefault(user_id, set()).add(sid)

    await sio.enter_room(sid, f"user_{user_id}")
    for gid in group_ids:
        await sio.enter_room(sid, f"group_{gid}")

    await broadcast_presence(user_id)
    return True


@sio.event
async def disconnect(sid):
    user_id = _sid_to_user.pop(sid, None)
    if user_id is None:
        return
    sids = _user_sids.get(user_id)
    if sids:
        sids.discard(sid)
        if not sids:
            _user_sids.pop(user_id, None)
            db = SessionLocal()
            try:
                user = db.query(User).filter(User.id == user_id).first()
                if user:
                    user.last_seen = datetime.now(timezone.utc)
                    db.commit()
            finally:
                db.close()
            await broadcast_presence(user_id)


@sio.event
async def join_group(sid, data):
    user_id = _sid_to_user.get(sid)
    if not user_id or not isinstance(data, dict):
        return
    group_id = data.get("group_id")
    if not group_id:
        return
    db = SessionLocal()
    try:
        membership = (
            db.query(GroupMember)
            .filter(GroupMember.group_id == int(group_id), GroupMember.user_id == user_id)
            .first()
        )
        if membership:
            await sio.enter_room(sid, f"group_{int(group_id)}")
    finally:
        db.close()


@sio.event
async def send_dm(sid, data):
    sender_id = _sid_to_user.get(sid)
    if not sender_id or not isinstance(data, dict):
        return {"error": "Unauthorized"}

    receiver_id = data.get("receiver_id")
    content = (data.get("content") or "").strip()
    if not receiver_id or not content:
        return {"error": "receiver_id and content are required"}

    try:
        receiver_id = int(receiver_id)
    except (TypeError, ValueError):
        return {"error": "Invalid receiver_id"}

    db = SessionLocal()
    try:
        receiver = db.query(User).filter(User.id == receiver_id, User.is_active == True).first()  # noqa: E712
        if not receiver:
            return {"error": "Recipient not found"}

        msg = Message(
            sender_id=sender_id,
            receiver_id=receiver_id,
            content=content,
            is_read=False,
        )
        db.add(msg)
        db.commit()
        db.refresh(msg)
        payload = serialize_message(msg)
    finally:
        db.close()

    await sio.emit("new_message", payload, room=f"user_{receiver_id}")
    await sio.emit("new_message", payload, room=f"user_{sender_id}")
    return {"ok": True, "message": payload}


@sio.event
async def send_group_message(sid, data):
    sender_id = _sid_to_user.get(sid)
    if not sender_id or not isinstance(data, dict):
        return {"error": "Unauthorized"}

    group_id = data.get("group_id")
    content = (data.get("content") or "").strip()
    if not group_id or not content:
        return {"error": "group_id and content are required"}

    try:
        group_id = int(group_id)
    except (TypeError, ValueError):
        return {"error": "Invalid group_id"}

    db = SessionLocal()
    try:
        member = (
            db.query(GroupMember)
            .filter(GroupMember.group_id == group_id, GroupMember.user_id == sender_id)
            .first()
        )
        if not member:
            return {"error": "Not a member of this group"}

        msg = GroupMessage(group_id=group_id, sender_id=sender_id, content=content)
        db.add(msg)
        db.commit()
        db.refresh(msg)
        payload = serialize_group_message(msg, get_online_user_ids())
    finally:
        db.close()

    await sio.emit("new_group_message", payload, room=f"group_{group_id}")
    return {"ok": True, "message": payload}


@sio.event
async def typing(sid, data):
    sender_id = _sid_to_user.get(sid)
    if not sender_id or not isinstance(data, dict):
        return
    is_typing = bool(data.get("is_typing", True))
    receiver_id = data.get("receiver_id")
    group_id = data.get("group_id")
    if receiver_id:
        await sio.emit(
            "user_typing",
            {"user_id": sender_id, "receiver_id": int(receiver_id), "is_typing": is_typing},
            room=f"user_{int(receiver_id)}",
        )
    elif group_id:
        await sio.emit(
            "user_typing",
            {"user_id": sender_id, "group_id": int(group_id), "is_typing": is_typing},
            room=f"group_{int(group_id)}",
            skip_sid=sid,
        )


@sio.event
async def mark_read(sid, data):
    reader_id = _sid_to_user.get(sid)
    if not reader_id or not isinstance(data, dict):
        return
    sender_id = data.get("sender_id")
    if not sender_id:
        return
    try:
        sender_id = int(sender_id)
    except (TypeError, ValueError):
        return

    now = datetime.now(timezone.utc)
    db = SessionLocal()
    try:
        updated = (
            db.query(Message)
            .filter(
                Message.sender_id == sender_id,
                Message.receiver_id == reader_id,
                Message.is_read == False,  # noqa: E712
            )
            .all()
        )
        if not updated:
            return
        msg_ids = []
        for m in updated:
            m.is_read = True
            m.read_at = now
            msg_ids.append(m.id)
        db.commit()
    finally:
        db.close()

    await sio.emit(
        "messages_read",
        {
            "reader_id": reader_id,
            "sender_id": sender_id,
            "message_ids": msg_ids,
            "read_at": now.isoformat(),
        },
        room=f"user_{sender_id}",
    )


@sio.event
async def set_presence(sid, data):
    user_id = _sid_to_user.get(sid)
    if not user_id or not isinstance(data, dict):
        return
    status = data.get("status")
    if status not in ("online", "away"):
        return
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if user:
            user.presence_status = status
            user.last_seen = datetime.now(timezone.utc)
            db.commit()
    finally:
        db.close()
    await broadcast_presence(user_id)
