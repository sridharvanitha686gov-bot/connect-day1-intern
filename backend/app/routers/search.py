from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from ..auth import get_current_user
from ..database import get_db
from ..models import Channel, Comment, EventRsvp, Poll, PollOption, Post, User
from ..serializers import serialize_channel, serialize_post, serialize_user
from ..sockets import get_online_user_ids

router = APIRouter(prefix="/api/search", tags=["search"])


@router.get("")
def search_all(
    q: str = Query(..., min_length=1, max_length=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    term = q.strip()
    like_pattern = f"%{term}%"
    online_ids = get_online_user_ids()

    matched_users = (
        db.query(User)
        .filter(
            User.is_active == True,  # noqa: E712
            or_(
                User.username.ilike(like_pattern),
                User.full_name.ilike(like_pattern),
                User.department.ilike(like_pattern),
                User.bio.ilike(like_pattern),
            ),
        )
        .order_by(User.full_name.asc())
        .limit(20)
        .all()
    )

    counts = dict(
        db.query(Post.channel_id, func.count(Post.id)).group_by(Post.channel_id).all()
    )
    matched_channels = (
        db.query(Channel)
        .filter(
            or_(
                Channel.name.ilike(like_pattern),
                Channel.description.ilike(like_pattern),
            )
        )
        .order_by(Channel.name.asc())
        .limit(20)
        .all()
    )

    matched_posts = (
        db.query(Post)
        .options(
            joinedload(Post.author),
            joinedload(Post.channel),
            selectinload(Post.attachments),
            selectinload(Post.likes),
            selectinload(Post.comments).joinedload(Comment.author),
            joinedload(Post.poll).selectinload(Poll.options).selectinload(PollOption.votes),
            selectinload(Post.rsvps).joinedload(EventRsvp.user),
        )
        .filter(
            or_(
                Post.content.ilike(like_pattern),
                Post.event_title.ilike(like_pattern),
                Post.attachment_name.ilike(like_pattern),
            )
        )
        .order_by(Post.created_at.desc())
        .limit(30)
        .all()
    )

    return {
        "query": term,
        "users": [serialize_user(u, online_ids) for u in matched_users],
        "channels": [serialize_channel(ch, counts.get(ch.id, 0)) for ch in matched_channels],
        "posts": [serialize_post(p, current_user.id, online_ids) for p in matched_posts],
    }
