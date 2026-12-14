"""Exercise a Vercel cold start without touching the Postgres engine."""

import os
import subprocess
import sys


def test_vercel_build_is_read_only_and_rejects_public_aliases():
    subprocess.run(
        [
            sys.executable,
            "-c",
            """
import re
from fastapi.testclient import TestClient
from app.main import app
with TestClient(app, base_url="https://folio-git-main-example.vercel.app") as client:
    page = client.get("/")
    assert page.status_code == 200 and page.text.count("<article") == 10
    assert "For my eyes only" not in page.text
    assert client.get("/@maya?page=2").text.count("<article") == 2
    assert client.get("/v1/me").status_code == 404
    assert client.post("/v1/entries",json={"body":"No"}).status_code == 404
    for path in set(re.findall(r'(?:href|src)="(/(?:media|static|@maya)/[^"]+)"', page.text)):
        assert client.get(path).status_code == 200, path
        assert client.get("https://folio.vercel.app" + path).status_code == 404
    assert client.get("https://folio.vercel.app/@maya").status_code == 404
    assert client.get("https://folio-123-example.vercel.app/@maya").status_code == 200
""",
        ],
        env=dict(
            os.environ,
            VERCEL="1",
            VERCEL_URL="folio-123-example.vercel.app",
            VERCEL_BRANCH_URL="folio-git-main-example.vercel.app",
            VERCEL_PROJECT_PRODUCTION_URL="folio.vercel.app",
            DATABASE_URL="not-a-real-database",
            JWT_SECRET="",
        ),
        check=True,
    )
