import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.itinerary_optimizer import optimize_itinerary_day
from app.routing_optimizer import optimize_route
from app.scoring import score_destinations
from app.similarity import find_similar_destinations


DESTINATIONS = [
    {
        "id": "d1",
        "name": "Kyoto",
        "country": "Japan",
        "destinationType": "CITY",
        "categories": ["CULTURE", "HERITAGE"],
        "bestTimeToVisit": ["SPRING", "AUTUMN"],
        "climate": "Temperate",
        "latitude": 35.0116,
        "longitude": 135.7681,
        "indicativeBudget": {"minPerDay": 90, "maxPerDay": 180},
        "typicalDurationDays": {"min": 3, "max": 5},
        "featured": True,
    },
    {
        "id": "d2",
        "name": "Nara",
        "country": "Japan",
        "destinationType": "CITY",
        "categories": ["HERITAGE", "CULTURE"],
        "bestTimeToVisit": ["SPRING", "AUTUMN"],
        "climate": "Temperate",
        "latitude": 34.6851,
        "longitude": 135.8048,
        "indicativeBudget": {"minPerDay": 70, "maxPerDay": 130},
        "typicalDurationDays": {"min": 1, "max": 2},
        "featured": False,
    },
    {
        "id": "d3",
        "name": "Zermatt",
        "country": "Switzerland",
        "destinationType": "MOUNTAIN",
        "categories": ["ALPINE", "ADVENTURE"],
        "bestTimeToVisit": ["WINTER", "SUMMER"],
        "climate": "Alpine",
        "latitude": 46.0207,
        "longitude": 7.7491,
        "indicativeBudget": {"minPerDay": 250, "maxPerDay": 450},
        "typicalDurationDays": {"min": 3, "max": 6},
        "featured": True,
    },
]


def test_cold_start_and_hard_budget_constraint():
    cold = score_destinations({"destinations": DESTINATIONS, "preferences": {}, "signals": {}})
    assert cold["isColdStart"] is True
    assert len(cold["recommendations"]) == 3

    # Hard budget constraint filters out Zermatt (minPerDay 250 > 150)
    constrained = score_destinations(
        {
            "destinations": DESTINATIONS,
            "preferences": {"preferredCategories": ["CULTURE"], "maxBudgetPerDay": 150},
            "signals": {},
        }
    )
    assert constrained["isColdStart"] is False
    ids = [r["destinationId"] for r in constrained["recommendations"]]
    assert "d3" not in ids
    assert ids[0] == "d1" or ids[0] == "d2"
    assert constrained["recommendations"][0]["reasons"]


def test_cosine_similarity_excludes_source_and_handles_missing_metadata():
    incomplete = {"id": "d4", "name": "Unknown Place", "categories": []}
    res = find_similar_destinations(
        {"source": DESTINATIONS[0], "candidates": DESTINATIONS + [incomplete], "limit": 5}
    )
    ids = [r["destinationId"] for r in res["similar"]]
    assert "d1" not in ids
    assert ids[0] == "d2"
    assert res["similar"][0]["reasons"]


def test_route_optimization_preserves_fixed_start_and_improves_order():
    stops = [
        {"id": "s0", "lat": 0.0, "lng": 0.0},
        {"id": "s1", "lat": 0.0, "lng": 10.0},
        {"id": "s2", "lat": 0.0, "lng": 2.0},
        {"id": "s3", "lat": 0.0, "lng": 5.0},
    ]
    res = optimize_route({"stops": stops, "fixedStart": True, "fixedEnd": False})
    assert res["optimizedSequence"][0] == 0
    assert res["optimizedDistanceKm"] < res["originalDistanceKm"]
    assert res["isHeuristic"] is True


def test_itinerary_optimization_preserves_completed_activities():
    acts = [
        {"id": "a1", "title": "Completed", "status": "COMPLETED", "lat": 35.0, "lng": 135.7},
        {"id": "a2", "title": "Afternoon", "status": "PENDING", "startTime": "14:00", "lat": 35.1, "lng": 135.8},
        {"id": "a3", "title": "Morning", "status": "PENDING", "startTime": "09:00", "lat": 35.05, "lng": 135.75},
    ]
    res = optimize_itinerary_day({"activities": acts})
    assert res["proposedOrder"][0] == "a1"
    assert res["proposedOrder"] == ["a1", "a3", "a2"]
    assert res["changed"] is True


