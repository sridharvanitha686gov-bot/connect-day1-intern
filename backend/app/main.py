from contextlib import asynccontextmanager

import socketio
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.middleware.gzip import GZipMiddleware

from .config import ALLOW_SELF_REGISTRATION, FRONTEND_DIST_DIR, UPLOAD_DIR
from .database import SessionLocal
from .routers import admin, auth, channels, messages, posts, search, users
from .seed import init_db_and_seed
from .sockets import sio


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        path = request.url.path
        response.headers["X-Content-Type-Options"] = "nosniff"
        if path.startswith("/uploads/"):
            response.headers["Content-Security-Policy"] = "default-src 'none'; img-src 'self'; style-src 'none';"
            response.headers.setdefault("Cache-Control", "public, max-age=86400")
        elif path.startswith("/assets/"):
            response.headers.setdefault("Cache-Control", "public, max-age=31536000, immutable")
        elif not path.startswith("/socket.io/"):
            response.headers.setdefault("Cache-Control", "no-cache")
        return response


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db = SessionLocal()
    try:
        init_db_and_seed(db)
    finally:
        db.close()
    yield


api_app = FastAPI(
    title="Connect API",
    description="Self-hosted, offline-first LAN social collaboration platform",
    version="1.0.0",
    lifespan=lifespan,
)

api_app.add_middleware(GZipMiddleware, minimum_size=500)
api_app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
api_app.add_middleware(SecurityHeadersMiddleware)

api_app.include_router(auth.router)
api_app.include_router(users.router)
api_app.include_router(channels.router)
api_app.include_router(posts.router)
api_app.include_router(messages.router)
api_app.include_router(search.router)
api_app.include_router(admin.router)


@api_app.get("/api/health")
def health():
    return {
        "status": "ok",
        "app": "Connect",
        "offline_mode": True,
        "allow_registration": ALLOW_SELF_REGISTRATION,
    }


api_app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

assets_dir = FRONTEND_DIST_DIR / "assets"
if assets_dir.exists():
    api_app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")


@api_app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith(("api/", "uploads/", "socket.io/")):
        raise HTTPException(status_code=404, detail="Not found")

    if FRONTEND_DIST_DIR.exists():
        candidate = (FRONTEND_DIST_DIR / full_path).resolve()
        dist_root = FRONTEND_DIST_DIR.resolve()
        if full_path and str(candidate).startswith(str(dist_root)) and candidate.is_file():
            return FileResponse(str(candidate))
        index_file = dist_root / "index.html"
        if index_file.is_file():
            return FileResponse(str(index_file))

    return {
        "message": "Connect API is running. Build the frontend (frontend/dist) to serve the web UI here."
    }


app = socketio.ASGIApp(sio, other_asgi_app=api_app)
