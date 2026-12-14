"""Development data only. Run after alembic upgrade head."""

from datetime import UTC, datetime, timedelta
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import Entry, Identity, Photo, Upload, User, engine
from app.media import bucket, storage

posts = [
    (
        "Before the boats went out",
        "We made it to the lake just before seven. The water was still enough to read the names on the boats upside down. For once, I was glad we missed the last bus and stayed the night.",
        ["147077084", "147077090"],
    ),
    (
        "Things I want to remember",
        "The smell of pine needles on the trail. The sound of a bicycle freewheeling downhill. The woman at the bakery who put an extra roll in our bag because she thought we looked hungry.\n\nI keep bringing the camera on these walks, but some of the things I want to hold on to are impossible to photograph. I think that’s why I started writing them down.",
        [],
    ),
    (
        "Following the river",
        "The path on the map ended at a footbridge. On the other side we found another mile of trail and a tiny stretch of sand where we ate lunch.",
        ["147344"],
    ),
    (
        "A table by the window",
        "A cappuccino for me, a flat white for June. We drew the rest of the route on a napkin, which is now tucked into the back of my notebook.",
        ["150904"],
    ),
    (
        "The slow train",
        "Three hours, fourteen stations, and a whole chapter of my book. I could get used to this.",
        [],
    ),
    (
        "A smaller bag",
        "**Packed:** one notebook, two pens, and a very old camera.\n\n**Left behind:** my laptop.",
        [],
    ),
    (
        "An early start",
        "I’m leaving tomorrow. The alarm is set for five, but I doubt I’ll need it.",
        [],
    ),
    (
        "At the repair shop",
        "The camera is back. The shutter finally sounds like a shutter again.",
        [],
    ),
    (
        "First roll",
        "Half the frames came out blurry. My favorite one is a blur of two dogs racing down the beach.",
        [],
    ),
    (
        "Postcards",
        "Wrote a note to my grandmother today. She saves every postcard in a biscuit tin.",
        [],
    ),
    (
        "Room to write",
        "Cleared the table by the window. There’s just enough space for a book and a cup of tea.",
        [],
    ),
    ("Starting here", "One small observation a day. That’s the whole plan.", []),
]


def seed():
    with Session(engine) as db:
        if db.scalar(select(User).filter_by(handle="maya")):
            print("Skipping existing @maya")
            return
        user = User(
            display_name="Maya Ellis",
            handle="maya",
            bio="Photographer and occasional train traveler. Notes from the road and the days in between.",
            timezone="Europe/Rome",
        )
        db.add(user)
        db.flush()
        db.add(Identity(user_id=user.id, provider="email", subject="maya@example.org"))

        def photo(prefix):
            content = next(
                (Path(__file__).parent / "seed_photos").glob(prefix + "*.jpg")
            ).read_bytes()
            upload = Upload(user_id=user.id, size=len(content), ready=True)
            db.add(upload)
            db.flush()
            storage().put_object(
                Bucket=bucket,
                Key=f"photos/{upload.id}",
                Body=content,
                ContentType="image/jpeg",
            )
            return f"/media/{upload.id}"

        user.avatar_url = photo("149479")
        user.banner_url = photo("147007")
        now = datetime.now(UTC)
        for i, (title, body, pictures) in enumerate(posts):
            day = now - timedelta(days=i if i < 7 else i + 2)
            db.add(
                Entry(
                    user_id=user.id,
                    title=title,
                    body=body,
                    is_public=True,
                    created_at=day,
                    updated_at=day,
                    photos=[
                        Photo(url=photo(p), position=j) for j, p in enumerate(pictures)
                    ],
                )
            )
        db.add(
            Entry(
                user_id=user.id,
                title="For my eyes only",
                body="A private draft of my next trip.",
                created_at=now - timedelta(days=7),
            )
        )
        db.commit()
        print("Seeded /@maya")


if __name__ == "__main__":
    seed()
