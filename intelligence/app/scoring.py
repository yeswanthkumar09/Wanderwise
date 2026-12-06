"""Explainable weighted destination recommendation scoring with travel knowledge & currency normalization."""

from typing import Any, Dict, List, Optional, Tuple

DEFAULT_WEIGHTS = {
    "category_match": 0.28,
    "style_match": 0.18,
    "activity_match": 0.12,
    "budget_fit": 0.15,
    "duration_fit": 0.10,
    "climate_match": 0.08,
    "history_affinity": 0.09,
    "metadata_completeness": 0.05,
}

STYLE_TO_CATEGORIES = {
    "ADVENTURE": {"ADVENTURE", "ALPINE", "NATURE"},
    "RELAXATION": {"WELLNESS", "COASTAL"},
    "CULTURAL": {"CULTURE", "HERITAGE"},
    "HISTORICAL": {"HERITAGE", "CULTURE"},
    "NATURE": {"NATURE", "WILDLIFE", "ALPINE"},
    "SPIRITUAL": {"HERITAGE", "CULTURE"},
    "FOOD": {"CULINARY"},
    "BEACH": {"COASTAL"},
    "WILDLIFE": {"WILDLIFE", "NATURE"},
    "URBAN_EXPLORATION": {"URBAN", "CULINARY"},
}


def _normalize_budget_amount(
    amount: Optional[float],
    from_currency: Optional[str],
    to_currency: Optional[str],
    exchange_rates: Optional[Dict[str, float]],
) -> Tuple[Optional[float], bool, str]:
    """Converts amount from source to target currency via configured rates without comparing mismatched values directly."""
    if amount is None:
        return None, False, ""
    src = str(from_currency or "").strip().upper()
    dst = str(to_currency or "").strip().upper()
    if not src or not dst:
        return None, False, "CURRENCY_CODE_MISSING"
    if src == dst:
        return float(amount), True, "EXACT"
    if not exchange_rates:
        return None, False, "EXCHANGE_RATE_UNAVAILABLE"
    from_rate = exchange_rates.get(src)
    to_rate = exchange_rates.get(dst)
    if not from_rate or not to_rate or float(from_rate) <= 0 or float(to_rate) <= 0:
        return None, False, "EXCHANGE_RATE_UNAVAILABLE"
    converted = (float(amount) / float(from_rate)) * float(to_rate)
    return round(converted, 2), True, "CONVERTED"


def _compute_completeness(dest: Dict[str, Any]) -> float:
    checks = [
        bool(dest.get("shortDescription")),
        bool(dest.get("categories")),
        bool(dest.get("activityTags") or dest.get("attractionActivityTags")),
        dest.get("latitude") is not None and dest.get("longitude") is not None,
        bool(dest.get("bestTimeToVisit")),
        bool((dest.get("indicativeBudget") or {}).get("maxPerDay") or (dest.get("verifiedBudget") or {}).get("dailyTotalEstimate")),
        bool((dest.get("typicalDurationDays") or {}).get("max") or dest.get("sampleItineraryDurations")),
    ]
    return sum(1 for c in checks if c) / len(checks)


