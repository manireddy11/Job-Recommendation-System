"use client";

import { useEffect, useState } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api";

// Change 1: Locked to backend default weights (no sliders in UI)
const DEFAULT_WEIGHTS = Object.freeze({
  w_e: 0.1,
  w_s: 0.35,
  w_x: 0.25,
  w_t: 0.2,
  w_p: 0.1,
});

const WORK_AUTH_OPTIONS = [
  "Unspecified",
  "US Citizen / Green Card",
  "US H-1B Visa",
  "India Work Authorization",
];

const ADZUNA_COUNTRIES = [
  ["in", "India"],
  ["us", "United States"],
  ["gb", "United Kingdom"],
  ["de", "Germany"],
  ["fr", "France"],
  ["ca", "Canada"],
  ["au", "Australia"],
  ["nl", "Netherlands"],
  ["sg", "Singapore"],
  ["es", "Spain"],
  ["it", "Italy"],
  ["ch", "Switzerland"],
  ["at", "Austria"],
  ["be", "Belgium"],
  ["br", "Brazil"],
  ["mx", "Mexico"],
  ["nz", "New Zealand"],
  ["pl", "Poland"],
  ["za", "South Africa"],
];

const SAMPLE_RESUMES = {
  synonym_swe: `Priya Nair — Bengaluru, India | India Work Authorization
Senior Distributed Systems Engineer with 6 years of experience building scalable APIs and backend search pipelines.
Skills: Python, FastAPI, PostgreSQL, Docker, Kubernetes, AWS, Microservices, System Design.
Certifications: AWS Solutions Architect.
Education: B.Tech in Computer Science.`,
  ineligible_nurse: `Jordan Smith — Boston, MA | US Citizen / Green Card
Clinical Coordinator with 3 years of hospital experience in triage and EHR documentation.
Skills: Patient Triage, Clinical Documentation, EHR Systems, HIPAA Compliance.
Education: B.S. in Health Sciences.`,
};

