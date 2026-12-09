# Game Backend Load Tests (Locust)

Load, stress and soak tests for a mock multiplayer game backend
(login, matchmaking, inventory), with pass/fail thresholds that run in CI.

## What it simulates

Each Locust user is one player:

1. Logs in and gets a session token
2. Repeatedly: views inventory (weight 3), joins matchmaking and polls until matched (weight 2), picks up an item (weight 1)
3. Logs out when the test stops

`time_to_match` is tracked as a custom metric: the full time from joining the queue to getting a match, as the player experiences it.

## Profiles

| Profile | Load | Goal |
|---|---|---|
| `smoke` | 20 players, 60 s | Quick check on every push |
| `stress` | Steps from 0.5× to 3× expected peak, then drops to 0.5× | Find the breaking point and check recovery |
| `soak` | Steady 70 % of peak for `SOAK_HOURS` | Find slow degradation (memory leaks, growing latency) |

Set the expected peak with `EXPECTED_PEAK` (default 200 players).

## Pass/fail thresholds

- Error rate ≤ 1 %
- p95 ≤ 500 ms for each API endpoint
- p95 `time_to_match` ≤ 5 s

If any threshold is broken, Locust exits with code 1 and the CI job fails.

## Run locally

```bash
pip install -r requirements.txt
uvicorn api.main:app --port 8000 &

# smoke
LOAD_PROFILE=smoke locust -f locustfile.py --host http://localhost:8000 --headless --csv results/smoke

# stress
LOAD_PROFILE=stress EXPECTED_PEAK=200 locust -f locustfile.py --host http://localhost:8000 --headless --csv results/stress

# web UI (live charts)
locust -f locustfile.py --host http://localhost:8000
```

For more load, use distributed mode:

```bash
locust -f locustfile.py --master --headless
locust -f locustfile.py --worker   # run several of these
```

## Soak-test demo: catching a memory leak

Start the API with a built-in leak and watch `rss_mb` grow:

```bash
LEAK=1 uvicorn api.main:app --port 8000 &
LOAD_PROFILE=soak SOAK_HOURS=0.25 locust -f locustfile.py --host http://localhost:8000 --headless
watch -n 10 curl -s localhost:8000/health
```

Response times stay fine, but memory keeps rising. That is exactly what a short load test misses and a soak test catches.

## CI

`.github/workflows/load-test.yml` runs:

- `smoke` on every push and pull request
- `stress` nightly
- any profile manually (Actions → Load tests → Run workflow)

CSV and HTML reports are uploaded as build artifacts.

## Next steps for a real game

- Replace the HTTP calls for gameplay with headless game clients or bots (for example Unreal Gauntlet)
- Pull server metrics (CPU, memory, connections, tick rate) from Grafana or the cloud provider into the report
