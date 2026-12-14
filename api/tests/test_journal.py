from datetime import UTC, datetime, timedelta
from io import BytesIO

import jwt
import pytest
from conftest import bearer
from cryptography.hazmat.primitives.asymmetric import rsa
from PIL import Image


def test_token_types_rotation_logout(client, login):
    tokens = login("writer")
    r = {"refresh_token": tokens["refresh_token"]}
    assert client.get("/v1/me").status_code == 401
    assert (
        client.get(
            "/v1/me", headers={"Authorization": "Bearer " + r["refresh_token"]}
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/v1/auth/refresh", json={"refresh_token": tokens["access_token"]}
        ).status_code
        == 401
    )
    new = client.post("/v1/auth/refresh", json=r).json()
    assert client.post("/v1/auth/refresh", json=r).status_code == 401
    assert client.get("/v1/me", headers=bearer(new)).status_code == 200
    assert client.post("/v1/auth/logout", headers=bearer(new)).status_code == 204
    assert client.get("/v1/me", headers=bearer(new)).status_code == 401
    assert (
        client.post(
            "/v1/auth/refresh", json={"refresh_token": new["refresh_token"]}
        ).status_code
        == 401
    )


@pytest.mark.parametrize(
    "provider,issuer",
    [("google", "https://accounts.google.com"), ("apple", "https://appleid.apple.com")],
)
def test_provider_signature_and_claims(client, monkeypatch, provider, issuer):
    from app.auth import settings

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    monkeypatch.setattr(settings, provider + "_client_id", "app-id")
    monkeypatch.setattr("app.auth.signing_key", lambda *args: key.public_key())

    def submit(**override):
        claims = {
            "iss": issuer,
            "aud": "app-id",
            "sub": "123",
            "iat": datetime.now(UTC),
            "exp": datetime.now(UTC) + timedelta(minutes=2),
        }
        token = jwt.encode(claims | override, key, algorithm="RS256")
        return client.post("/v1/auth/" + provider, json={"token": token})

    assert submit(aud="other").status_code == 401
    assert submit(iss="other").status_code == 401
    assert submit(exp=1).status_code == 401
    if provider == "google":
        assert submit(iss="accounts.google.com").status_code == 200
    assert submit().status_code == 200
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    monkeypatch.setattr("app.auth.signing_key", lambda *args: other.public_key())
    assert submit().status_code == 401


def test_handle_and_account(client, owner, login):
    a = owner("unique")
    b = bearer(login("another"))
    assert (
        client.patch(
            "/v1/me", headers=b, json={"handle": "UNIQUE", "display_name": "B"}
        ).status_code
        == 409
    )
    assert (
        client.patch("/v1/me", headers=a, json={"timezone": "Mars"}).status_code == 422
    )
    assert client.delete("/v1/me", headers=a).status_code == 204
    assert client.get("/v1/me", headers=a).status_code == 401
    assert client.get("/@unique").status_code == 404


def test_access_boundaries(client, owner):
    a, b = owner("alix"), owner("sam")
    entry = client.post(
        "/v1/entries", headers=a, json={"title": "Secret", "body": "Invisible"}
    ).json()
    assert entry["is_public"] is False
    url = "/v1/entries/" + entry["id"]
    for method in ("get", "patch", "delete"):
        assert (
            client.request(
                method,
                url,
                headers=b,
                **({"json": {"is_public": True}} if method == "patch" else {}),
            ).status_code
            == 404
        )
    assert client.get("/v1/entries", headers=b).json()["items"] == []
    assert client.get("/v1/me", headers=a).json()["streak"] == 1
    assert client.get(url, headers=a).json()["body"] == "Invisible"
    assert client.delete(url, headers=a).status_code == 204
    assert client.get(url, headers=a).status_code == 404


