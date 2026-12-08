import json
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload, selectinload

from ..auth import get_current_user
from ..database import get_db
from ..models import (
    Channel,
    Comment,
    EventRsvp,
    Poll,
    PollOption,
    PollVote,
    Post,
    PostAttachment,
    PostLike,
    User,
)
from ..serializers import serialize_comment, serialize_post
from ..sockets import get_online_user_ids, sio
from ..storage import delete_upload_by_url, save_upload_file

router = APIRouter(prefix="/api/posts", tags=["posts"])


class CommentRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=2000)


class LikeRequest(BaseModel):
    reaction: str = Field(default="like")


class PollVoteRequest(BaseModel):
    option_id: int


class RsvpRequest(BaseModel):
    status: str  # "going" | "maybe" | "not_going"


def _load_post_query(db: Session):
    return db.query(Post).options(
        joinedload(Post.author),
        joinedload(Post.channel),
        selectinload(Post.attachments),
        selectinload(Post.likes),
        selectinload(Post.comments).joinedload(Comment.author),
        joinedload(Post.poll).selectinload(Poll.options).selectinload(PollOption.votes),
        selectinload(Post.rsvps).joinedload(EventRsvp.user),
    )


@router.get("")
def list_posts(
    channel_id: Optional[int] = Query(default=None),
    post_type: Optional[str] = Query(default=None),
    hashtag: Optional[str] = Query(default=None),
    author_id: Optional[int] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = _load_post_query(db)
    if channel_id is not None:
        query = query.filter(Post.channel_id == channel_id)
    if post_type:
        query = query.filter(Post.post_type == post_type)
    if author_id is not None:
        query = query.filter(Post.user_id == author_id)
    if hashtag:
        clean_tag = hashtag.lstrip("#").strip()
        if clean_tag:
            query = query.filter(Post.content.ilike(f"%#{clean_tag}%"))

    posts = (
        query.order_by(Post.is_pinned.desc(), Post.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    online_ids = get_online_user_ids()
    return [serialize_post(p, current_user.id, online_ids) for p in posts]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_post(
    channel_id: int = Form(...),
    content: str = Form(...),
    post_type: str = Form("standard"),
    event_title: Optional[str] = Form(None),
    event_date: Optional[str] = Form(None),
    event_location: Optional[str] = Form(None),
    is_pinned: bool = Form(False),
    poll_question: Optional[str] = Form(None),
    poll_options: Optional[str] = Form(None),
    poll_allow_multiple: bool = Form(False),
    file: Optional[UploadFile] = File(default=None),
    files: Optional[List[UploadFile]] = File(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    channel = db.query(Channel).filter(Channel.id == channel_id).first()
    if not channel:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found.")

    clean_content = content.strip()
    if not clean_content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Post content cannot be empty.")

    if post_type not in ("standard", "announcement", "event", "poll"):
        post_type = "standard"
    if channel.is_announcement and post_type == "standard":
        post_type = "announcement"
    if is_pinned and current_user.role != "admin":
        is_pinned = False

    incoming_files: List[UploadFile] = []
    if file is not None and file.filename:
        incoming_files.append(file)
    if files:
        incoming_files.extend([f for f in files if f and f.filename])

    if len(incoming_files) > 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A maximum of 6 attachments per post is allowed.",
        )

    saved_attachments = []
    for upload in incoming_files:
        rel_url, ftype, orig_name, fsize = await save_upload_file(upload, category="posts")
        saved_attachments.append(
            {
                "file_path": rel_url,
                "file_type": ftype,
                "file_name": orig_name,
                "file_size": fsize,
            }
        )

    # Validate multi-upload: only allow multiple if they are all images
    if len(saved_attachments) > 1 and any(a["file_type"] != "image" for a in saved_attachments):
        for a in saved_attachments:
            delete_upload_by_url(a["file_path"])
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Multi-file attachments are only supported for image galleries.",
        )

    parsed_poll_options: list[str] = []
    if poll_question and poll_question.strip():
        try:
            raw_opts = json.loads(poll_options or "[]")
            parsed_poll_options = [str(o).strip() for o in raw_opts if str(o).strip()]
        except json.JSONDecodeError:
            for a in saved_attachments:
                delete_upload_by_url(a["file_path"])
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid poll_options JSON.")

        if len(parsed_poll_options) < 2 or len(parsed_poll_options) > 8:
            for a in saved_attachments:
                delete_upload_by_url(a["file_path"])
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Polls require between 2 and 8 options.",
            )
        post_type = "poll"

    first_att = saved_attachments[0] if saved_attachments else None
    post = Post(
        user_id=current_user.id,
        channel_id=channel_id,
        content=clean_content,
        attachment_path=first_att["file_path"] if first_att else None,
        attachment_type=first_att["file_type"] if first_att else None,
        attachment_name=first_att["file_name"] if first_att else None,
        post_type=post_type,
        event_title=event_title.strip() if event_title else None,
        event_date=event_date.strip() if event_date else None,
        event_location=event_location.strip() if event_location else None,
        is_pinned=is_pinned,
    )
    db.add(post)
    db.flush()

    for att in saved_attachments:
        db.add(
            PostAttachment(
                post_id=post.id,
                file_path=att["file_path"],
                file_type=att["file_type"],
                file_name=att["file_name"],
                file_size=att["file_size"],
            )
        )

    if parsed_poll_options and poll_question:
        poll = Poll(
            post_id=post.id,
            question=poll_question.strip(),
            allow_multiple=poll_allow_multiple,
        )
        db.add(poll)
        db.flush()
        for idx, opt_text in enumerate(parsed_poll_options):
            db.add(PollOption(poll_id=poll.id, text=opt_text, position=idx))

    db.commit()
    loaded = _load_post_query(db).filter(Post.id == post.id).first()
    serialized = serialize_post(loaded, current_user.id, get_online_user_ids())
    await sio.emit("new_post", serialized)
    return serialized


@router.delete("/{post_id}")
async def delete_post(
    post_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    post = _load_post_query(db).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found.")
    if post.user_id != current_user.id and current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete your own posts.",
        )

    paths_to_remove = {post.attachment_path} | {a.file_path for a in (post.attachments or [])}
    db.delete(post)
    db.commit()

    for path in paths_to_remove:
        if path:
            delete_upload_by_url(path)

    await sio.emit("post_deleted", {"post_id": post_id})
    return {"message": "Post deleted."}


@router.post("/{post_id}/like")
async def toggle_like(
    post_id: int,
    payload: LikeRequest = LikeRequest(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found.")

    reaction = payload.reaction if payload.reaction in ("like", "heart", "celebrate", "insightful") else "like"
    existing = (
        db.query(PostLike)
        .filter(PostLike.post_id == post_id, PostLike.user_id == current_user.id)
        .first()
    )

    if existing:
        if existing.reaction == reaction:
            db.delete(existing)
            liked_by_me = False
            my_reaction = None
        else:
            existing.reaction = reaction
            liked_by_me = True
            my_reaction = reaction
    else:
        db.add(PostLike(post_id=post_id, user_id=current_user.id, reaction=reaction))
        liked_by_me = True
        my_reaction = reaction

    db.commit()
    all_likes = db.query(PostLike).filter(PostLike.post_id == post_id).all()
    reaction_counts: dict[str, int] = {}
    for lk in all_likes:
        reaction_counts[lk.reaction] = reaction_counts.get(lk.reaction, 0) + 1

    await sio.emit(
        "post_liked",
        {
            "post_id": post_id,
            "like_count": len(all_likes),
            "reaction_counts": reaction_counts,
            "actor_id": current_user.id,
        },
    )
    return {
        "post_id": post_id,
        "like_count": len(all_likes),
        "liked_by_me": liked_by_me,
        "my_reaction": my_reaction,
        "reaction_counts": reaction_counts,
    }


@router.post("/{post_id}/comments", status_code=status.HTTP_201_CREATED)
async def add_comment(
    post_id: int,
    payload: CommentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found.")

    comment = Comment(
        post_id=post_id,
        user_id=current_user.id,
        content=payload.content.strip(),
    )
    db.add(comment)
    db.commit()
    db.refresh(comment)
    serialized = serialize_comment(comment, get_online_user_ids())
    await sio.emit("new_comment", serialized)
    return serialized


@router.delete("/{post_id}/comments/{comment_id}")
async def delete_comment(
    post_id: int,
    comment_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    comment = (
        db.query(Comment)
        .filter(Comment.id == comment_id, Comment.post_id == post_id)
        .first()
    )
    if not comment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comment not found.")
    if comment.user_id != current_user.id and current_user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized.")
    db.delete(comment)
    db.commit()
    await sio.emit("comment_deleted", {"post_id": post_id, "comment_id": comment_id})
    return {"message": "Comment deleted."}


@router.post("/{post_id}/poll/vote")
async def vote_poll(
    post_id: int,
    payload: PollVoteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    poll = (
        db.query(Poll)
        .options(joinedload(Poll.options).joinedload(PollOption.votes))
        .filter(Poll.post_id == post_id)
        .first()
    )
    if not poll:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Poll not found.")

    target_opt = next((o for o in poll.options if o.id == payload.option_id), None)
    if not target_opt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Poll option not found.")

    existing_same = (
        db.query(PollVote)
        .filter(PollVote.option_id == payload.option_id, PollVote.user_id == current_user.id)
        .first()
    )
    if existing_same:
        db.delete(existing_same)
    else:
        if not poll.allow_multiple:
            db.query(PollVote).filter(
                PollVote.poll_id == poll.id,
                PollVote.user_id == current_user.id,
            ).delete()
        db.add(PollVote(poll_id=poll.id, option_id=payload.option_id, user_id=current_user.id))

    db.commit()
    loaded = _load_post_query(db).filter(Post.id == post_id).first()
    serialized = serialize_post(loaded, current_user.id, get_online_user_ids())
    await sio.emit("poll_updated", {"post_id": post_id, "poll": serialized["poll"]})
    return serialized["poll"]


@router.post("/{post_id}/rsvp")
async def rsvp_event(
    post_id: int,
    payload: RsvpRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.status not in ("going", "maybe", "not_going"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="RSVP status must be 'going', 'maybe', or 'not_going'.",
        )
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post or post.post_type != "event":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found.")

    existing = (
        db.query(EventRsvp)
        .filter(EventRsvp.post_id == post_id, EventRsvp.user_id == current_user.id)
        .first()
    )
    if existing:
        existing.status = payload.status
    else:
        db.add(EventRsvp(post_id=post_id, user_id=current_user.id, status=payload.status))

    db.commit()
    loaded = _load_post_query(db).filter(Post.id == post_id).first()
    serialized = serialize_post(loaded, current_user.id, get_online_user_ids())
    await sio.emit("event_updated", {"post_id": post_id, "event": serialized["event"]})
    return serialized["event"]
