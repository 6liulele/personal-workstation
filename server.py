"""
个人工作站 · 本地后端（FastAPI + SQLite）

启动：在项目目录执行 python server.py（内部用 Uvicorn 启动 FastAPI）
访问：http://127.0.0.1:8000 或 http://127.0.0.1:8000/docs 查看接口文档

接口：
 GET  /api/words?bank=cet6&limit=20   取未学会的单词（默认 20 个）
 GET  /api/words/learned?bank=cet6    查看已经学会的单词
 GET  /api/model                      查看当前使用的大模型名称
 GET  /api/stats                      查看各词库的已学 / 总词数统计
 POST /api/words/learn                标记已学会 {"id": 单词编号}
 POST /api/words/unlearn              把单个单词移出已学列表 {"id": 单词编号}
 POST /api/words/reset                清空某个词库的学习记录 {"bank": "cet6"}
 POST /api/ask                        调用大模型回答问题 {"question": "问题"}
 GET  /api/news?force=1               获取近日科技热点（公开 RSS，带本地快照兜底）
"""

import email.utils
import html
import json
import os
import re
import sqlite3
import threading
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "words.db")
WORDS_JSON = os.path.join(BASE_DIR, "words.json")
CONFIG_PATH = os.path.join(BASE_DIR, "config.json")
NEWS_SNAPSHOT_PATH = os.path.join(BASE_DIR, "news.json")

HOST = "127.0.0.1"
PORT = 8000
BANKS = ("cet6", "kaoyan")
PAGE_LIMIT = 20
NEWS_CACHE_TTL = 600
NEWS_FEEDS = (
    {"name": "IT之家", "url": "https://www.ithome.com/rss/", "limit": 3},
    {"name": "量子位", "url": "https://www.qbitai.com/feed", "limit": 3},
    {"name": "InfoQ", "url": "https://www.infoq.cn/feed", "limit": 3},
    {"name": "Solidot", "url": "https://www.solidot.org/index.rss", "limit": 3},
)
NEWS_CACHE = {"items": [], "updated_at": "", "stale": False, "saved_at": 0.0}
NEWS_LOCK = threading.Lock()

DEFAULT_CONFIG = {
    "api_url": "https://cn-beijing.maas.qianwenaiapi.com/compatible-mode/v1/chat/completions",
    "api_key": "",
    "model": "qwen-plus",
}


