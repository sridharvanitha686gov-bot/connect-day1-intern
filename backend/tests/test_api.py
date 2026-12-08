import io
import json
import os
import shutil
import tempfile

import pytest
from fastapi.testclient import TestClient

_TEST_ROOT = tempfile.mkdtemp(prefix="intrasocial_test_")
os.environ["INTRASOCIAL_DATA_DIR"] = os.path.join(_TEST_ROOT, "data")
os.environ["INTRASOCIAL_UPLOAD_DIR"] = os.path.join(_TEST_ROOT, "uploads")
os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(_TEST_ROOT, 'data', 'test.db')}"

from app.main import api_app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(api_app) as c:
        yield c
    shutil.rmtree(_TEST_ROOT, ignore_errors=True)


def _auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_health_and_seeded_admin(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["offline_mode"] is True

    login = client.post("/api/auth/login", json={"username": "admin", "password": "admin123"})
    assert login.status_code == 200
    data = login.json()
    assert data["user"]["role"] == "admin"
    token = data["access_token"]

    channels = client.get("/api/channels", headers=_auth_headers(token)).json()
    names = {c["name"] for c in channels}
    assert {"general", "announcements"}.issubset(names)


def test_registration_profile_and_avatar(client: TestClient):
    reg = client.post(
        "/api/auth/register",
        json={
            "username": "alice",
            "password": "password123",
            "full_name": "Alice Mercer",
            "department": "Engineering",
            "bio": "Systems engineer",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    assert reg.json()["user"]["role"] == "member"

    # Update profile
    upd = client.patch(
        "/api/users/me",
        json={"bio": "Principal LAN Architect", "presence_status": "away"},
        headers=_auth_headers(token),
    )
    assert upd.status_code == 200
    assert upd.json()["bio"] == "Principal LAN Architect"

    # Upload valid PNG avatar
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    av = client.post(
        "/api/users/me/avatar",
        files={"file": ("avatar.png", io.BytesIO(png_bytes), "image/png")},
        headers=_auth_headers(token),
    )
    assert av.status_code == 200
    assert av.json()["avatar_path"].startswith("/uploads/avatars/")


def test_posts_attachments_likes_comments_polls_events(client: TestClient):
    admin_token = client.post("/api/auth/login", json={"username": "admin", "password": "admin123"}).json()["access_token"]
    alice_token = client.post("/api/auth/login", json={"username": "alice", "password": "password123"}).json()["access_token"]

    # Admin creates a new channel
    ch_res = client.post(
        "/api/channels",
        json={"name": "engineering", "description": "Tech talk"},
        headers=_auth_headers(admin_token),
    )
    assert ch_res.status_code == 201
    eng_id = ch_res.json()["id"]

    # Member cannot create channel
    forbidden = client.post(
        "/api/channels",
        json={"name": "secret", "description": "Nope"},
        headers=_auth_headers(alice_token),
    )
    assert forbidden.status_code == 403

    # Alice creates post with PDF attachment and #hashtag
    pdf_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"
    post_res = client.post(
        "/api/posts",
        data={"channel_id": str(eng_id), "content": "Architecture spec attached #architecture @admin"},
        files={"file": ("spec.pdf", io.BytesIO(pdf_bytes), "application/pdf")},
        headers=_auth_headers(alice_token),
    )
    assert post_res.status_code == 201
    post = post_res.json()
    assert post["attachment_type"] == "document"
    assert "architecture" in post["hashtags"]
    assert "admin" in post["mentions"]

    # Invalid executable upload must fail validation
    bad_res = client.post(
        "/api/posts",
        data={"channel_id": str(eng_id), "content": "Bad file"},
        files={"file": ("evil.exe", io.BytesIO(b"MZ\x90\x00"), "application/octet-stream")},
        headers=_auth_headers(alice_token),
    )
    assert bad_res.status_code == 400

    # Like and comment
    like_res = client.post(
        f"/api/posts/{post['id']}/like",
        json={"reaction": "celebrate"},
        headers=_auth_headers(admin_token),
    )
    assert like_res.status_code == 200
    assert like_res.json()["like_count"] == 1

    cmt_res = client.post(
        f"/api/posts/{post['id']}/comments",
        json={"content": "Great writeup!"},
        headers=_auth_headers(admin_token),
    )
    assert cmt_res.status_code == 201

    # Poll post
    poll_res = client.post(
        "/api/posts",
        data={
            "channel_id": str(eng_id),
            "content": "Vote on lunch!",
            "poll_question": "Lunch option?",
            "poll_options": json.dumps(["Tacos", "Ramen"]),
        },
        headers=_auth_headers(alice_token),
    )
    assert poll_res.status_code == 201
    poll_post = poll_res.json()
    opt_id = poll_post["poll"]["options"][0]["id"]
    vote_res = client.post(
        f"/api/posts/{poll_post['id']}/poll/vote",
        json={"option_id": opt_id},
        headers=_auth_headers(admin_token),
    )
    assert vote_res.status_code == 200
    assert vote_res.json()["total_votes"] == 1

    # Event + RSVP
    event_res = client.post(
        "/api/posts",
        data={
            "channel_id": str(eng_id),
            "content": "Quarterly LAN hackathon",
            "post_type": "event",
            "event_title": "LAN Hackathon",
            "event_date": "2026-12-20 10:00",
            "event_location": "Room 4B",
        },
        headers=_auth_headers(admin_token),
    )
    assert event_res.status_code == 201
    ev_id = event_res.json()["id"]
    rsvp_res = client.post(
        f"/api/posts/{ev_id}/rsvp",
        json={"status": "going"},
        headers=_auth_headers(alice_token),
    )
    assert rsvp_res.status_code == 200
    assert rsvp_res.json()["counts"]["going"] == 1


def test_dm_group_search_and_admin_csv(client: TestClient):
    admin_login = client.post("/api/auth/login", json={"username": "admin", "password": "admin123"}).json()
    alice_login = client.post("/api/auth/login", json={"username": "alice", "password": "password123"}).json()
    admin_token = admin_login["access_token"]
    alice_token = alice_login["access_token"]
    alice_id = alice_login["user"]["id"]
    admin_id = admin_login["user"]["id"]

    # DM REST flow
    dm = client.post(
        f"/api/messages/{alice_id}",
        json={"content": "Hey Alice, welcome to IntraSocial!"},
        headers=_auth_headers(admin_token),
    )
    assert dm.status_code == 201

    hist = client.get(f"/api/messages/{admin_id}", headers=_auth_headers(alice_token))
    assert hist.status_code == 200
    assert len(hist.json()) == 1

    read = client.post(f"/api/messages/{admin_id}/read", headers=_auth_headers(alice_token))
    assert read.status_code == 200
    assert read.json()["marked"] == 1

    # Group chat
    grp = client.post(
        "/api/messages/groups",
        json={"name": "Infra Crew", "description": "LAN ops", "member_ids": [alice_id]},
        headers=_auth_headers(admin_token),
    )
    assert grp.status_code == 201
    gid = grp.json()["id"]
    gmsg = client.post(
        f"/api/messages/groups/{gid}",
        json={"content": "All systems operational."},
        headers=_auth_headers(alice_token),
    )
    assert gmsg.status_code == 201

    # Search
    srch = client.get("/api/search?q=architecture", headers=_auth_headers(alice_token))
    assert srch.status_code == 200
    assert len(srch.json()["posts"]) >= 1

    # Admin bulk CSV import
    csv_data = "username,full_name,department,role,password\nbob,Bob Vance,Sales,member,Secret123\n"
    imp = client.post(
        "/api/admin/users/import-csv",
        files={"file": ("users.csv", io.BytesIO(csv_data.encode("utf-8")), "text/csv")},
        headers=_auth_headers(admin_token),
    )
    assert imp.status_code == 200
    assert imp.json()["created_count"] == 1

    # Admin storage metrics & cleanup
    st = client.get("/api/admin/storage", headers=_auth_headers(admin_token))
    assert st.status_code == 200
    assert st.json()["total_files"] >= 2
    cln = client.post("/api/admin/storage/cleanup", headers=_auth_headers(admin_token))
    assert cln.status_code == 200
