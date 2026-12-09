"""Mock multiplayer game backend: login, matchmaking, inventory.

Run:  uvicorn api.main:app --port 8000
Set LEAK=1 to simulate a slow memory leak (useful for soak-test demos).
"""
import os
import random
import time
import uuid

import psutil
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel

app = FastAPI(title="Mock Game Backend")

SESSIONS: dict[str, str] = {}          # token -> player_id
TICKETS: dict[str, dict] = {}          # ticket_id -> {"player", "created"}
INVENTORIES: dict[str, list] = {}      # player_id -> items
_LEAK: list[bytes] = []                # grows forever when LEAK=1
LEAK = os.getenv("LEAK") == "1"
MATCH_TIME_S = 1.5                     # seconds until a ticket is matched


class LoginRequest(BaseModel):
    username: str
    password: str


def _player(token: str | None) -> str:
    if not token or token not in SESSIONS:
        raise HTTPException(status_code=401, detail="invalid session")
    if LEAK:
        _LEAK.append(b"x" * 10_000)    # ~10 KB never freed per request
    return SESSIONS[token]


@app.post("/login")
def login(body: LoginRequest):
    if not body.password:
        raise HTTPException(status_code=400, detail="password required")
    time.sleep(random.uniform(0.01, 0.03))   # simulate auth service
    token = uuid.uuid4().hex
    SESSIONS[token] = body.username
    INVENTORIES.setdefault(body.username, ["starter_sword", "health_potion"])
    return {"token": token, "player_id": body.username}


@app.post("/matchmaking/join")
def join_matchmaking(authorization: str | None = Header(default=None)):
    player = _player(authorization)
    ticket = uuid.uuid4().hex
    TICKETS[ticket] = {"player": player, "created": time.time()}
    return {"ticket_id": ticket, "status": "searching"}


@app.get("/matchmaking/status/{ticket_id}")
def matchmaking_status(ticket_id: str, authorization: str | None = Header(default=None)):
    _player(authorization)
    t = TICKETS.get(ticket_id)
    if not t:
        raise HTTPException(status_code=404, detail="ticket not found")
    if time.time() - t["created"] >= MATCH_TIME_S:
        TICKETS.pop(ticket_id, None)
        return {"status": "matched", "match_id": uuid.uuid4().hex[:8]}
    return {"status": "searching"}


@app.get("/inventory")
def get_inventory(authorization: str | None = Header(default=None)):
    player = _player(authorization)
    return {"player_id": player, "items": INVENTORIES[player]}


@app.post("/inventory/items")
def add_item(item: dict, authorization: str | None = Header(default=None)):
    player = _player(authorization)
    INVENTORIES[player].append(item.get("name", "unknown"))
    return {"items": INVENTORIES[player]}


@app.post("/logout")
def logout(authorization: str | None = Header(default=None)):
    _player(authorization)
    SESSIONS.pop(authorization, None)
    return {"status": "logged_out"}


@app.get("/health")
def health():
    # Current process memory (works on Windows, Linux, macOS): watch it during soak tests
    return {
        "status": "ok",
        "active_sessions": len(SESSIONS),
        "open_tickets": len(TICKETS),
        "rss_mb": round(psutil.Process().memory_info().rss / 1024 / 1024, 1),
    }
