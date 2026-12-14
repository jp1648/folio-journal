from datetime import datetime, time
from typing import Annotated, ClassVar
from uuid import UUID, uuid4

from fastapi import Depends
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import (
    DateTime,
    ForeignKey,
    Index,
    UniqueConstraint,
    create_engine,
    false,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str
    jwt_secret: str = Field(min_length=32)
    public_url: str = "http://localhost:8000"
    apple_client_id: str = ""
    google_client_id: str = ""
    smtp_host: str = "localhost"
    smtp_port: int = 587
    smtp_tls: bool = True
    smtp_user: str = ""
    smtp_password: str = ""
    mail_from: str = "Folio <hello@example.org>"
    s3_endpoint: str | None = None
    s3_upload_endpoint: str | None = None
    s3_region: str = "us-east-1"
    s3_bucket: str = "folio"
    s3_key: str | None = None
    s3_secret: str | None = None


settings = Settings()
engine = create_engine(settings.database_url, pool_pre_ping=True)


def database():
    with Session(engine, expire_on_commit=False) as session:
        yield session


DB = Annotated[Session, Depends(database)]


class Base(DeclarativeBase):
    type_annotation_map: ClassVar = {datetime: DateTime(timezone=True)}
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)


class User(Base):
    __tablename__ = "users"
    handle: Mapped[str | None] = mapped_column(unique=True)
    display_name: Mapped[str] = mapped_column(default="")
    bio: Mapped[str] = mapped_column(default="")
    avatar_url: Mapped[str | None]
    banner_url: Mapped[str | None]
    timezone: Mapped[str] = mapped_column(default="UTC")
    reminder_time: Mapped[time | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Owned:
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )


class Identity(Owned, Base):
    __tablename__ = "identities"
    __table_args__ = (UniqueConstraint("provider", "subject"),)
    provider: Mapped[str]
    subject: Mapped[str]


class Login(Owned, Base):
    __tablename__ = "sessions"
    refresh_id: Mapped[UUID] = mapped_column(default=uuid4)


class Magic(Base):
    __tablename__ = "magic_links"
    email: Mapped[str] = mapped_column(index=True)
    digest: Mapped[str] = mapped_column(unique=True)
    expires: Mapped[datetime]


class Entry(Owned, Base):
    __tablename__ = "entries"
    __table_args__ = (Index("timeline", "user_id", "created_at", "id"),)
    title: Mapped[str]
    body: Mapped[str]
    is_public: Mapped[bool] = mapped_column(server_default=false(), default=False)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        server_default=func.now(), onupdate=func.now()
    )
    photos: Mapped[list["Photo"]] = relationship(
        order_by="Photo.position", cascade="all, delete-orphan", lazy="selectin"
    )


class Photo(Base):
    __tablename__ = "entry_photos"
    entry_id: Mapped[UUID] = mapped_column(
        ForeignKey("entries.id", ondelete="CASCADE"), index=True
    )
    url: Mapped[str] = mapped_column(unique=True)
    position: Mapped[int]


class Upload(Owned, Base):
    __tablename__ = "uploads"
    ready: Mapped[bool] = mapped_column(default=False)
    size: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
