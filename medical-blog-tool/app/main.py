from __future__ import annotations

import importlib.util
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel


BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data" / "posts"
STATIC_DIR = BASE_DIR / "static"
UPLOAD_DIR = STATIC_DIR / "uploads"
TEMPLATE_DIR = BASE_DIR / "templates"
SKILL_DIR = Path(r"C:\Users\user\.codex\skills\medical-law-compliant-korean-copy")
SCANNER_PATH = SKILL_DIR / "scripts" / "check_medical_ad_copy.py"
NOTICE_1 = "본 도구는 정보성 블로그 작성을 돕기 위한 내부 검토용 도구입니다."
NOTICE_2 = "최종 게시 전 의료광고 관련 표현을 반드시 사람이 검토해야 합니다."

DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="Medical Blog Review Tool")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
templates = Jinja2Templates(directory=TEMPLATE_DIR)


class SaveRequest(BaseModel):
    id: str | None = None
    topic: str = ""
    keywords: list[str] = []
    title: str
    body: str
    image_items: list[dict[str, str]] = []
    image_prompts: list[str] = []
    review_findings: list[dict[str, str]] = []
    human_review_required: bool
    status: str = "draft"


ALLOWED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}


def now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def load_scanner():
    spec = importlib.util.spec_from_file_location("medical_copy_scanner", SCANNER_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError("scanner load failed")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


SCANNER = load_scanner()


def scan_copy(title: str, body: str, image_prompts: list[str] | None = None) -> list[dict[str, str]]:
    review_text = "\n".join([title, body, "\n".join(image_prompts or [])])
    return SCANNER.scan(review_text)


def post_path(post_id: str) -> Path:
    safe_id = "".join(ch for ch in post_id if ch.isalnum() or ch in "-_")
    if not safe_id:
        raise HTTPException(status_code=400, detail="Invalid post id")
    return DATA_DIR / f"{safe_id}.json"


def read_posts() -> list[dict[str, Any]]:
    posts = []
    for path in sorted(DATA_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
        try:
            posts.append(json.loads(path.read_text(encoding="utf-8")))
        except json.JSONDecodeError:
            continue
    return posts


@app.post("/api/upload-images")
async def api_upload_images(files: list[UploadFile] = File(...)) -> JSONResponse:
    uploaded = []
    for file in files:
        original = Path(file.filename or "image").name
        ext = Path(original).suffix.lower()
        if ext not in ALLOWED_IMAGE_EXTENSIONS:
            raise HTTPException(status_code=400, detail=f"Unsupported image type: {original}")
        safe_name = f"{datetime.now().strftime('%Y%m%d%H%M%S')}_{uuid.uuid4().hex[:8]}{ext}"
        target = UPLOAD_DIR / safe_name
        content = await file.read()
        if len(content) > 15 * 1024 * 1024:
            raise HTTPException(status_code=400, detail=f"Image is too large: {original}")
        target.write_bytes(content)
        uploaded.append(
            {
                "src": f"/static/uploads/{safe_name}",
                "caption": Path(original).stem,
                "filename": original,
            }
        )
    return JSONResponse({"images": uploaded})


@app.get("/", response_class=HTMLResponse)
def index(request: Request) -> HTMLResponse:
    return templates.TemplateResponse(
        request,
        "index.html",
        {
            "posts": read_posts(),
            "notice_1": NOTICE_1,
            "notice_2": NOTICE_2,
        },
    )


@app.get("/posts", response_class=HTMLResponse)
def posts_page(request: Request) -> HTMLResponse:
    return templates.TemplateResponse(
        request,
        "posts.html",
        {"posts": read_posts(), "notice_1": NOTICE_1, "notice_2": NOTICE_2},
    )


@app.get("/posts/{post_id}", response_class=HTMLResponse)
def post_detail(request: Request, post_id: str) -> HTMLResponse:
    path = post_path(post_id)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Post not found")
    post = json.loads(path.read_text(encoding="utf-8"))
    return templates.TemplateResponse(
        request,
        "index.html",
        {
            "posts": read_posts(),
            "loaded_post": post,
            "notice_1": NOTICE_1,
            "notice_2": NOTICE_2,
        },
    )


@app.post("/api/review")
def api_review(req: SaveRequest) -> JSONResponse:
    image_prompts = req.image_prompts + [
        item.get("caption", "") for item in req.image_items if item.get("caption")
    ]
    findings = scan_copy(req.title, req.body, image_prompts)
    return JSONResponse({"review_findings": findings, "human_review_required": bool(findings)})


@app.post("/api/save")
def api_save(req: SaveRequest) -> JSONResponse:
    image_prompts = req.image_prompts + [
        item.get("caption", "") for item in req.image_items if item.get("caption")
    ]
    findings = scan_copy(req.title, req.body, image_prompts)
    if findings and not req.human_review_required:
        raise HTTPException(status_code=400, detail="Human review checkbox is required when findings exist.")
    post_id = req.id or uuid.uuid4().hex[:12]
    path = post_path(post_id)
    created_at = now_iso()
    if path.exists():
        existing = json.loads(path.read_text(encoding="utf-8"))
        created_at = existing.get("created_at", created_at)
    post = {
        "id": post_id,
        "created_at": created_at,
        "updated_at": now_iso(),
        "topic": req.topic,
        "keywords": req.keywords,
        "title": req.title,
        "body": req.body,
        "image_items": req.image_items,
        "image_prompts": req.image_prompts,
        "review_findings": findings,
        "human_review_required": bool(findings),
        "status": "review_required" if findings else req.status,
        "notice": [NOTICE_1, NOTICE_2],
    }
    path.write_text(json.dumps(post, ensure_ascii=False, indent=2), encoding="utf-8")
    return JSONResponse(post)
