"""Run against an isolated, disposable Postgres schema, never the user's tables."""

import os
from uuid import uuid4

import pytest
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

load_dotenv()
db_url = make_url(os.environ["DATABASE_URL"])
schema = "test_" + uuid4().hex
os.environ["DATABASE_URL"] = db_url.update_query_dict(
    {"options": "-csearch_path=" + schema}
).render_as_string(hide_password=False)


@pytest.fixture(scope="session")
def client():
    from alembic import command
    from alembic.config import Config
    from fastapi.testclient import TestClient

    from app.main import app

    db = create_engine(db_url)
    with db.begin() as conn:
        conn.execute(text(f"CREATE SCHEMA {schema}"))
    try:
        command.upgrade(Config("alembic.ini"), "head")
        with TestClient(app) as c:
            yield c
    finally:
        with db.begin() as conn:
            conn.execute(text(f"DROP SCHEMA {schema} CASCADE"))


@pytest.fixture
def login(client, monkeypatch):
    delivered = []
    monkeypatch.setattr(
        "app.auth.send_email", lambda email, token: delivered.append(token)
    )

    def sign_in(name):
        r = client.post("/v1/auth/magic/request", json={"email": name + "@example.org"})
        assert r.status_code == 202 and delivered[-1] not in r.text
        token = {"token": delivered[-1]}
        r = client.post("/v1/auth/magic/verify", json=token)
        assert r.status_code == 200
        assert client.post("/v1/auth/magic/verify", json=token).status_code == 401
        return r.json()

    return sign_in


def bearer(tokens):
    return {"Authorization": "Bearer " + tokens["access_token"]}


@pytest.fixture
def owner(client, login):
    def create(handle):
        headers = bearer(login(handle))
        r = client.patch(
            "/v1/me",
            headers=headers,
            json={
                "handle": handle,
                "display_name": handle.title(),
                "timezone": "America/New_York",
                "reminder_time": "20:30",
            },
        )
        assert r.status_code == 200, r.text
        return headers

    return create
