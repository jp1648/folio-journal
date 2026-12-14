import os

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

app = FastAPI(title="Folio", docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def privacy(request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'"
    )
    return response


@app.get("/health")
def health():
    return {"ok": True}


def configure():
    if os.getenv("VERCEL") == "1":
        from app.preview import install

        install(app)
    else:
        from app import auth, journal, media

        app.include_router(auth.router)
        app.include_router(journal.router)
        app.include_router(media.router)

    from app import public

    app.mount("/static", StaticFiles(directory=public.root / "static"), name="static")
    app.include_router(public.router)


configure()
