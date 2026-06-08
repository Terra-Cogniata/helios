from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates

from app.routers import geocode, solar

_BASE = Path(__file__).resolve().parent

app = FastAPI(title="Helios")
app.include_router(geocode.router)
app.include_router(solar.router)
app.mount("/static", StaticFiles(directory=_BASE / "static"), name="static")

_templates = Jinja2Templates(directory=_BASE / "templates")


@app.get("/")
async def index(request: Request):
    return _templates.TemplateResponse("index.html", {"request": request})
