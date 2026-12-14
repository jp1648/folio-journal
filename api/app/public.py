from pathlib import Path
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.templating import Jinja2Templates
from markdown_it import MarkdownIt
from markupsafe import Markup
from sqlalchemy import select

from .db import DB, Entry, User, settings
from .journal import stats, timeline

root = Path(__file__).parent
router = APIRouter()
templates = Jinja2Templates(directory=root / "templates")
# Raw HTML and remote images are disabled; only our guarded media URLs render images.
markdown = MarkdownIt(
    "commonmark", {"html": False, "breaks": True, "maxNesting": 16}
).disable("image")


def preview(body):
    text = "\n".join(body.split("\n")[:5])[:320]
    return text.rstrip() + "…" if text != body else text


templates.env.filters["markdown"] = lambda value: Markup(markdown.render(value))
templates.env.filters["preview"] = preview


def by_handle(db, handle):
    user = db.scalar(select(User).where(User.handle == handle.lower()))
    if user is None:
        raise HTTPException(404)
    return user


def render(request, user, entries, **extra):
    return templates.TemplateResponse(
        request=request,
        name="journal.html",
        context={
            "user": user,
            "entries": entries,
            "base": settings.public_url.rstrip("/"),
            "zone": ZoneInfo(user.timezone),
            **extra,
        },
    )


@router.get("/@{handle}")
def feed(request: Request, handle: str, db: DB, page: int = Query(1, ge=1, le=100000)):
    user = by_handle(db, handle)
    rows, more = timeline(db, user.id, page, public=True)
    return render(
        request,
        user,
        rows,
        detail=False,
        page=page,
        more=more,
        stats=stats(db, user, public=True),
    )


@router.get("/@{handle}/{eid:uuid}")
def detail(request: Request, handle: str, eid: UUID, db: DB):
    user = by_handle(db, handle)
    entry = db.scalar(
        select(Entry).where(
            Entry.id == eid, Entry.user_id == user.id, Entry.is_public.is_(True)
        )
    )
    if not entry:
        raise HTTPException(404)
    return render(request, user, [entry], detail=True)
