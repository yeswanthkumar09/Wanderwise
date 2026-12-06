"""Day itinerary scheduling optimizer preserving completed & locked activities."""

from typing import Any, Dict, List
from app.routing_optimizer import haversine_km


def optimize_itinerary_day(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Proposes an improved activity sequence for a day without modifying persisted data."""
    activities: List[Dict[str, Any]] = payload.get("activities") or []
    n = len(activities)
    original_ids = [str(a["id"]) for a in activities]

    if n <= 1:
        return {
            "originalOrder": original_ids,
            "proposedOrder": original_ids,
            "changed": False,
            "warnings": [],
            "explanation": "Day has 0 or 1 activities; no reordering needed.",
        }

    warnings: List[str] = []
    missing_coords = [a["title"] for a in activities if a.get("lat") is None or a.get("lng") is None]
    if missing_coords:
        warnings.append(
            f"{len(missing_coords)} activity/activities lack coordinates and were kept in relative order."
        )

    # Completed or explicitly locked activities stay pinned at their slots
    pinned_positions = {}
    movable = []
    for idx, act in enumerate(activities):
        if act.get("status") == "COMPLETED" or act.get("locked"):
            pinned_positions[idx] = act
        else:
            movable.append(act)

    # Order movable activities: timed ones first (by startTime), then coordinate nearest-neighbor for untimed
    timed = sorted([a for a in movable if a.get("startTime")], key=lambda x: x["startTime"])
    untimed = [a for a in movable if not a.get("startTime")]

    ordered_untimed: List[Dict[str, Any]] = []
    if untimed:
        with_coords = [a for a in untimed if a.get("lat") is not None and a.get("lng") is not None]
        no_coords = [a for a in untimed if a.get("lat") is None or a.get("lng") is None]
        if with_coords:
            remaining = with_coords[1:]
            ordered_untimed.append(with_coords[0])
            while remaining:
                last = ordered_untimed[-1]
                nxt = min(
                    remaining,
                    key=lambda c: haversine_km(float(last["lat"]), float(last["lng"]), float(c["lat"]), float(c["lng"])),
                )
                ordered_untimed.append(nxt)
                remaining.remove(nxt)
        ordered_untimed.extend(no_coords)

    reordered_movable = timed + ordered_untimed
    proposed = []
    m_iter = iter(reordered_movable)
    for idx in range(n):
        if idx in pinned_positions:
            proposed.append(pinned_positions[idx])
        else:
            proposed.append(next(m_iter))

    proposed_ids = [str(a["id"]) for a in proposed]
    changed = proposed_ids != original_ids

    return {
        "originalOrder": original_ids,
        "proposedOrder": proposed_ids,
        "changed": changed,
        "warnings": warnings,
        "isHeuristic": True,
        "explanation": (
            "Proposed schedule orders timed activities chronologically and groups unscheduled stops by proximity while preserving completed/locked items."
            if changed
            else "Current day order already matches chronological and proximity order."
        ),
    }
