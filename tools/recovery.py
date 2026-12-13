import json
import subprocess
import time
from urllib.request import urlopen

API = "http://localhost:8000/api"
SERVICES = ["plc1", "field", "mosquitto", "gateway", "api"]


def compose(*arguments):
    subprocess.run(["docker", "compose", *arguments], check=True, capture_output=True)


def get(path):
    try:
        with urlopen(f"{API}/{path}", timeout=2) as response:
            return json.load(response)
    except OSError:
        return None


def flowing():
    health, live = get("health"), get("live")
    if not health or health["status"] != "ok":
        return False
    stations = live["stations"].values()
    return all(live["ts"] - s["ts"] < 1000 and s["state"] not in ("offline", "faulted") for s in stations)


def main():
    print("| Service stopped for 10 s | Seconds until all live data is good again |\n| --- | ---: |")
    for service in SERVICES:
        compose("stop", service)
        time.sleep(10)
        compose("start", service)
        start = time.monotonic()
        while not flowing():
            if time.monotonic() - start > 120:
                raise SystemExit(f"{service} did not recover")
            time.sleep(0.1)
        print(f"| {service} | {time.monotonic() - start:.1f} |", flush=True)
        time.sleep(5)


if __name__ == "__main__":
    main()
