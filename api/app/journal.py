from datetime import UTC, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from . import media
from .auth import Me
from .db import DB, Entry, Identity, Magic, Photo, Upload, settings

router = APIRouter(prefix="/v1")
PAGE = 10


def count_days(stamps, timezone, now):
    zone = ZoneInfo(timezone)
    today = now.astimezone(zone).date()
    dates = {t.astimezone(zone).date() for t in stamps}
    cursor = today if today in dates else today - timedelta(days=1)
    streak = 0
    while cursor in dates:
        streak += 1
        cursor -= timedelta(days=1)
    return streak, today in dates


def stats(db, user, public=False):
    q = select(Entry.created_at).where(Entry.user_id == user.id)
    if public:
        q = q.where(Entry.is_public.is_(True))
    stamps = db.scalars(q).all()
    streak, today = count_days(stamps, user.timezone, datetime.now(UTC))
    return {"streak": streak, "wrote_today": today, "entry_count": len(stamps)}


class Changes(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Profile(Changes):
    handle: str | None = Field(default=None, pattern=r"^[a-zA-Z0-9_]{3,24}$")
    display_name: str | None = Field(default=None, min_length=1, max_length=64)
    bio: str | None = Field(default=None, max_length=280)
    timezone: str | None = None
    reminder_time: time | None = None
    avatar_url: str | None = None
    banner_url: str | None = None

    @field_validator("timezone")
    @classmethod
    def zone(cls, value):
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError, TypeError):
            raise ValueError("Invalid timezone")
        return value


@router.get("/me")
def profile(me: Me, db: DB):
    return (
        {k: getattr(me, k) for k in Profile.model_fields}
        | stats(db, me)
        | {
            "id": me.id,
            "profile_url": f"{settings.public_url}/@{me.handle}" if me.handle else None,
        }
    )


@router.patch("/me")
def change_profile(data: Profile, me: Me, db: DB):
    fields = data.model_dump(exclude_unset=True)
    for key, value in fields.items():
        if value is None and key not in ("reminder_time", "avatar_url", "banner_url"):
            raise HTTPException(422, "Missing " + key)
        if key == "handle":
            value = value.lower()
            if me.handle and me.handle != value:
                raise HTTPException(422, "Handles cannot be changed")
        if key.endswith("_url") and value and value != getattr(me, key):
            media.attach(db, me, value)
        setattr(me, key, value)
    if not me.handle or not me.display_name:
        raise HTTPException(422, "Choose a handle and a display name")
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "Handle already taken")
    return profile(me, db)


@router.delete("/me", status_code=204)
def delete_account(me: Me, db: DB):
    ids = db.scalars(select(Upload.id).filter_by(user_id=me.id)).all()
    emails = select(Identity.subject).filter_by(user_id=me.id, provider="email")
    db.execute(delete(Magic).where(Magic.email.in_(emails)))
    media.remove_objects(ids)
    db.delete(me)
    db.commit()


class Edit(Changes):
    model_config = ConfigDict(str_strip_whitespace=False)
    title: str = Field(default="", max_length=180)
    body: str = Field(default="", max_length=100000)
    is_public: bool = False
    photo_urls: list[str] = Field(default_factory=list, max_length=4)


def serialize(e):
    return {
        "id": e.id,
        "title": e.title,
        "body": e.body,
        "is_public": e.is_public,
        "created_at": e.created_at,
        "updated_at": e.updated_at,
        "photo_urls": [p.url for p in e.photos],
    }


def timeline(db, uid, page, public=False):
    q = select(Entry).filter_by(user_id=uid)
    if public:
        q = q.where(Entry.is_public.is_(True))
    rows = db.scalars(
        q.order_by(Entry.created_at.desc(), Entry.id.desc())
        .offset((page - 1) * PAGE)
        .limit(PAGE + 1)
    ).all()
    return rows[:PAGE], len(rows) > PAGE


@router.get("/entries")
def list_entries(me: Me, db: DB, page: int = Query(1, ge=1, le=100000)):
    rows, more = timeline(db, me.id, page)
    return {"items": [serialize(e) for e in rows], "has_more": more}


def owned(db, me, eid):
    e = db.scalar(select(Entry).filter_by(user_id=me.id, id=eid))
    if not e:
        raise HTTPException(404)
    return e


def save(db, me, e, fields):
    if not me.handle:
        raise HTTPException(403, "Finish setting up your profile")
    urls = fields.pop("photo_urls", None)
    for key, value in fields.items():
        setattr(e, key, value)
    if urls is not None:
        if len(set(urls)) != len(urls):
            raise HTTPException(422, "Duplicate photo")
        existing = {p.url: p for p in e.photos}
        photos = []
        for i, url in enumerate(urls):
            if url not in existing:
                media.attach(db, me, url)
            p = existing.get(url) or Photo(url=url)
            p.position = i
            photos.append(p)
        e.photos = photos
    if not (e.title.strip() or e.body.strip() or e.photos):
        raise HTTPException(422, "Write something or add a photo")
    e.updated_at = datetime.now(UTC)
    db.add(e)
    db.commit()
    return serialize(e)


@router.post("/entries", status_code=201)
def create(data: Edit, me: Me, db: DB):
    return save(db, me, Entry(user_id=me.id), data.model_dump())


@router.get("/entries/{eid}")
def read(eid: UUID, me: Me, db: DB):
    return serialize(owned(db, me, eid))


@router.patch("/entries/{eid}")
def update(eid: UUID, data: Edit, me: Me, db: DB):
    return save(db, me, owned(db, me, eid), data.model_dump(exclude_unset=True))


@router.delete("/entries/{eid}", status_code=204)
def remove(eid: UUID, me: Me, db: DB):
    db.delete(owned(db, me, eid))
    db.commit()
