"""Load tests for the mock game backend.

Choose a profile with the LOAD_PROFILE env var:
  smoke  - 20 players for 60 s (used in CI)
  stress - step up to 3x expected peak, then drop to check recovery
  soak   - steady normal load for SOAK_HOURS (default 1)

Example:
  LOAD_PROFILE=stress locust -f locustfile.py --host http://localhost:8000 \
      --headless --csv results/stress
"""
import os
import random
import time

from locust import HttpUser, LoadTestShape, between, events, task

PROFILE = os.getenv("LOAD_PROFILE", "smoke")
EXPECTED_PEAK = int(os.getenv("EXPECTED_PEAK", "200"))   # concurrent players

# Pass/fail thresholds (CI fails if broken)
MAX_FAIL_RATIO = 0.01      # 1 % errors
MAX_P95_MS = 500          # per API endpoint
MAX_MATCH_MS = 5000       # time from joining queue to getting a match


class Player(HttpUser):
    """One simulated player: log in, matchmake, check inventory, log out."""
    wait_time = between(1, 3)   # think time between actions

    def on_start(self):
        name = f"player_{random.randint(1, 10_000_000)}"
        r = self.client.post("/login", json={"username": name, "password": "pw"})
        self.headers = {"Authorization": r.json()["token"]} if r.ok else {}

    @task(3)
    def view_inventory(self):
        self.client.get("/inventory", headers=self.headers)

    @task(1)
    def pick_up_item(self):
        self.client.post("/inventory/items", json={"name": "gold_coin"},
                         headers=self.headers)

    @task(2)
    def find_match(self):
        r = self.client.post("/matchmaking/join", headers=self.headers)
        if not r.ok:
            return
        ticket = r.json()["ticket_id"]
        start = time.time()
        # Poll like a real client; group all polls under one name in the stats
        while time.time() - start < 10:
            s = self.client.get(f"/matchmaking/status/{ticket}",
                                headers=self.headers,
                                name="/matchmaking/status/[ticket]")
            if s.ok and s.json().get("status") == "matched":
                events.request.fire(request_type="FLOW", name="time_to_match",
                                    response_time=(time.time() - start) * 1000,
                                    response_length=0, exception=None,
                                    context={})
                return
            time.sleep(0.5)
        events.request.fire(request_type="FLOW", name="time_to_match",
                            response_time=(time.time() - start) * 1000,
                            response_length=0,
                            exception=TimeoutError("no match in 10 s"),
                            context={})

    def on_stop(self):
        self.client.post("/logout", headers=self.headers)


class ProfileShape(LoadTestShape):
    """Controls user count over time based on LOAD_PROFILE."""

    def __init__(self):
        super().__init__()
        p = EXPECTED_PEAK
        if PROFILE == "stress":
            # (end_time_s, users, spawn_rate): ramp in steps to 3x peak, then recover
            self.stages = [
                (60, p // 2, 10),
                (120, p, 10),
                (180, int(p * 1.5), 20),
                (240, p * 2, 20),
                (300, p * 3, 30),       # beyond normal limits
                (420, p // 2, 50),      # drop load: does it recover?
            ]
        elif PROFILE == "soak":
            hours = float(os.getenv("SOAK_HOURS", "1"))
            self.stages = [(int(hours * 3600), int(p * 0.7), 10)]   # steady 70 % of peak
        else:  # smoke
            self.stages = [(60, 20, 5)]

    def tick(self):
        t = self.get_run_time()
        for end, users, rate in self.stages:
            if t < end:
                return users, rate
        return None   # stop the test


@events.quitting.add_listener
def check_thresholds(environment, **_):
    """Set a non-zero exit code so CI fails when thresholds are broken."""
    total = environment.stats.total
    failed = total.fail_ratio > MAX_FAIL_RATIO
    print(f"\nRESULT: requests={total.num_requests} fail_ratio={total.fail_ratio:.2%} "
          f"(limit {MAX_FAIL_RATIO:.0%})")
    for (name, method), entry in environment.stats.entries.items():
        p95 = entry.get_response_time_percentile(0.95) or 0
        limit = MAX_MATCH_MS if method == "FLOW" else MAX_P95_MS
        ok = p95 <= limit
        failed |= not ok
        print(f"  {'OK ' if ok else 'BAD'} {method:5} {name:32} p95={p95:6.0f} ms (limit {limit})")
    environment.process_exit_code = 1 if failed else 0
    print("RESULT: " + ("FAILED thresholds" if failed else "PASSED"))
