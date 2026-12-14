from functools import lru_cache
from io import BytesIO
from typing import Annotated
from uuid import UUID

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, Depends, HTTPException, Response
from PIL import Image, ImageOps
from pydantic import BaseModel, Field
from sqlalchemy import select

from .auth import Me, optional_login
from .db import DB, Entry, Login, Photo, Upload, User, settings

router = APIRouter()
bucket = settings.s3_bucket


@lru_cache
def storage(signer=False):
    endpoint = (settings.s3_upload_endpoint if signer else None) or settings.s3_endpoint
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        region_name=settings.s3_region,
        aws_access_key_id=settings.s3_key,
        aws_secret_access_key=settings.s3_secret,
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            request_checksum_calculation="when_required",
        ),
    )


class Intent(BaseModel):
    size: int = Field(gt=0, le=10_000_000)


@router.post("/v1/uploads")
def presign(data: Intent, me: Me, db: DB):
    upload = Upload(user_id=me.id, size=data.size)
    db.add(upload)
    db.flush()
    url = storage(True).generate_presigned_url(
        "put_object",
        Params={
            "Bucket": bucket,
            "Key": f"incoming/{upload.id}",
            "ContentType": "image/jpeg",
            "ContentLength": data.size,
        },
        ExpiresIn=300,
    )
    db.commit()
    return {"upload_url": url, "url": f"/media/{upload.id}"}


def attach(db, me, url):
    # A staged object can be attached only once. Never serve the mutable PUT target.
    try:
        uid = UUID(url.removeprefix("/media/"))
    except ValueError:
        raise HTTPException(422, "Invalid photo URL")
    upload = db.scalar(
        select(Upload).filter_by(id=uid, user_id=me.id, ready=False).with_for_update()
    )
    if not upload or url != f"/media/{uid}":
        raise HTTPException(422, "Unknown or already attached photo")
    try:
        raw = storage().get_object(Bucket=bucket, Key=f"incoming/{uid}")
        if raw["ContentLength"] != upload.size:
            raise HTTPException(422, "Incomplete upload")
        with Image.open(BytesIO(raw["Body"].read()), formats=["JPEG"]) as image:
            if image.width * image.height > 25_000_000:
                raise HTTPException(422, "Image resolution too large")
            image.thumbnail((2048, 2048))
            out = BytesIO()
            ImageOps.exif_transpose(image).convert("RGB").save(out, "JPEG", quality=88)
        storage().put_object(
            Bucket=bucket,
            Key=f"photos/{uid}",
            Body=out.getvalue(),
            ContentType="image/jpeg",
        )
    except (ValueError, OSError, Image.DecompressionBombError):
        raise HTTPException(422, "Invalid JPEG")
    except (ClientError, BotoCoreError):
        raise HTTPException(502, "Upload unavailable. Please retry.")
    upload.ready = True


def remove_objects(ids):
    for uid in ids:
        for prefix in ("incoming", "photos"):
            storage().delete_object(Bucket=bucket, Key=f"{prefix}/{uid}")


@router.get("/media/{uid}")
def photo(uid: UUID, db: DB, login: Annotated[Login | None, Depends(optional_login)]):
    upload = db.get(Upload, uid)
    if not upload or not upload.ready:
        raise HTTPException(404)
    url = f"/media/{uid}"
    owner = db.get(User, upload.user_id)
    if url not in (owner.avatar_url, owner.banner_url):
        query = (
            select(Entry.id)
            .join(Photo)
            .where(Photo.url == url, Entry.user_id == owner.id)
        )
        if not login or login.user_id != owner.id:
            query = query.where(Entry.is_public.is_(True))
        if not db.scalar(query):
            raise HTTPException(404)
    try:
        data = storage().get_object(Bucket=bucket, Key=f"photos/{uid}")
        return Response(data["Body"].read(), media_type="image/jpeg")
    except (BotoCoreError, ClientError):
        raise HTTPException(502, "Photo unavailable")