def test_public_flip_pagination_and_html(client, owner):
    a = owner("river")
    owner("hill")

    def create(title, public=False):
        return client.post(
            "/v1/entries",
            headers=a,
            json={
                "title": title,
                "body": "**Hello** <script>bad()</script>",
                "is_public": public,
            },
        ).json()["id"]

    eid = create("Hidden words")
    path = "/@river/" + eid
    assert client.get(path, headers=a).status_code == 404
    assert "Hidden words" not in client.get("/@river").text
    assert "0-day streak" in client.get("/@river").text
    assert client.patch(
        "/v1/entries/" + eid, headers=a, json={"is_public": True}
    ).is_success
    assert client.get("/@hill/" + eid).status_code == 404
    html = client.get(path).text
    assert (
        "Hidden words" in html
        and "og:title" in html
        and "<strong>Hello</strong>" in html
    )
    assert "<script>bad()" not in html
    for i in range(10):
        create("Note " + str(i), True)
    assert "Hidden words" not in client.get("/@river").text
    assert "Hidden words" in client.get("/@river?page=2").text
    client.patch("/v1/entries/" + eid, headers=a, json={"is_public": False})
    assert client.get(path).status_code == 404
    assert "Hidden words" not in client.get("/@river?page=2").text


def test_private_photo_even_after_unpublishing(client, owner, monkeypatch):
    a, b = owner("sora"), owner("kai")
    image = BytesIO()
    Image.new("RGB", (4, 4)).save(image, "JPEG")
    objects = {}

    class Bucket:
        def generate_presigned_url(self, *args, **kwargs):
            objects[kwargs["Params"]["Key"]] = image.getvalue()
            return "https://storage.test/upload"

        def get_object(self, Bucket, Key):
            return {"Body": BytesIO(objects[Key]), "ContentLength": len(objects[Key])}

        def put_object(self, Bucket, Key, Body, **kwargs):
            objects[Key] = Body

        def delete_object(self, Bucket, Key):
            objects.pop(Key, None)

    monkeypatch.setattr("app.media.storage", lambda *args, **kwargs: Bucket())
    url = client.post(
        "/v1/uploads", headers=a, json={"size": len(image.getvalue())}
    ).json()["url"]
    data = {"title": "Coast", "photo_urls": [url]}
    assert client.post("/v1/entries", headers=b, json=data).status_code == 422
    eid = client.post("/v1/entries", headers=a, json=data).json()["id"]
    assert client.get(url, headers=a).status_code == 200
    assert client.get(url, headers=b).status_code == 404
    assert client.get(url).status_code == 404
    for flag, status in [(True, 200), (False, 404)]:
        client.patch("/v1/entries/" + eid, headers=a, json={"is_public": flag})
        assert client.get(url).status_code == status


def test_streak_across_dst():
    from app.journal import count_days

    now = datetime(2026, 3, 10, 3, tzinfo=UTC)
    days = [datetime(2026, 3, i, 5, tzinfo=UTC) for i in (7, 8, 9)]
    assert count_days(days + [days[-1]], "America/New_York", now) == (3, True)
    assert count_days(days, "UTC", now) == (3, False)
    assert count_days(days[:-1], "UTC", now) == (0, False)


def test_expired_link_is_rejected(client):
    from sqlalchemy.orm import Session

    from app.auth import digest
    from app.db import Magic, engine

    with Session(engine) as db:
        db.add(
            Magic(
                email="expired@example.org",
                digest=digest("old"),
                expires=datetime.now(UTC) - timedelta(seconds=1),
            )
        )
        db.commit()
    assert (
        client.post("/v1/auth/magic/verify", json={"token": "old"}).status_code == 401
    )


def test_journal_preserves_markdown_indentation(client, owner):
    headers = owner("poems")
    body = "    print(42)\n\nA small code block."
    entry = client.post(
        "/v1/entries", headers=headers, json={"body": body, "is_public": True}
    ).json()
    assert entry["body"] == body
    assert "<pre><code>print(42)" in client.get("/@poems").text


def test_static_public_profile_cannot_leak_secrets(client, owner):
    headers = owner("garden")
    secret = client.post(
        "/v1/entries", headers=headers, json={"body": "secret garden"}
    ).json()
    entry = client.post(
        "/v1/entries",
        headers=headers,
        json={"body": "word " * 100 + "last word", "is_public": True},
    ).json()
    page = client.get("/@garden")
    assert page.headers["cache-control"] == "private, no-store"
    assert "noindex" in page.headers["x-robots-tag"]
    assert "secret garden" not in page.text and secret["id"] not in page.text
    assert "Show more" in page.text and "last word" not in page.text
    assert "last word" in client.get("/@garden/" + entry["id"]).text
    assert client.delete("/v1/me", headers=headers).status_code == 204
    assert client.get("/@garden/" + entry["id"]).status_code == 404
