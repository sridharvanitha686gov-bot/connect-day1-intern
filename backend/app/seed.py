from sqlalchemy.orm import Session

from .auth import hash_password
from .config import DEFAULT_ADMIN_PASSWORD, DEFAULT_ADMIN_USERNAME
from .database import Base, engine
from .models import Channel, Post, User


def init_db_and_seed(db: Session) -> None:
    """Create database tables and seed default admin account and core public channels."""
    Base.metadata.create_all(bind=engine)

    admin = db.query(User).filter(User.username == DEFAULT_ADMIN_USERNAME).first()
    if not admin:
        admin = User(
            username=DEFAULT_ADMIN_USERNAME,
            password_hash=hash_password(DEFAULT_ADMIN_PASSWORD),
            full_name="System Administrator",
            department="IT & Infrastructure",
            role="admin",
            bio="Local Connect network administrator.",
            presence_status="online",
        )
        db.add(admin)
        db.flush()

    default_channels = [
        {
            "name": "general",
            "description": "Company-wide discussions, quick updates, and everyday collaboration.",
            "is_announcement": False,
        },
        {
            "name": "announcements",
            "description": "Official broadcasts, policy updates, and upcoming internal events.",
            "is_announcement": True,
        },
    ]

    created_channels = {}
    for ch_data in default_channels:
        existing = db.query(Channel).filter(Channel.name == ch_data["name"]).first()
        if not existing:
            existing = Channel(
                name=ch_data["name"],
                description=ch_data["description"],
                is_announcement=ch_data["is_announcement"],
                created_by=admin.id,
            )
            db.add(existing)
            db.flush()
        created_channels[ch_data["name"]] = existing

    # Seed a helpful welcome post if there are zero posts in the database
    if db.query(Post).count() == 0 and "announcements" in created_channels:
        welcome = Post(
            user_id=admin.id,
            channel_id=created_channels["announcements"].id,
            post_type="announcement",
            is_pinned=True,
            content=(
                "## Welcome to Connect!\n\n"
                "This workspace runs **100% locally on your LAN** with zero external internet dependencies.\n\n"
                "- Join `#general` to share updates, files, or polls\n"
                "- Open **Direct Messages** for real-time 1-on-1 or group chat\n"
                "- Update your profile & avatar from the **Profile** tab\n\n"
                "#welcome #lan #connect"
            ),
        )
        db.add(welcome)

    db.commit()
