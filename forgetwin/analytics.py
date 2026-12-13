from statistics import correlation, linear_regression

from .config import IDEAL_TAKT_SECONDS, STATIONS, VIBRATION_WARNING

MINUTE_MS = 60_000
DOWN = "('stopped', 'faulted', 'offline')"
TREND_MINUTES = 30
TREND_BUCKET_MS = 10_000
MIN_TREND_POINTS = 12
MIN_SLOPE_PER_HOUR = 0.3
MIN_CORRELATION = 0.5


def ratio(part, whole):
    return round(part / whole, 4) if whole else 0.0


def oee(database, now, minutes):
    since = now - minutes * MINUTE_MS
    time = database.query(
        f"""
        SELECT count(*) AS observed, coalesce(sum(down), 0) AS down FROM (
          SELECT max(state IN {DOWN}) AS down FROM telemetry WHERE ts >= ? GROUP BY ts / 1000
        )
        """,
        (since,),
    )[0]
    count = database.query(
        "SELECT count(*) AS total, coalesce(sum(ok), 0) AS good FROM inspections WHERE ts >= ?", (since,)
    )[0]
    running = time["observed"] - time["down"]
    availability = ratio(running, time["observed"])
    performance = min(ratio(count["total"] * IDEAL_TAKT_SECONDS, running), 1.0)
    quality = ratio(count["good"], count["total"])
    return {
        "minutes": minutes,
        "observed_seconds": time["observed"],
        "down_seconds": time["down"],
        "total": count["total"],
        "good": count["good"],
        "rejected": count["total"] - count["good"],
        "parts_per_hour": round(count["total"] * 3600 / time["observed"], 1) if time["observed"] else 0.0,
        "availability": availability,
        "performance": performance,
        "quality": quality,
        "oee": round(availability * performance * quality, 4),
    }


def state_time(database, now, minutes):
    rows = database.query(
        "SELECT station, state, count(*) AS seconds FROM telemetry WHERE ts >= ? GROUP BY station, state",
        (now - minutes * MINUTE_MS,),
    )
    result = {station.id: {} for station in STATIONS}
    for row in rows:
        result[row["station"]][row["state"]] = row["seconds"]
    return result


def forecast(points, limit):
    if len(points) < MIN_TREND_POINTS:
        return {"slope_per_hour": None, "hours_to_limit": None}
    origin = points[0][0]
    hours = [(ts - origin) / 3_600_000 for ts, _ in points]
    values = [value for _, value in points]
    slope, intercept = linear_regression(hours, values)
    flat = min(values) == max(values)
    if flat or slope < MIN_SLOPE_PER_HOUR or correlation(hours, values) < MIN_CORRELATION:
        return {"slope_per_hour": round(slope, 3), "hours_to_limit": None}
    latest = intercept + slope * hours[-1]
    return {"slope_per_hour": round(slope, 3), "hours_to_limit": round(max((limit - latest) / slope, 0), 2)}


def maintenance(database, now):
    rows = database.query(
        f"""
        SELECT station, ts / {TREND_BUCKET_MS} * {TREND_BUCKET_MS} AS ts, avg(vibration) AS vibration
        FROM telemetry WHERE ts >= ? AND state = 'processing'
        GROUP BY station, ts / {TREND_BUCKET_MS} ORDER BY ts
        """,
        (now - TREND_MINUTES * MINUTE_MS,),
    )
    result = []
    for station in STATIONS:
        points = [(row["ts"], row["vibration"]) for row in rows if row["station"] == station.id]
        latest = sum(v for _, v in points[-3:]) / len(points[-3:]) if points else None
        health = None
        if latest is not None:
            used = (latest - station.base_vibration) / (VIBRATION_WARNING - station.base_vibration)
            health = round(min(max(1 - used, 0), 1), 3)
        result.append(
            {
                "station": station.id,
                "name": station.name,
                "vibration": round(latest, 2) if latest is not None else None,
                "limit": VIBRATION_WARNING,
                "health": health,
                **forecast(points, VIBRATION_WARNING),
            }
        )
    return result
