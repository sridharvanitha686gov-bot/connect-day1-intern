import re
from typing import Optional

from .models import Channel, Comment, GroupChat, GroupMessage, Message, Post, User

HASHTAG_RE = re.compile(r"(?<!\w)#([A-Za-z0-9_]{2,40})")
MENTION_RE = re.compile(r"(?<!\w)@([A-Za-z0-9_.-]{2,40})")


def extract_hashtags(text: str) -> list[str]:
    seen = []
    for match in HASHTAG_RE.findall(text or ""):
        tag = match.lower()
        if tag not in seen:
            seen.append(tag)
    return seen


def extract_mentions(text: str) -> list[str]:
    seen = []
    for match in MENTION_RE.findall(text or ""):
        handle = match.lower()
        if handle not in seen:
            seen.append(handle)
    return seen


def serialize_user(user: User, online_user_ids: Optional[set[int]] = None) -> dict:
    is_connected = online_user_ids is not None and user.id in online_user_ids
    if is_connected:
        effective_presence = "away" if user.presence_status == "away" else "online"
    else:
        effective_presence = "offline"

    return {
        "id": user.id,
        "username": user.username,
        "full_name": user.full_name,
        "department": user.department,
        "role": user.role,
        "bio": user.bio,
        "avatar_path": user.avatar_path,
        "is_active": user.is_active,
        "presence": effective_presence,
        "presence_preference": user.presence_status,
        "last_seen": user.last_seen.isoformat() if user.last_seen else None,
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }


def serialize_channel(channel: Channel, post_count: int = 0) -> dict:
    return {
        "id": channel.id,
        "name": channel.name,
        "description": channel.description,
        "is_announcement": channel.is_announcement,
        "created_by": channel.created_by,
        "post_count": post_count,
        "created_at": channel.created_at.isoformat() if channel.created_at else None,
    }


def serialize_comment(comment: Comment, online_user_ids: Optional[set[int]] = None) -> dict:
    return {
        "id": comment.id,
        "post_id": comment.post_id,
        "user_id": comment.user_id,
        "content": comment.content,
        "created_at": comment.created_at.isoformat() if comment.created_at else None,
        "author": serialize_user(comment.author, online_user_ids) if comment.author else None,
    }


def serialize_post(
    post: Post,
    current_user_id: int,
    online_user_ids: Optional[set[int]] = None,
) -> dict:
    likes = post.likes or []
    my_like = next((lk for lk in likes if lk.user_id == current_user_id), None)

    reaction_counts: dict[str, int] = {}
    for lk in likes:
        reaction_counts[lk.reaction] = reaction_counts.get(lk.reaction, 0) + 1

    attachments = [
        {
            "id": att.id,
            "file_path": att.file_path,
            "file_type": att.file_type,
            "file_name": att.file_name,
            "file_size": att.file_size,
        }
        for att in (post.attachments or [])
    ]
    if not attachments and post.attachment_path:
        attachments = [
            {
                "id": 0,
                "file_path": post.attachment_path,
                "file_type": post.attachment_type or "document",
                "file_name": post.attachment_name or post.attachment_path.split("/")[-1],
                "file_size": 0,
            }
        ]

    poll_data = None
    if post.poll:
        total_votes = sum(len(opt.votes) for opt in post.poll.options)
        user_voted_option_ids = [
            opt.id
            for opt in post.poll.options
            if any(v.user_id == current_user_id for v in opt.votes)
        ]
        poll_data = {
            "id": post.poll.id,
            "question": post.poll.question,
            "allow_multiple": post.poll.allow_multiple,
            "total_votes": total_votes,
            "user_voted_option_ids": user_voted_option_ids,
            "options": [
                {
                    "id": opt.id,
                    "text": opt.text,
                    "votes": len(opt.votes),
                }
                for opt in post.poll.options
            ],
        }

    event_data = None
    if post.post_type == "event" or post.event_title:
        rsvps = post.rsvps or []
        my_rsvp = next((r.status for r in rsvps if r.user_id == current_user_id), None)
        event_data = {
            "title": post.event_title or "Team Event",
            "date": post.event_date,
            "location": post.event_location,
            "my_rsvp": my_rsvp,
            "counts": {
                "going": sum(1 for r in rsvps if r.status == "going"),
                "maybe": sum(1 for r in rsvps if r.status == "maybe"),
                "not_going": sum(1 for r in rsvps if r.status == "not_going"),
            },
            "attendees": [
                {
                    "user_id": r.user_id,
                    "full_name": r.user.full_name if r.user else "",
                    "username": r.user.username if r.user else "",
                    "status": r.status,
                }
                for r in rsvps
                if r.status == "going"
            ],
        }

    return {
        "id": post.id,
        "user_id": post.user_id,
        "channel_id": post.channel_id,
        "channel_name": post.channel.name if post.channel else None,
        "content": post.content,
        "attachment_path": post.attachment_path,
        "attachment_type": post.attachment_type,
        "attachment_name": post.attachment_name,
        "attachments": attachments,
        "post_type": post.post_type,
        "is_pinned": post.is_pinned,
        "hashtags": extract_hashtags(post.content),
        "mentions": extract_mentions(post.content),
        "poll": poll_data,
        "event": event_data,
        "like_count": len(likes),
        "liked_by_me": my_like is not None,
        "my_reaction": my_like.reaction if my_like else None,
        "reaction_counts": reaction_counts,
        "comment_count": len(post.comments or []),
        "comments": [serialize_comment(c, online_user_ids) for c in (post.comments or [])],
        "author": serialize_user(post.author, online_user_ids) if post.author else None,
        "created_at": post.created_at.isoformat() if post.created_at else None,
    }


def serialize_message(msg: Message) -> dict:
    return {
        "id": msg.id,
        "sender_id": msg.sender_id,
        "receiver_id": msg.receiver_id,
        "content": msg.content,
        "is_read": msg.is_read,
        "read_at": msg.read_at.isoformat() if msg.read_at else None,
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }


def serialize_group(group: GroupChat, online_user_ids: Optional[set[int]] = None) -> dict:
    return {
        "id": group.id,
        "name": group.name,
        "description": group.description,
        "created_by": group.created_by,
        "members": [
            serialize_user(m.user, online_user_ids)
            for m in (group.members or [])
            if m.user
        ],
        "created_at": group.created_at.isoformat() if group.created_at else None,
    }


def serialize_group_message(msg: GroupMessage, online_user_ids: Optional[set[int]] = None) -> dict:
    return {
        "id": msg.id,
        "group_id": msg.group_id,
        "sender_id": msg.sender_id,
        "sender": serialize_user(msg.sender, online_user_ids) if msg.sender else None,
        "content": msg.content,
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }
