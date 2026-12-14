import hashlib
import secrets
import smtplib
import ssl
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
from functools import lru_cache
from typing import Annotated
from uuid import UUID, uuid4

import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError

from .db import DB, Identity, Login, Magic, User, settings

router = APIRouter(prefix="/v1/auth")
bearer = HTTPBearer(auto_error=False)


class Token(BaseModel):
    token: str = Field(min_length=1, max_length=10000)


class Refresh(BaseModel):
    refresh_token: str


class Address(BaseModel):
    email: EmailStr


def denied():
    return HTTPException(401, "Invalid or expired credentials")


def issue(login: Login):
    now = datetime.now(UTC)

    def sign(kind, ttl):
        return jwt.encode(
            {
                "sub": str(login.user_id),
                "sid": str(login.id),
                "kind": kind,
                "jti": str(login.refresh_id if kind == "refresh" else uuid4()),
                "iss": "folio",
                "iat": now,
                "exp": now + ttl,
            },
            settings.jwt_secret,
            algorithm="HS256",
        )

    return {
        "access_token": sign("access", timedelta(minutes=15)),
        "refresh_token": sign("refresh", timedelta(days=30)),
    }


def claims(token, kind):
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=["HS256"],
            issuer="folio",
            options={"require": ["sub", "sid", "jti", "exp", "kind"]},
        )
        if payload["kind"] != kind:
            raise denied()
        return tuple(UUID(payload[k]) for k in ("sid", "sub", "jti"))
    except (jwt.InvalidTokenError, ValueError, TypeError, AttributeError):
        raise denied()


def optional_login(
    db: DB, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
):
    if credentials:
        sid, uid, _ = claims(credentials.credentials, "access")
        login = db.get(Login, sid)
        if not login or login.user_id != uid:
            raise denied()
        return login


def require_login(login: Annotated[Login | None, Depends(optional_login)]):
    if not login:
        raise denied()
    return login


def user(db: DB, login: Annotated[Login, Depends(require_login)]):
    return db.get(User, login.user_id)


Me = Annotated[User, Depends(user)]


def authenticate(db, provider, subject):
    # Never merge providers on an unverified or reassigned email.
    uid = db.scalar(
        select(Identity.user_id).filter_by(provider=provider, subject=subject)
    )
    if uid is None:
        account = User()
        db.add(account)
        db.flush()
        uid = account.id
        db.add(Identity(provider=provider, subject=subject, user_id=uid))
    login = Login(user_id=uid)
    db.add(login)
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "Please sign in again")
    return issue(login)


@router.post("/refresh")
def refresh(body: Refresh, db: DB):
    sid, uid, jti = claims(body.refresh_token, "refresh")
    login = db.scalar(
        update(Login)
        .where(Login.id == sid, Login.user_id == uid, Login.refresh_id == jti)
        .values(refresh_id=uuid4())
        .returning(Login)
    )
    if not login:
        raise denied()
    db.commit()
    return issue(login)


@router.post("/logout", status_code=204)
def logout(db: DB, login: Annotated[Login, Depends(require_login)]):
    db.delete(login)
    db.commit()


@lru_cache
def jwks(issuer):
    path = "/auth/keys" if issuer == "https://appleid.apple.com" else "/oauth2/v3/certs"
    host = issuer if path == "/auth/keys" else "https://www.googleapis.com"
    return jwt.PyJWKClient(host + path, timeout=5)


def signing_key(issuer, token):
    return jwks(issuer).get_signing_key_from_jwt(token).key


def provider_auth(provider, issuer, audience, token, db):
    if not audience:
        raise HTTPException(503, "Provider not configured")
    try:
        data = jwt.decode(
            token,
            signing_key(issuer, token),
            algorithms=["RS256"],
            audience=audience,
            issuer=[issuer, "accounts.google.com"] if provider == "google" else issuer,
            options={"require": ["exp", "sub", "iat"]},
        )
    except (jwt.PyJWTError, ValueError, TypeError):
        raise denied()
    return authenticate(db, provider, data["sub"])


@router.post("/apple")
def apple(data: Token, db: DB):
    return provider_auth(
        "apple", "https://appleid.apple.com", settings.apple_client_id, data.token, db
    )


@router.post("/google")
def google(data: Token, db: DB):
    return provider_auth(
        "google",
        "https://accounts.google.com",
        settings.google_client_id,
        data.token,
        db,
    )


def send_email(email, token):
    msg = EmailMessage()
    msg["From"] = settings.mail_from
    msg["To"] = email
    msg["Subject"] = "Sign in to Folio"
    link = f"foliojournal://signin?token={token}"
    msg.set_content(
        f"Open Folio on your phone: {link}\nOr paste this code into Folio: {token}\nExpires in 15 minutes."
    )
    msg.add_alternative(
        f'<p><a href="{link}">Sign in to Folio</a></p><p>Or paste this code into the app within 15 minutes:</p><p>{token}</p>',
        subtype="html",
    )
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
        if settings.smtp_tls:
            server.starttls(context=ssl.create_default_context())
        if settings.smtp_user:
            server.login(settings.smtp_user, settings.smtp_password)
        server.send_message(msg)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


@router.post("/magic/request", status_code=202)
def request_link(data: Address, db: DB):
    email = data.email.lower()
    now = datetime.now(UTC)
    db.execute(delete(Magic).where(Magic.expires <= now))
    if db.scalar(select(func.count()).select_from(Magic).filter_by(email=email)) >= 3:
        raise HTTPException(429, "Check your email or try again in 15 minutes")
    token = secrets.token_urlsafe(32)
    db.add(
        Magic(email=email, digest=digest(token), expires=now + timedelta(minutes=15))
    )
    try:
        send_email(email, token)
    except (OSError, smtplib.SMTPException):
        raise HTTPException(503, "Could not send sign-in email")
    db.commit()
    return {"sent": True}


@router.post("/magic/verify")
def verify(data: Token, db: DB):
    email = db.scalar(
        delete(Magic)
        .where(Magic.digest == digest(data.token), Magic.expires > datetime.now(UTC))
        .returning(Magic.email)
    )
    if not email:
        raise denied()
    db.execute(delete(Magic).where(Magic.email == email))
    return authenticate(db, "email", email)