# ---------- 数据库 ----------
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """建表；表为空时从 words.json 导入全部单词。"""
    conn = get_db()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS words (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bank TEXT NOT NULL,
            word TEXT NOT NULL,
            meaning TEXT NOT NULL,
            example TEXT NOT NULL DEFAULT '',
            example_zh TEXT NOT NULL DEFAULT '',
            learned INTEGER NOT NULL DEFAULT 0
        )
    """)
    count = conn.execute("SELECT COUNT(*) FROM words").fetchone()[0]
    if count == 0 and os.path.exists(WORDS_JSON):
        with open(WORDS_JSON, "r", encoding="utf-8") as file:
            items = json.load(file)
        conn.executemany(
            "INSERT INTO words (bank, word, meaning, example, example_zh) VALUES (:bank, :word, :meaning, :example, :example_zh)",
            items,
        )
    conn.commit()
    conn.close()


# ---------- 大模型问答 ----------
def load_config():
    config = dict(DEFAULT_CONFIG)
    if os.path.exists(CONFIG_PATH):
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as file:
                user_config = json.load(file)
            if isinstance(user_config, dict):
                config.update(user_config)
        except (OSError, json.JSONDecodeError):
            pass
    if os.environ.get("AI_API_KEY"):
        config["api_key"] = os.environ["AI_API_KEY"]
    return config


def ask_llm(question):
    config = load_config()
    api_key = str(config.get("api_key", "")).strip()
    api_url = str(config.get("api_url", "")).strip()
    model = str(config.get("model", "")).strip()
    if not api_key:
        raise ValueError("还没有配置大模型 API Key，请在 config.json 中填写 api_key。")
    if not api_url or not model:
        raise ValueError("config.json 里的 api_url 或 model 没有填写。")

    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": "你是一名耐心的大学生课程辅导助手。请用清晰易懂的中文回答：先给结论，再分点解释，必要时举例，内容尽量完整详细，除非用户明确要求简短，否则不少于 200 字。请使用纯文本回答，不要使用 Markdown 标记（不要使用 **、#、``` 等符号）。"},
            {"role": "user", "content": question},
        ],
        "temperature": 0.7,
        "max_tokens": 2000,
    }
    request = urllib.request.Request(
        api_url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + api_key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            data = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="ignore")
        try:
            message = json.loads(detail).get("error", {}).get("message", detail[:200])
        except (json.JSONDecodeError, AttributeError):
            message = detail[:200]
        raise RuntimeError("大模型接口返回错误（" + str(error.code) + "）：" + message)
    except urllib.error.URLError as error:
        raise RuntimeError("无法连接大模型接口，请检查网络或 config.json：" + str(error.reason))
    except TimeoutError:
        raise RuntimeError("大模型接口响应超时，请稍后再试。")
    except (ValueError, json.JSONDecodeError):
        raise RuntimeError("大模型接口返回的数据不是合法的 JSON。")

    try:
        answer = data["choices"][0]["message"]["content"].strip()
    except (KeyError, IndexError, TypeError, AttributeError):
        raise RuntimeError("大模型返回的数据格式不正确。")
    if not answer:
        raise RuntimeError("大模型没有返回内容，请换个问法再试。")
    return answer


# ---------- 科技热点 ----------
def clean_news_text(raw):
    """把 RSS 里的 HTML 片段压成一行纯文本。"""
    text = html.unescape(raw or "")
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def find_child_text(node, names):
    for child in node:
        if child.tag.rsplit("}", 1)[-1] in names and child.text:
            text = child.text.strip()
            if text:
                return text
    return ""


def parse_news_date(text):
    if not text:
        return ""
    parsed = None
    try:
        parsed = email.utils.parsedate_to_datetime(text)
    except (TypeError, ValueError):
        parsed = None
    if parsed is None:
        try:
            parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except (TypeError, ValueError):
            return ""
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).isoformat()


def parse_news_feed(source, raw):
    """兼容 RSS 的 item 和 Atom 的 entry，取每个来源前几条。"""
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return []
    items = []
    for node in root.iter():
        if node.tag.rsplit("}", 1)[-1] not in ("item", "entry"):
            continue
        title = clean_news_text(find_child_text(node, ("title",)))
        link = find_child_text(node, ("link",))
        if not link:
            for child in node:
                if child.tag.rsplit("}", 1)[-1] == "link" and child.attrib.get("href"):
                    link = child.attrib["href"].strip()
                    break
        if not title or not link.startswith(("http://", "https://")):
            continue
        summary = clean_news_text(find_child_text(node, ("description", "summary", "content")))
        if len(summary) > 110:
            summary = summary[:110].rstrip() + "…"
        published = parse_news_date(find_child_text(node, ("pubDate", "published", "updated")))
        items.append({
            "title": title,
            "url": link,
            "source": source["name"],
            "summary": summary,
            "published": published,
        })
        if len(items) >= source["limit"]:
            break
    return items


def fetch_news_from_feeds():
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
        "Accept": "application/rss+xml, application/xml, text/xml, */*",
    }

    def load_feed(source):
        request = urllib.request.Request(source["url"], headers=headers)
        with urllib.request.urlopen(request, timeout=12) as response:
            return parse_news_feed(source, response.read(2_000_000))

    items = []
    with ThreadPoolExecutor(max_workers=len(NEWS_FEEDS)) as pool:
        futures = [pool.submit(load_feed, source) for source in NEWS_FEEDS]
        for future in as_completed(futures):
            try:
                items.extend(future.result())
            except Exception:
                continue
    items.sort(key=lambda item: item["published"], reverse=True)
    seen = set()
    unique_items = []
    for item in items:
        if item["url"] in seen:
            continue
        seen.add(item["url"])
        unique_items.append(item)
    return unique_items


def news_payload(items, updated_at, stale):
    return {
        "items": items,
        "updated_at": updated_at,
        "stale": stale,
        "sources": sorted({item["source"] for item in items}),
    }


def save_news_snapshot(items, updated_at):
    data = news_payload(items, updated_at, False)
    temp_path = NEWS_SNAPSHOT_PATH + ".tmp"
    try:
        with open(temp_path, "w", encoding="utf-8") as file:
            json.dump(data, file, ensure_ascii=False, indent=2)
        os.replace(temp_path, NEWS_SNAPSHOT_PATH)
    except OSError:
        pass


def load_news_snapshot():
    if not os.path.exists(NEWS_SNAPSHOT_PATH):
        return None
    try:
        with open(NEWS_SNAPSHOT_PATH, "r", encoding="utf-8") as file:
            data = json.load(file)
    except (OSError, json.JSONDecodeError):
        return None
    if not isinstance(data, dict) or not isinstance(data.get("items"), list):
        return None
    return data


# ---------- FastAPI 应用与错误处理 ----------
app = FastAPI(title="个人工作站 API")


@app.middleware("http")
async def disable_stale_frontend_cache(request, call_next):
    """页面、脚本、样式和接口都不让浏览器长期缓存，避免新页面配旧 JS。"""
    response = await call_next(request)
    path = request.url.path
    if path in ("/", "/index.html") or path.startswith("/api/") or path.endswith((".css", ".js")):
        response.headers["Cache-Control"] = "no-store"
    return response


init_db()


# ---------- 接口 ----------
@app.get("/api/words")
def get_words(bank: str = "cet6", limit: int = PAGE_LIMIT):
    if bank not in BANKS:
        raise HTTPException(400, "词库参数不正确")
    limit = max(1, min(limit, 50))
    conn = get_db()
    rows = conn.execute(
        "SELECT id, bank, word, meaning, example, example_zh FROM words "
        "WHERE bank = ? AND learned = 0 ORDER BY (example = ''), id LIMIT ?",
        (bank, limit),
    ).fetchall()
    remaining = conn.execute(
        "SELECT COUNT(*) FROM words WHERE bank = ? AND learned = 0", (bank,)
    ).fetchone()[0]
    random_row = conn.execute(
        "SELECT word, meaning, example, example_zh FROM words WHERE bank = ? AND example != '' ORDER BY RANDOM() LIMIT 1",
        (bank,),
    ).fetchone()
    conn.close()
    return {
        "words": [dict(row) for row in rows],
        "remaining": remaining,
        "random": dict(random_row) if random_row else None,
    }


@app.get("/api/words/learned")
def get_learned(bank: str = "cet6"):
    if bank not in BANKS:
        raise HTTPException(400, "词库参数不正确")
    conn = get_db()
    rows = conn.execute(
        "SELECT id, word, meaning FROM words WHERE bank = ? AND learned = 1 ORDER BY id",
        (bank,),
    ).fetchall()
    conn.close()
    return {"words": [dict(row) for row in rows]}


@app.get("/api/model")
def get_model():
    return {"model": str(load_config().get("model", ""))}


@app.get("/api/news")
def get_news(force: bool = False):
    with NEWS_LOCK:
        fresh = NEWS_CACHE["items"] and time.time() - NEWS_CACHE["saved_at"] < NEWS_CACHE_TTL
        if not force and fresh:
            return news_payload(NEWS_CACHE["items"], NEWS_CACHE["updated_at"], NEWS_CACHE["stale"])
        items = fetch_news_from_feeds()
        if items:
            updated_at = datetime.now(timezone.utc).isoformat()
            NEWS_CACHE.update({"items": items, "updated_at": updated_at, "stale": False, "saved_at": time.time()})
            save_news_snapshot(items, updated_at)
            return news_payload(items, updated_at, False)
        if NEWS_CACHE["items"]:
            return news_payload(NEWS_CACHE["items"], NEWS_CACHE["updated_at"], True)
        snapshot = load_news_snapshot()
        if snapshot and snapshot.get("items"):
            NEWS_CACHE.update({"items": snapshot["items"], "updated_at": snapshot.get("updated_at", ""), "stale": True, "saved_at": time.time()})
            return news_payload(snapshot["items"], snapshot.get("updated_at", ""), True)
    raise HTTPException(503, "暂时无法获取科技热点，请检查网络后重试")


@app.get("/api/stats")
def get_stats():
    conn = get_db()
    rows = conn.execute(
        "SELECT bank, COUNT(*) AS total, SUM(learned) AS learned FROM words GROUP BY bank"
    ).fetchall()
    conn.close()
    stats = {}
    for row in rows:
        stats[row["bank"]] = {"total": row["total"], "learned": row["learned"] or 0}
    return stats


def set_word_learned(data: dict, learned: int):
    try:
        word_id = int(data.get("id"))
    except (TypeError, ValueError):
        raise HTTPException(400, "单词编号不正确")
    conn = get_db()
    cursor = conn.execute("UPDATE words SET learned = ? WHERE id = ?", (learned, word_id))
    conn.commit()
    changed = cursor.rowcount
    conn.close()
    if changed == 0:
        raise HTTPException(404, "没有找到这个单词")
    return {"ok": True}


@app.post("/api/words/learn")
def learn_word(data: dict):
    return set_word_learned(data, 1)


@app.post("/api/words/unlearn")
def unlearn_word(data: dict):
    return set_word_learned(data, 0)


@app.post("/api/words/reset")
def reset_words(data: dict):
    bank = data.get("bank", "cet6")
    if bank not in BANKS:
        raise HTTPException(400, "词库参数不正确")
    conn = get_db()
    conn.execute("UPDATE words SET learned = 0 WHERE bank = ?", (bank,))
    conn.commit()
    conn.close()
    return {"ok": True}


@app.post("/api/ask")
def ask(data: dict):
    question = str(data.get("question", "")).strip()
    if not question:
        raise HTTPException(400, "请先输入你的问题")
    if len(question) > 500:
        raise HTTPException(400, "问题太长了，请控制在 500 字以内")
    try:
        answer = ask_llm(question)
    except ValueError as error:
        raise HTTPException(500, str(error))
    except RuntimeError as error:
        raise HTTPException(502, str(error))
    return {"answer": answer}


# ---------- 静态文件 ----------
app.mount("/css", StaticFiles(directory=os.path.join(BASE_DIR, "css")), name="css")
app.mount("/js", StaticFiles(directory=os.path.join(BASE_DIR, "js")), name="js")
app.mount("/assets", StaticFiles(directory=os.path.join(BASE_DIR, "assets")), name="assets")


@app.get("/")
@app.get("/index.html")
def index():
    return FileResponse(os.path.join(BASE_DIR, "index.html"))


if __name__ == "__main__":
    import uvicorn

    print("个人工作站服务已启动：http://127.0.0.1:" + str(PORT))
    print("接口文档：http://127.0.0.1:" + str(PORT) + "/docs")
    print("按 Ctrl + C 可以停止服务。")
    uvicorn.run(app, host=HOST, port=PORT)