def test_currency_normalization_and_travel_knowledge_scoring():
    inr_destinations = [
        {
            "id": "in1",
            "name": "Jaipur",
            "country": "India",
            "destinationType": "CITY",
            "categories": ["HERITAGE", "CULTURE"],
            "activityTags": ["heritage-exploration", "sightseeing"],
            "budgetLevel": "MODERATE",
            "indicativeBudget": {"minPerDay": 2500, "maxPerDay": 5500, "currency": "INR"},
            "verifiedBudget": {"currency": "INR", "budgetLevel": "MODERATE", "dailyTotalEstimate": 4700},
            "sampleItineraryDurations": [3],
            "attractionCount": 2,
            "climate": "Semi-arid winters",
        },
        {
            "id": "ch1",
            "name": "Zermatt",
            "country": "Switzerland",
            "destinationType": "MOUNTAIN",
            "categories": ["ALPINE", "ADVENTURE"],
            "activityTags": ["trekking"],
            "budgetLevel": "LUXURY",
            "indicativeBudget": {"minPerDay": 260, "maxPerDay": 450, "currency": "USD"},
            "climate": "Alpine",
        },
    ]

    # Normalized comparison: max $80 USD (~6800 INR at USD:1, INR:85) includes Jaipur and filters Zermatt
    normalized = score_destinations(
        {
            "destinations": inr_destinations,
            "preferences": {
                "preferredCategories": ["HERITAGE"],
                "preferredActivityTags": ["heritage-exploration"],
                "maxBudgetPerDay": 80,
                "budgetCurrency": "USD",
            },
            "exchangeRates": {"USD": 1, "INR": 85},
            "signals": {},
        }
    )
    rec_ids = [r["destinationId"] for r in normalized["recommendations"]]
    assert "in1" in rec_ids
    assert "ch1" not in rec_ids
    assert normalized["recommendations"][0]["budgetComparisonStatus"] == "CONVERTED"

    # Unavailable exchange rate: must NEVER compare INR 2500 > 80 raw numbers as equal
    unavailable = score_destinations(
        {
            "destinations": inr_destinations,
            "preferences": {
                "preferredCategories": ["HERITAGE"],
                "maxBudgetPerDay": 80,
                "budgetCurrency": "USD",
            },
            "exchangeRates": {},
            "signals": {},
        }
    )
    in_rec = [r for r in unavailable["recommendations"] if r["destinationId"] == "in1"]
    assert len(in_rec) == 1
    assert in_rec[0]["budgetComparisonStatus"] == "EXCHANGE_RATE_UNAVAILABLE"
    assert any("exchange rate unavailable" in reason.lower() for reason in in_rec[0]["reasons"])


def test_similarity_uses_activity_tags_and_budget_level():
    src = {
        "id": "s1",
        "name": "Munnar",
        "country": "India",
        "destinationType": "MOUNTAIN",
        "categories": ["NATURE"],
        "activityTags": ["hiking", "wildlife-experiences"],
        "budgetLevel": "MODERATE",
        "climate": "Cool tropical highland",
    }
    cands = [
        {
            "id": "c1",
            "name": "Coorg",
            "country": "India",
            "destinationType": "MOUNTAIN",
            "categories": ["NATURE"],
            "activityTags": ["hiking", "wildlife-experiences"],
            "budgetLevel": "MODERATE",
            "climate": "Cool tropical highland",
        },
        {
            "id": "c2",
            "name": "Mumbai",
            "country": "India",
            "destinationType": "CITY",
            "categories": ["URBAN"],
            "activityTags": ["food-experiences"],
            "budgetLevel": "LUXURY",
            "climate": "Humid coastal",
        },
    ]
    res = find_similar_destinations({"source": src, "candidates": cands, "limit": 2})
    assert res["similar"][0]["destinationId"] == "c1"
    assert any("activities" in r.lower() for r in res["similar"][0]["reasons"])
