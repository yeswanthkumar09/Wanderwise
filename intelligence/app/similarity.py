"""Content-based destination similarity using scikit-learn cosine similarity."""

from typing import Any, Dict, List
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity


def _build_vocabulary(destinations: List[Dict[str, Any]]) -> List[str]:
    tokens = set()
    for d in destinations:
        for c in d.get("categories") or []:
            tokens.add(f"cat:{str(c).upper()}")
        for tag in (list(d.get("activityTags") or []) + list(d.get("attractionActivityTags") or [])):
            if str(tag).strip():
                tokens.add(f"act:{str(tag).strip().lower()}")
        if d.get("destinationType"):
            tokens.add(f"type:{str(d['destinationType']).upper()}")
        if d.get("budgetLevel"):
            tokens.add(f"budget:{str(d['budgetLevel']).upper()}")
        if d.get("country"):
            tokens.add(f"country:{str(d['country']).lower()}")
        for bt in d.get("bestTimeToVisit") or []:
            tokens.add(f"season:{str(bt).upper()}")
        for lang in d.get("languages") or []:
            tokens.add(f"lang:{str(lang).lower()}")
        if d.get("climate"):
            tokens.add(f"climate:{str(d['climate']).lower()}")
    return sorted(tokens)


def _vectorize(dest: Dict[str, Any], vocab_index: Dict[str, int]) -> np.ndarray:
    vec = np.zeros(len(vocab_index), dtype=float)
    for c in dest.get("categories") or []:
        key = f"cat:{str(c).upper()}"
        if key in vocab_index:
            vec[vocab_index[key]] = 2.0
    for tag in (list(dest.get("activityTags") or []) + list(dest.get("attractionActivityTags") or [])):
        key = f"act:{str(tag).strip().lower()}"
        if key in vocab_index:
            vec[vocab_index[key]] = 1.4
    if dest.get("destinationType"):
        key = f"type:{str(dest['destinationType']).upper()}"
        if key in vocab_index:
            vec[vocab_index[key]] = 1.5
    if dest.get("budgetLevel"):
        key = f"budget:{str(dest['budgetLevel']).upper()}"
        if key in vocab_index:
            vec[vocab_index[key]] = 0.85
    if dest.get("country"):
        key = f"country:{str(dest['country']).lower()}"
        if key in vocab_index:
            vec[vocab_index[key]] = 1.0
    for bt in dest.get("bestTimeToVisit") or []:
        key = f"season:{str(bt).upper()}"
        if key in vocab_index:
            vec[vocab_index[key]] = 1.0
    for lang in d_langs(dest):
        key = f"lang:{str(lang).lower()}"
        if key in vocab_index:
            vec[vocab_index[key]] = 0.75
    if dest.get("climate"):
        key = f"climate:{str(dest['climate']).lower()}"
        if key in vocab_index:
            vec[vocab_index[key]] = 1.0
    return vec


def d_langs(dest: Dict[str, Any]) -> List[str]:
    return dest.get("languages") or []


def find_similar_destinations(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Computes cosine similarity between a source destination and published candidates."""
    source = payload.get("source") or {}
    candidates = payload.get("candidates") or []
    limit = int(payload.get("limit") or 6)
    source_id = str(source.get("id") or "")

    filtered_candidates = [c for c in candidates if str(c.get("id") or "") != source_id]
    if not source_id or not filtered_candidates:
        return {"similar": [], "algorithm": "cosine_metadata_similarity_v1"}

    all_items = [source] + filtered_candidates
    vocab = _build_vocabulary(all_items)
    if not vocab:
        return {"similar": [], "algorithm": "cosine_metadata_similarity_v1"}

    vocab_index = {tok: idx for idx, tok in enumerate(vocab)}
    source_vec = _vectorize(source, vocab_index).reshape(1, -1)
    if np.linalg.norm(source_vec) == 0:
        return {"similar": [], "algorithm": "cosine_metadata_similarity_v1"}

    cand_matrix = np.vstack([_vectorize(c, vocab_index) for c in filtered_candidates])
    sims = cosine_similarity(source_vec, cand_matrix)[0]

    src_cats = {str(c).upper() for c in (source.get("categories") or [])}
    src_acts = {
        str(t).strip().lower()
        for t in (list(source.get("activityTags") or []) + list(source.get("attractionActivityTags") or []))
        if str(t).strip()
    }
    src_budget_level = (source.get("budgetLevel") or "").strip().upper()
    src_seasons = {str(s).upper() for s in (source.get("bestTimeToVisit") or [])}
    src_country = (source.get("country") or "").strip().lower()

    results = []
    for idx, cand in enumerate(filtered_candidates):
        score = float(sims[idx])
        if score <= 0:
            continue

        reasons: List[str] = []
        cand_cats = {str(c).upper() for c in (cand.get("categories") or [])}
        shared_cats = sorted(src_cats.intersection(cand_cats))
        if shared_cats:
            reasons.append(f"Shares categories: {', '.join(shared_cats)}.")
        cand_acts = {
            str(t).strip().lower()
            for t in (list(cand.get("activityTags") or []) + list(cand.get("attractionActivityTags") or []))
            if str(t).strip()
        }
        shared_acts = sorted(src_acts.intersection(cand_acts))
        if shared_acts:
            reasons.append(f"Shares activities: {', '.join(shared_acts)}.")
        if src_budget_level and src_budget_level == (cand.get("budgetLevel") or "").strip().upper():
            reasons.append(f"Similar {src_budget_level.lower()} budget tier.")
        if source.get("destinationType") and source.get("destinationType") == cand.get("destinationType"):
            reasons.append(f"Same destination type ({cand['destinationType']}).")
        if src_country and (cand.get("country") or "").strip().lower() == src_country:
            reasons.append(f"Located in {cand.get('country')}.")
        shared_seasons = sorted(src_seasons.intersection({str(s).upper() for s in (cand.get("bestTimeToVisit") or [])}))
        if shared_seasons:
            reasons.append(f"Best visited in {', '.join(shared_seasons)}.")
        if not reasons:
            reasons.append("Similar overall destination profile.")

        results.append(
            {
                "destinationId": str(cand["id"]),
                "similarityScore": round(score, 4),
                "reasons": reasons,
            }
        )

    results.sort(key=lambda x: (-x["similarityScore"], x["destinationId"]))
    return {
        "similar": results[:limit],
        "algorithm": "cosine_metadata_similarity_v2",
    }
