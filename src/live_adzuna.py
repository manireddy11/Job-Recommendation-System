from __future__ import annotations

import hashlib
import html
import json
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple

import requests

from src.tokenizer import tokenize

ADZUNA_URL = "https://api.adzuna.com/v1/api/jobs/{country}/search/1"
CACHE_TTL_SECONDS = 900
_CACHE: Dict[str, Tuple[float, List[Dict[str, Any]]]] = {}

_COUNTRY_CODES = {
    "india": "in",
    "united states": "us",
    "usa": "us",
    "us": "us",
    "united kingdom": "gb",
    "uk": "gb",
    "canada": "ca",
    "australia": "au",
    "germany": "de",
    "france": "fr",
    "netherlands": "nl",
    "singapore": "sg",
    "spain": "es",
    "italy": "it",
    "switzerland": "ch",
    "austria": "at",
    "belgium": "be",
    "brazil": "br",
    "mexico": "mx",
    "new zealand": "nz",
    "poland": "pl",
    "south africa": "za",
}


def _strip_html(raw: str) -> str:
    text = html.unescape(re.sub(r"<[^>]+>", " ", raw or ""))
    return re.sub(r"\s+", " ", text).strip()


def _job_id(adzuna_id: Any) -> str:
    return "ADZ_" + hashlib.md5(str(adzuna_id).encode("utf-8")).hexdigest()[:12].upper()


def _map_seniority(title: str, contract: str) -> Tuple[int, str]:
    text = f"{title} {contract}".lower()
    if any(k in text for k in ["director", "executive", "vp", "principal"]):
        return 5, "Principal / Director"
    if any(k in text for k in ["staff", "lead", "manager", "architect"]):
        return 4, "Staff / Lead"
    if any(k in text for k in ["senior", "sr.", "mid-senior"]):
        return 3, "Senior / Mid-Senior"
    if any(k in text for k in ["associate", "mid"]):
        return 2, "Mid / Associate"
    return 1, "Entry / Junior"


def _map_remote(description: str) -> str:
    t = description.lower()
    if "remote" in t or "work from home" in t:
        return "Remote"
    if "hybrid" in t:
        return "Hybrid"
    return "Onsite"


def _search_terms(resume: Dict[str, Any]) -> str:
    title = (resume.get("current_title") or "").split("|")[0].strip()
    if title:
        return title[:80]
    skills = list(resume.get("surface_skills") or [])[:3]
    return " ".join(skills)[:80] or "software engineer"


def _country_code(resume: Dict[str, Any]) -> str:
    return _COUNTRY_CODES.get((resume.get("country") or "").strip().lower(), "in")


def _fetch(app_id: str, app_key: str, country: str, what: str, where: str, limit: int) -> List[Dict[str, Any]]:
    cache_key = hashlib.md5(
        json.dumps([country, what, where, limit], sort_keys=True).encode()
    ).hexdigest()[:16]
    now = time.time()
    hit = _CACHE.get(cache_key)
    if hit and now - hit[0] < CACHE_TTL_SECONDS:
        return hit[1]
    params: Dict[str, Any] = {
        "app_id": app_id,
        "app_key": app_key,
        "what": what,
        "results_per_page": max(1, min(limit, 20)),
        "content-type": "application/json",
    }
    if where:
        params["where"] = where
    resp = requests.get(ADZUNA_URL.format(country=country), params=params, timeout=8)
    if resp.status_code in (401, 403):
        raise RuntimeError("Adzuna rejected the keys (401/403)")
    if resp.status_code == 429:
        raise RuntimeError("Adzuna quota exceeded (429)")
    resp.raise_for_status()
    results = resp.json().get("results", [])
    _CACHE[cache_key] = (now, results)
    return results


def fetch_live_jobs_for_resume(
    resume: Dict[str, Any],
    skill_graph: Any,
    parser: Any,
    limit: int = 20,
) -> List[Dict[str, Any]]:
    app_id = os.getenv("ADZUNA_APP_ID", "")
    app_key = os.getenv("ADZUNA_APP_KEY", "")
    if not app_id or not app_key:
        raise RuntimeError("Adzuna keys not configured (ADZUNA_APP_ID / ADZUNA_APP_KEY)")
    raw = _fetch(
        app_id,
        app_key,
        _country_code(resume),
        _search_terms(resume),
        (resume.get("location") or "").strip(),
        limit,
    )
    jobs: List[Dict[str, Any]] = []
    for r in raw:
        title = (r.get("title") or "Untitled Role").strip()
        company = (r.get("company") or {}).get("display_name") or "Unknown Company"
        location = (r.get("location") or {}).get("display_name") or ""
        desc = _strip_html(r.get("description") or "")[:4000]
        contract = " ".join(x for x in [r.get("contract_time"), r.get("contract_type")] if x)
        combined = f"{title} — {company}\nLocation: {location}\n{contract}\n{desc}"
        if r.get("salary_min") and r.get("salary_max"):
            combined += f"\nSalary: {r['salary_min']} - {r['salary_max']}"
        canon_ids, _ = skill_graph.extract_canonical_skills_with_surface(desc[:2000])
        core_ids = sorted(canon_ids)
        parsed_hc = parser.parse_job(combined).hard_constraints
        sen_lvl, sen_lbl = _map_seniority(title, contract)
        jobs.append(
            {
                "job_id": _job_id(r.get("id")),
                "domain": parser._infer_domain(core_ids),
                "sub_track": "adzuna_live",
                "company": company,
                "title": title,
                "seniority_level": sen_lvl,
                "seniority_label": sen_lbl,
                "location": location,
                "remote_policy": _map_remote(desc),
                "hard_constraints": {
                    "min_years_experience": parsed_hc.min_years_experience,
                    "required_work_auth": parsed_hc.required_work_auth,
                    "required_certification": parsed_hc.required_certification,
                    "required_phd": parsed_hc.required_phd,
                },
                "core_skill_ids": core_ids,
                "preferred_skill_ids": [],
                "surface_core_skills": [
                    skill_graph.ontology[i]["canonical_name"] for i in core_ids if i in skill_graph.ontology
                ][:20],
                "surface_preferred_skills": [],
                "tokens": tokenize(combined, max_tokens=256),
                "jd_text": combined[:4500],
                "url": r.get("redirect_url"),
            }
        )
    return jobs