function ScoreBar({ label, value, inverse = false }) {
  const pct = Math.round((value || 0) * 100);
  let color = "#1d4ed8";
  if (inverse) {
    color = pct >= 60 ? "#b91c1c" : pct >= 30 ? "#b45309" : "#15803d";
  } else {
    color = pct >= 75 ? "#15803d" : pct >= 45 ? "#1d4ed8" : "#b45309";
  }
  return (
    <div className="score-cell">
      <div className="lbl">{label}</div>
      <div className="num" style={{ color }}>
        {pct}%
      </div>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${Math.min(100, Math.max(0, pct))}%`, background: color }} />
      </div>
    </div>
  );
}

function makeProfileDraft(candidate) {
  if (!candidate) return null;
  return {
    name: candidate.name || "",
    current_title: candidate.current_title || "",
    total_experience_years: candidate.total_experience_years ?? 0,
    work_authorization: candidate.work_authorization || "Unspecified",
    location: candidate.location || "",
    country: candidate.country || "",
    education: candidate.education || "",
    certifications: Array.isArray(candidate.certifications) ? candidate.certifications : [],
    canonical_skill_ids: Array.isArray(candidate.canonical_skill_ids) ? candidate.canonical_skill_ids : [],
  };
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState("upload");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  // Tab 1: Upload / Match state
  const [selectedFile, setSelectedFile] = useState(null);
  const [rawText, setRawText] = useState("");
  const [topK, setTopK] = useState(12);
  const [domainFilter, setDomainFilter] = useState("all");
  const [includeIneligible, setIncludeIneligible] = useState(true);
  const [result, setResult] = useState(null);

  // Editable Profile state
  const [profileDraft, setProfileDraft] = useState(null);
  const [skillToAdd, setSkillToAdd] = useState("");
  const [certInput, setCertInput] = useState("");

  // Tab 2: Stored Resumes
  const [resumes, setResumes] = useState([]);

  // Tab 3: Skill Graph
  const [graphSkills, setGraphSkills] = useState([]);
  const [selectedSkill, setSelectedSkill] = useState("");
  const [skillDetail, setSkillDetail] = useState(null);

  // Tab 4: Live Jobs (Adzuna)
  const [liveWhat, setLiveWhat] = useState("");
  const [liveWhere, setLiveWhere] = useState("");
  const [liveCountry, setLiveCountry] = useState("in");
  const [liveResultsPerPage, setLiveResultsPerPage] = useState(20);
  const [liveCandidateId, setLiveCandidateId] = useState("");
  const [liveResult, setLiveResult] = useState(null);

  // Tab 5: Blood Browser
  const [browserSources, setBrowserSources] = useState([]);
  const [selectedPresetIds, setSelectedPresetIds] = useState([]);
  const [browserKeyword, setBrowserKeyword] = useState("");
  const [browserMaxJobs, setBrowserMaxJobs] = useState(8);
  const [customUrlsText, setCustomUrlsText] = useState("");
  const [browserCandidateId, setBrowserCandidateId] = useState("");
  const [browserResult, setBrowserResult] = useState(null);

  const loadResumes = async () => {
    try {
      const res = await fetch(`${API_BASE}/resumes?limit=50`);
      if (!res.ok) return [];
      const data = await res.json();
      const list = data.resumes || data || [];
      setResumes(list);
      if (list.length > 0) {
        if (!liveCandidateId) setLiveCandidateId(list[0].candidate_id);
        if (!browserCandidateId) setBrowserCandidateId(list[0].candidate_id);
      }
      return list;
    } catch {
      return [];
    }
  };

  const loadGraphSkills = async () => {
    try {
      const res = await fetch(`${API_BASE}/graph/skills`);
      if (!res.ok) return;
      const data = await res.json();
      const list = data.skills || data || [];
      setGraphSkills(list);
      if (list.length > 0 && !selectedSkill) {
        setSelectedSkill(list[0].skill_id || list[0].id || "");
      }
    } catch {}
  };

  const loadBrowserSources = async () => {
    try {
      const res = await fetch(`${API_BASE}/jobs/browser/sources`);
      if (!res.ok) return;
      const data = await res.json();
      const list = data.sources || data || [];
      setBrowserSources(list);
      setSelectedPresetIds(list.filter((s) => s.default).map((s) => s.id));
    } catch {}
  };

  useEffect(() => {
    loadResumes();
    loadGraphSkills();
    loadBrowserSources();
  }, []);

  useEffect(() => {
    if (!selectedSkill) return;
    fetch(`${API_BASE}/graph/skill/${encodeURIComponent(selectedSkill)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSkillDetail(d))
      .catch(() => setSkillDetail(null));
  }, [selectedSkill]);

  const applyResult = (data, msg = "") => {
    setResult(data);
    const draft = makeProfileDraft(data.candidate);
    setProfileDraft(draft);
    setCertInput((draft?.certifications || []).join(", "));
    if (msg) setStatusMsg(msg);
    loadResumes();
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setLoading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("top_k", String(topK));
      fd.append("include_ineligible", String(includeIneligible));
      fd.append("domain_filter", domainFilter);
      Object.entries(DEFAULT_WEIGHTS).forEach(([k, v]) => fd.append(k, String(v)));

      const res = await fetch(`${API_BASE}/recommend/upload`, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Upload failed");
      applyResult(data, `Matched jobs for ${selectedFile.name}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleTextMatch = async (txt = rawText) => {
    if (!txt.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/recommend/text`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          raw_text: txt,
          top_k: Number(topK),
          include_ineligible: includeIneligible,
          domain_filter: domainFilter,
          ...DEFAULT_WEIGHTS,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Matching failed");
      applyResult(data, "Resume parsed and matched");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleProfileSave = async () => {
    if (!result?.candidate?.candidate_id || !profileDraft) return;
    setLoading(true);
    setError("");
    try {
      const certs = certInput
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
      const res = await fetch(`${API_BASE}/recommend/profile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidate_id: result.candidate.candidate_id,
          ...profileDraft,
          certifications: certs,
          total_experience_years: Number(profileDraft.total_experience_years) || 0,
          top_k: Number(topK),
          include_ineligible: includeIneligible,
          domain_filter: domainFilter,
          ...DEFAULT_WEIGHTS,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Profile update failed");
      applyResult(data, "Profile updated and jobs re-matched");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRematchCandidate = async (cid) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        top_k: String(topK),
        include_ineligible: String(includeIneligible),
        domain_filter: domainFilter,
      });
      const res = await fetch(`${API_BASE}/recommend/candidate/${cid}?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Re-match failed");
      applyResult(data, "Loaded saved resume matches");
      setActiveTab("upload");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLiveSearch = async () => {
    if (!liveWhat.trim()) return;
    setLoading(true);
    setError("");
    try {
      const list = await loadResumes();
      const targetCid = liveCandidateId || list[0]?.candidate_id;
      if (!targetCid) throw new Error("Upload a resume in Tab 1 before fetching live jobs.");

      const res = await fetch(`${API_BASE}/jobs/live/fetch-and-match`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          what: liveWhat.trim(),
          where: liveWhere.trim(),
          country: liveCountry,
          results_per_page: Number(liveResultsPerPage),
          candidate_id: targetCid,
          top_k: Number(topK),
          include_ineligible: includeIneligible,
          domain_filter: domainFilter,
          ...DEFAULT_WEIGHTS,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Live search failed");
      setLiveResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleBrowserPull = async () => {
    setLoading(true);
    setError("");
    try {
      const list = await loadResumes();
      const targetCid = browserCandidateId || list[0]?.candidate_id;
      if (!targetCid) throw new Error("Upload a resume in Tab 1 before pulling jobs.");

      const customUrls = customUrlsText
        .split("\n")
        .map((u) => u.trim())
        .filter(Boolean);

      const res = await fetch(`${API_BASE}/jobs/browser/pull-and-match`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset_ids: selectedPresetIds,
          custom_urls: customUrls,
          keyword: browserKeyword.trim(),
          max_jobs_per_url: Number(browserMaxJobs),
          candidate_id: targetCid,
          top_k: Number(topK),
          include_ineligible: includeIneligible,
          domain_filter: domainFilter,
          ...DEFAULT_WEIGHTS,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Browser pull failed");
      setBrowserResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const matches = result?.recommendations || result?.matches || [];

  return (
    <div className="container">
      <header className="header">
        <div>
          <h1>Job Recommendation System</h1>
          <p className="subtitle">Cold-start resume matching with explainable skill and qualification checks.</p>
        </div>
      </header>

      {/* Change 2: Top 3-DB stats strip removed */}

      <nav className="tabs">
        {[
          ["upload", "1. Resume Upload & Matches"],
          ["resumes", "2. Stored Resumes"],
          ["graph", "3. Skill Knowledge Graph"],
          ["live", "4. Live Jobs (Adzuna)"],
          ["browser", "5. Job Board URLs"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`tab-btn ${activeTab === id ? "active" : ""}`}
            onClick={() => setActiveTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      {error && (
        <div className="error-box">
          <span>{error}</span>
          <button type="button" className="error-close" onClick={() => setError("")}>
            ×
          </button>
        </div>
      )}

      {statusMsg && (
        <div className="status-box status-ok">
          <span>{statusMsg}</span>
          <button type="button" className="status-close" onClick={() => setStatusMsg("")}>
            ×
          </button>
        </div>
      )}

      {activeTab === "upload" && (
        <>
          <div className="panel grid-2">
            <div>
              <div className="dropzone">
                <input
                  type="file"
                  accept=".pdf,.docx,.txt"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                />
                <div className="btn-row" style={{ justifyContent: "center" }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!selectedFile || loading}
                    onClick={handleUpload}
                  >
                    {loading ? "Matching..." : "Upload & Match Resume"}
                  </button>
                </div>
              </div>

              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Or paste resume text here..."
              />
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!rawText.trim() || loading}
                  onClick={() => handleTextMatch(rawText)}
                >
                  {loading ? "Matching..." : "Match Pasted Text"}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={loading}
                  onClick={() => {
                    setRawText(SAMPLE_RESUMES.synonym_swe);
                    handleTextMatch(SAMPLE_RESUMES.synonym_swe);
                  }}
                >
                  Test SWE Sample
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={loading}
                  onClick={() => {
                    setRawText(SAMPLE_RESUMES.ineligible_nurse);
                    handleTextMatch(SAMPLE_RESUMES.ineligible_nurse);
                  }}
                >
                  Test Nurse Sample
                </button>
              </div>
            </div>

            <div>
              <h3 style={{ marginTop: 0 }}>Match Options</h3>
              <div className="controls-grid">
                <div className="control-item">
                  <label>Top Results</label>
                  <input
                    type="number"
                    min="5"
                    max="50"
                    value={topK}
                    onChange={(e) => setTopK(Number(e.target.value) || 12)}
                  />
                </div>
                <div className="control-item">
                  <label>Domain Filter</label>
                  <select value={domainFilter} onChange={(e) => setDomainFilter(e.target.value)}>
                    <option value="all">All Domains</option>
                    <option value="software_engineering">Software Engineering</option>
                    <option value="ai_ml">AI / ML</option>
                    <option value="finance">Finance</option>
                    <option value="healthcare">Healthcare</option>
                    <option value="sales">Sales</option>
                  </select>
                </div>
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 14, fontSize: "0.86rem" }}>
                <input
                  type="checkbox"
                  checked={includeIneligible}
                  onChange={(e) => setIncludeIneligible(e.target.checked)}
                />
                <span>Include jobs with missing requirements</span>
              </label>

              {/* Change 1: Weight sliders removed — backend defaults apply automatically */}
            </div>
          </div>

          {result && profileDraft && (
            <>
              {/* Change 2: 3-DB receipt-grid and latency-bar removed */}
              <div className="panel profile-edit">
                <div className="label-row">
                  <strong>Confirm or Edit Parsed Profile</strong>
                  <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
                    Editing updates your matches immediately
                  </span>
                </div>

                <div className="edit-grid">
                  <div className="control-item">
                    <label>Name</label>
                    <input
                      type="text"
                      value={profileDraft.name}
                      onChange={(e) => setProfileDraft({ ...profileDraft, name: e.target.value })}
                    />
                  </div>
                  <div className="control-item">
                    <label>Current Title</label>
                    <input
                      type="text"
                      value={profileDraft.current_title}
                      onChange={(e) => setProfileDraft({ ...profileDraft, current_title: e.target.value })}
                    />
                  </div>
                  <div className="control-item">
                    <label>Experience (Years)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={profileDraft.total_experience_years}
                      onChange={(e) =>
                        setProfileDraft({ ...profileDraft, total_experience_years: e.target.value })
                      }
                    />
                  </div>
                  <div className="control-item">
                    <label>Work Authorization</label>
                    <input
                      type="text"
                      list="auth-opts"
                      value={profileDraft.work_authorization}
                      onChange={(e) =>
                        setProfileDraft({ ...profileDraft, work_authorization: e.target.value })
                      }
                    />
                    <datalist id="auth-opts">
                      {WORK_AUTH_OPTIONS.map((opt) => (
                        <option key={opt} value={opt} />
                      ))}
                    </datalist>
                  </div>
                  <div className="control-item">
                    <label>Location</label>
                    <input
                      type="text"
                      value={profileDraft.location}
                      onChange={(e) => setProfileDraft({ ...profileDraft, location: e.target.value })}
                    />
                  </div>
                  <div className="control-item">
                    <label>Certifications (comma-separated)</label>
                    <input
                      type="text"
                      value={certInput}
                      onChange={(e) => setCertInput(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ marginTop: 12 }}>
                  <div className="chip-list">
                    {profileDraft.canonical_skill_ids.map((sid) => (
                      <span key={sid} className="chip chip-editable">
                        {sid}
                        <button
                          type="button"
                          className="chip-remove"
                          onClick={() =>
                            setProfileDraft({
                              ...profileDraft,
                              canonical_skill_ids: profileDraft.canonical_skill_ids.filter((x) => x !== sid),
                            })
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>

                  <div className="skill-add-row">
                    <select value={skill