def score_destinations(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Scores published destinations using hard constraints, verified travel knowledge, and explainable weights."""
    destinations: List[Dict[str, Any]] = payload.get("destinations") or []
    prefs: Dict[str, Any] = payload.get("preferences") or {}
    signals: Dict[str, Any] = payload.get("signals") or {}
    exchange_rates: Optional[Dict[str, float]] = payload.get("exchangeRates")
    weights = {**DEFAULT_WEIGHTS, **(payload.get("weights") or {})}
    limit = int(payload.get("limit") or 10)

    pref_cats = {str(c).upper() for c in (prefs.get("preferredCategories") or [])}
    pref_styles = {str(s).upper() for s in (prefs.get("preferredTravelStyles") or [])}
    pref_activity_tags = {str(t).strip().lower() for t in (prefs.get("preferredActivityTags") or []) if str(t).strip()}
    pref_budget_level = (prefs.get("preferredBudgetLevel") or "").strip().upper()
    filter_activity_tag = (prefs.get("filterActivityTag") or "").strip().lower()
    filter_budget_level = (prefs.get("filterBudgetLevel") or "").strip().upper()
    filter_category = (prefs.get("filterCategory") or "").strip().upper()

    style_cats = set()
    for st in pref_styles:
        style_cats.update(STYLE_TO_CATEGORIES.get(st, set()))

    excluded_cats = {str(c).upper() for c in (prefs.get("excludedCategories") or [])}
    excluded_countries = {str(c).lower() for c in (prefs.get("excludedCountries") or [])}
    dismissed_ids = {str(x) for x in (signals.get("dismissedDestinationIds") or [])}
    saved_cats = {str(c).upper() for c in (signals.get("savedCategories") or [])}
    relevant_ids = {str(x) for x in (signals.get("relevantDestinationIds") or [])}
    not_relevant_ids = {str(x) for x in (signals.get("notRelevantDestinationIds") or [])}

    max_budget = prefs.get("maxBudgetPerDay")
    pref_currency = (prefs.get("budgetCurrency") or prefs.get("currency") or "USD").strip().upper()
    pref_min_days = prefs.get("minDurationDays")
    pref_max_days = prefs.get("maxDurationDays")
    pref_climate = (prefs.get("preferredClimate") or "").strip().lower()

    has_explicit_prefs = bool(
        pref_cats
        or pref_styles
        or pref_activity_tags
        or pref_budget_level
        or max_budget is not None
        or pref_min_days
        or pref_max_days
        or pref_climate
        or filter_activity_tag
        or filter_budget_level
        or filter_category
    )
    has_history = bool(saved_cats or relevant_ids)
    is_cold_start = not has_explicit_prefs and not has_history

    scored = []
    filtered_out_count = 0

    for dest in destinations:
        dest_id = str(dest.get("id") or "")
        if not dest_id or dest_id in dismissed_ids:
            filtered_out_count += 1
            continue

        dest_cats = {str(c).upper() for c in (dest.get("categories") or [])}
        attraction_cats = {str(c).upper() for c in (dest.get("attractionCategories") or [])}
        all_dest_activity_tags = {
            str(t).strip().lower()
            for t in (list(dest.get("activityTags") or []) + list(dest.get("attractionActivityTags") or []))
            if str(t).strip()
        }
        dest_budget_level = (dest.get("budgetLevel") or (dest.get("verifiedBudget") or {}).get("budgetLevel") or "").strip().upper()
        country = (dest.get("country") or "").strip().lower()

        # Hard constraints applied BEFORE ranking
        if excluded_cats and dest_cats.intersection(excluded_cats):
            filtered_out_count += 1
            continue
        if excluded_countries and country in excluded_countries:
            filtered_out_count += 1
            continue
        if filter_category and filter_category not in dest_cats and filter_category not in attraction_cats:
            filtered_out_count += 1
            continue
        if filter_activity_tag and filter_activity_tag not in all_dest_activity_tags:
            filtered_out_count += 1
            continue
        if filter_budget_level and dest_budget_level != filter_budget_level:
            filtered_out_count += 1
            continue

        verified_budget = dest.get("verifiedBudget") or {}
        budget_info = dest.get("indicativeBudget") or {}
        raw_min = budget_info.get("minPerDay")
        raw_max = budget_info.get("maxPerDay")
        raw_curr = (budget_info.get("currency") or "").strip().upper()

        if raw_min is None and raw_max is None and verified_budget.get("dailyTotalEstimate") is not None:
            raw_min = verified_budget.get("dailyTotalEstimate")
            raw_max = verified_budget.get("dailyTotalEstimate")
            raw_curr = (verified_budget.get("currency") or "").strip().upper()
        if not raw_curr:
            raw_curr = "USD"

        est_min, min_ok, min_status = _normalize_budget_amount(raw_min, raw_curr, pref_currency, exchange_rates)
        est_max, max_ok, max_status = _normalize_budget_amount(raw_max, raw_curr, pref_currency, exchange_rates)
        budget_conv_status = min_status or max_status

        if max_budget is not None and est_min is not None and min_ok and float(est_min) > float(max_budget):
            filtered_out_count += 1
            continue

        reasons: List[str] = []
        score = 0.0

        # 1. Category match (destination + published attraction categories)
        if pref_cats and (dest_cats or attraction_cats):
            cat_overlap = dest_cats.intersection(pref_cats)
            attr_overlap = attraction_cats.intersection(pref_cats) - cat_overlap
            if cat_overlap or attr_overlap:
                effective_matches = len(cat_overlap) + 0.5 * len(attr_overlap)
                score += weights["category_match"] * min(1.0, effective_matches / max(1, len(pref_cats)))
                if cat_overlap:
                    reasons.append(f"Matches your preferred categories: {', '.join(sorted(cat_overlap))}.")
                if attr_overlap:
                    reasons.append(f"Published attractions align with {', '.join(sorted(attr_overlap))}.")

        # 2. Travel style match
        if style_cats and dest_cats:
            style_overlap = dest_cats.intersection(style_cats)
            if style_overlap:
                score += weights["style_match"] * (len(style_overlap) / max(1, len(style_cats)))
                reasons.append(f"Aligns with your travel style ({', '.join(sorted(style_overlap))}).")

        # 3. Verified activity tag match
        active_tag_targets = set(pref_activity_tags)
        if filter_activity_tag:
            active_tag_targets.add(filter_activity_tag)
        if active_tag_targets and all_dest_activity_tags:
            tag_overlap = all_dest_activity_tags.intersection(active_tag_targets)
            if tag_overlap:
                score += weights["activity_match"] * (len(tag_overlap) / max(1, len(active_tag_targets)))
                reasons.append(f"Supports curated activities: {', '.join(sorted(tag_overlap))}.")

        # 4. Currency-aware budget compatibility + verified DestinationBudget signal
        if max_budget is not None:
            if budget_conv_status == "EXCHANGE_RATE_UNAVAILABLE":
                reasons.append(
                    f"Budget comparison skipped: exchange rate unavailable between {raw_curr} and {pref_currency} (indicative estimate is in {raw_curr})."
                )
            elif est_max is not None and max_ok:
                conv_note = (
                    f" (normalized estimate from {raw_curr})"
                    if budget_conv_status == "CONVERTED"
                    else ""
                )
                if float(est_max) <= float(max_budget):
                    score += weights["budget_fit"]
                    reasons.append(f"Estimated daily budget fits within your target maximum{conv_note}.")
                elif est_min is not None and float(est_min) <= float(max_budget):
                    score += weights["budget_fit"] * 0.5
                    reasons.append(f"Lower-end estimated daily budget fits your target maximum{conv_note}.")
        elif pref_budget_level and dest_budget_level == pref_budget_level:
            score += weights["budget_fit"] * 0.8
            reasons.append(f"Matches your {pref_budget_level.lower()} budget tier estimate.")

        # 5. Duration compatibility (typicalDurationDays + published SampleItinerary durations)
        dur = dest.get("typicalDurationDays") or {}
        d_min = dur.get("min")
        d_max = dur.get("max")
        itinerary_durations = [int(d) for d in (dest.get("sampleItineraryDurations") or []) if d]
        if (pref_min_days or pref_max_days):
            u_min = pref_min_days or 1
            u_max = pref_max_days or 30
            if d_min is not None and d_max is not None and d_min <= u_max and d_max >= u_min:
                score += weights["duration_fit"]
                reasons.append(f"Fits your preferred trip duration ({d_min}-{d_max} days).")
            elif any(u_min <= d <= u_max for d in itinerary_durations):
                score += weights["duration_fit"] * 0.9
                reasons.append(f"Verified sample itinerary matches your trip duration ({min(itinerary_durations)}-{max(itinerary_durations)} days).")

        # 6. Climate match
        climate = (dest.get("climate") or "").strip().lower()
        if pref_climate and climate and pref_climate in climate:
            score += weights["climate_match"]
            reasons.append(f"Matches your preferred {pref_climate} climate.")

        # 7. History / saved affinity
        if saved_cats and dest_cats:
            hist_overlap = dest_cats.intersection(saved_cats)
            if hist_overlap:
                score += weights["history_affinity"] * (len(hist_overlap) / max(1, len(saved_cats)))
                reasons.append(f"Similar to destinations you saved ({', '.join(sorted(hist_overlap))}).")

        # 8. Explicit feedback adjustments
        if dest_id in relevant_ids:
            score += 0.15
            reasons.append("Boosted based on your positive feedback.")
        if dest_id in not_relevant_ids:
            score -= 0.25

        # 9. Metadata completeness, knowledge backing & cold-start curation
        completeness = _compute_completeness(dest)
        score += weights["metadata_completeness"] * completeness
        attraction_count = int(dest.get("attractionCount") or 0)
        if attraction_count > 0:
            score += min(0.04, attraction_count * 0.015)

        if is_cold_start:
            if dest.get("featured"):
                score += 0.10
                reasons.append("Featured published destination for general discovery.")
            if attraction_count > 0 or itinerary_durations:
                reasons.append("Includes published Wanderwise attractions and curated planning knowledge.")
            if not reasons:
                reasons.append("General discovery recommendation based on verified published metadata.")
        elif not reasons:
            reasons.append("Published destination matching your general travel criteria.")

        scored.append(
            {
                "destinationId": dest_id,
                "score": round(max(0.0, score), 4),
                "isColdStart": is_cold_start,
                "budgetComparisonStatus": budget_conv_status or "NONE",
                "reasons": reasons,
            }
        )

    scored.sort(key=lambda x: (-x["score"], x["destinationId"]))

    return {
        "isColdStart": is_cold_start,
        "filteredOutCount": filtered_out_count,
        "recommendations": scored[:limit],
        "algorithm": "weighted_knowledge_scoring_v2",
    }
