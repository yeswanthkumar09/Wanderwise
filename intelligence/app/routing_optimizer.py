"""Multi-stop route optimization using nearest-neighbor + 2-opt heuristic."""

import math
from typing import Any, Dict, List


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _route_cost(order: List[int], matrix: List[List[float]]) -> float:
    total = 0.0
    for i in range(len(order) - 1):
        total += float(matrix[order[i]][order[i + 1]])
    return total


def optimize_route(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Optimizes stop order using nearest-neighbor initialization + 2-opt improvement."""
    stops: List[Dict[str, Any]] = payload.get("stops") or []
    matrix: List[List[float]] = payload.get("distanceMatrixKm") or []
    fixed_start = bool(payload.get("fixedStart", True))
    fixed_end = bool(payload.get("fixedEnd", False))
    locked_indices = set(payload.get("lockedIndices") or [])
    used_haversine = False

    n = len(stops)
    if n <= 2:
        seq = list(range(n))
        return {
            "originalSequence": seq,
            "optimizedSequence": seq,
            "originalDistanceKm": 0.0 if n < 2 else round(float(matrix[0][1]) if matrix else haversine_km(stops[0]["lat"], stops[0]["lng"], stops[1]["lat"], stops[1]["lng"]), 2),
            "optimizedDistanceKm": 0.0 if n < 2 else round(float(matrix[0][1]) if matrix else haversine_km(stops[0]["lat"], stops[0]["lng"], stops[1]["lat"], stops[1]["lng"]), 2),
            "isHeuristic": True,
            "usedStraightLineApproximation": not bool(matrix),
            "algorithm": "nearest_neighbor_2opt_v1",
            "explanation": "Fewer than 3 stops; sequence preserved.",
        }

    # Validate coordinates if matrix is missing
    if not matrix or len(matrix) != n:
        used_haversine = True
        matrix = [[0.0] * n for _ in range(n)]
        for i in range(n):
            for j in range(n):
                if i != j:
                    matrix[i][j] = haversine_km(
                        float(stops[i]["lat"]),
                        float(stops[i]["lng"]),
                        float(stops[j]["lat"]),
                        float(stops[j]["lng"]),
                    )

    original_seq = list(range(n))
    original_dist = _route_cost(original_seq, matrix)

    # Identify movable positions
    fixed_positions = set(locked_indices)
    if fixed_start:
        fixed_positions.add(0)
    if fixed_end:
        fixed_positions.add(n - 1)

    # Nearest neighbor respecting fixed positions
    movable = [i for i in range(n) if i not in fixed_positions]
    if not movable:
        return {
            "originalSequence": original_seq,
            "optimizedSequence": original_seq,
            "originalDistanceKm": round(original_dist, 2),
            "optimizedDistanceKm": round(original_dist, 2),
            "isHeuristic": True,
            "usedStraightLineApproximation": used_haversine,
            "algorithm": "nearest_neighbor_2opt_v1",
            "explanation": "All stops are fixed; original sequence preserved.",
        }

    # Build initial sequence placing fixed indices at their original positions and filling movable slots greedily
    seq = [None] * n
    for pos in fixed_positions:
        seq[pos] = pos

    remaining = set(movable)
    for pos in range(n):
        if seq[pos] is not None:
            continue
        prev_idx = seq[pos - 1] if pos > 0 and seq[pos - 1] is not None else None
        if prev_idx is None:
            chosen = min(remaining)
        else:
            chosen = min(remaining, key=lambda cand: (matrix[prev_idx][cand], cand))
        seq[pos] = chosen
        remaining.remove(chosen)

    # 2-opt swaps only among movable positions
    improved = True
    while improved:
        improved = False
        best_dist = _route_cost(seq, matrix)
        for i in range(n):
            if i in fixed_positions:
                continue
            for j in range(i + 1, n):
                if j in fixed_positions:
                    continue
                # Ensure no fixed position sits inside [i, j] if reversing segment
                if any(k in fixed_positions for k in range(i, j + 1)):
                    # Swap just i and j when fixed positions lie in between
                    cand = seq[:]
                    cand[i], cand[j] = cand[j], cand[i]
                else:
                    cand = seq[:i] + list(reversed(seq[i : j + 1])) + seq[j + 1 :]
                cand_dist = _route_cost(cand, matrix)
                if cand_dist + 1e-6 < best_dist:
                    seq = cand
                    best_dist = cand_dist
                    improved = True

    optimized_dist = _route_cost(seq, matrix)
    saved_km = max(0.0, original_dist - optimized_dist)
    approx_note = " (using Haversine straight-line estimates)" if used_haversine else ""

    return {
        "originalSequence": original_seq,
        "optimizedSequence": seq,
        "originalDistanceKm": round(original_dist, 2),
        "optimizedDistanceKm": round(optimized_dist, 2),
        "distanceSavedKm": round(saved_km, 2),
        "isHeuristic": True,
        "usedStraightLineApproximation": used_haversine,
        "algorithm": "nearest_neighbor_2opt_v1",
        "explanation": (
            f"Heuristic 2-opt optimization reduced estimated distance by {round(saved_km, 2)} km{approx_note}."
            if saved_km > 0.05
            else f"Current stop order is already near the shortest heuristic path{approx_note}."
        ),
    }
