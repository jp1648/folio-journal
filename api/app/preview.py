"""Read-only Vercel demo. Only the fictional, public portion of seed.py is served."""

import os
import secrets
from datetime import UTC, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import NAMESPACE_URL, uuid5

from fastapi import FastAPI, Response
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session


def install(app: FastAPI):
    # Set isolated configuration before importing any database-backed modules.
    # No real journal, object store, credentials or writes are used on Vercel.
    app.state.fixture_dir = TemporaryDirectory(prefix="folio-")
    os.environ["DATABASE_URL"] = f"sqlite:///{app.state.fixture_dir.name}/demo.db"
    os.environ["JWT_SECRET"] = secrets.token_hex(32)
    deployment = os.environ.get("VERCEL_URL")
    branch = os.environ.get("VERCEL_BRANCH_URL")
    hosts = {
        host for host in (deployment, branch) if host and host.endswith(".vercel.app")
    }
    hosts.discard(os.environ.get("VERCEL_PROJECT_PRODUCTION_URL"))
    os.environ["PUBLIC_URL"] = "https://" + (
        branch if branch in hosts else deployment or "invalid.local"
    )

    from app.db import Entry, Photo, User, engine
    from seed import posts

    # Only Vercel Authentication-protected deployment and branch URLs are valid.
    @app.middleware("http")
    async def restrict_hosts(request, call_next):
        if request.url.hostname not in hosts:
            return Response(status_code=404)
        return await call_next(request)

    photos = Path(__file__).resolve().parents[1] / "seed_photos"

    def image(prefix):
        return "/media/" + next(photos.glob(prefix + "*.jpg")).name

    for table in (User.__table__, Entry.__table__, Photo.__table__):
        table.create(engine)
    with Session(engine) as db:
        user = User(
            handle="maya",
            display_name="Maya Ellis",
            timezone="Europe/Rome",
            avatar_url=image("149479"),
            banner_url=image("147007"),
            bio="Photographer and occasional train traveler. Notes from the road and the days in between.",
        )
        db.add(user)
        db.flush()
        now = datetime.now(UTC)
        for index, (title, body, images) in enumerate(posts):
            stamp = now - timedelta(days=index if index < 7 else index + 2)
            db.add(
                Entry(
                    id=uuid5(NAMESPACE_URL, "folio:maya:" + title),
                    user_id=user.id,
                    title=title,
                    body=body,
                    is_public=True,
                    created_at=stamp,
                    updated_at=stamp,
                    photos=[
                        Photo(url=image(prefix), position=i)
                        for i, prefix in enumerate(images)
                    ],
                )
            )
        db.commit()

    app.mount("/media", StaticFiles(directory=photos))

    @app.get("/")
    def home():
        return RedirectResponse("/@maya")
