"use client";

import { useEffect, useState } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api";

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

function getMatchTier(item) {
  const eligible = item.eligible !== undefined ? Boolean(item.eligible) : (item.eligibility_score ?? 1) > 0;
  const pct = Math.round((item.final_rank_score || 0) * 100);
  if (!eligible) {
    return { label: "Missing requirement", badgeClass: "badge-bad", eligible: false };
  }
  if (pct >= 75) {
    return { label: `Strong Match · ${pct}%`, badgeClass: "badge-ok", eligible: true };
  }
  if (pct >= 55) {
    return { label: `Good Match · ${pct}%`, badgeClass: "badge-info", eligible: true };
  }
  return { label: `Stretch Role · ${pct}%`, badgeClass: "badge-warn", eligible: true };
}

function buildTransferLine(item) {
  const transfers = item.transferable_matches || [];
  if (!transfers.length) return "";
  const sorted = [...transfers].sort(
    (a, b) => (b.transfer_weight || b.weight || 0) - (a.transfer_weight || a.weight || 0)
  );
  const top = sorted[0];
  const from = top.candidate_skill || top.from_skill || top.source_skill || "related";
  const to = top.job_skill || top.to_skill || top.target_skill || "this role";
  if (sorted.length === 1) {
    return `Your ${from} experience counts toward ${to}`;
  }
  return `Your ${from} experience counts toward ${to} (+${sorted.length - 1} more related skill${sorted.length - 1 > 1 ? "s" : ""})`;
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

  // Upload & match state
  const [selectedFile, setSelectedFile] = useState(null);
  const [rawText, setRawText] = useState("");
  const [topK, setTopK] = useState(12);
  const [domainFilter, setDomainFilter] = useState("all");
  const [includeIneligible, setIncludeIneligible] = useState(true);
  const [result, setResult] = useState(null);

  // Editable profile state
  const [profileDraft, setProfileDraft] = useState(null);
  const [skillCatalog, setSkillCatalog] = useState([]);
  const [skillToAdd, setSkillToAdd] = useState("");
  const [certInput, setCertInput] = useState("");

  // Stored resumes
  const [resumes, setResumes] = useState([]);

  // Live jobs (Adzuna)
  const [liveWhat, setLiveWhat] = useState("");
  const [liveWhere, setLiveWhere] = useState("");
  const [liveCountry, setLiveCountry] = useState("in");
  const [liveResultsPerPage, setLiveResultsPerPage] = useState(20);
  const [liveCandidateId, setLiveCandidateId] = useState("");
  const [liveResult, setLiveResult] = useState(null);

  // Blood Browser URLs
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

  useEffect(() => {
    loadResumes();
    fetch(`${API_BASE}/graph/skills`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSkillCatalog(d?.skills || d || []))
      .catch(() => {});
    fetch(`${API_BASE}/jobs/browser/sources`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = d?.sources || d || [];
        setBrowserSources(list);
        setSelectedPresetIds(list.filter((s) => s.default).map((s) => s.id));
      })
      .catch(() => {});
  }, []);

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

      <nav className="tabs">
        {[
          ["upload", "1. Resume Upload & Matches"],
          ["resumes", "2. Stored Resumes"],
          ["live", "3. Live Jobs (Adzuna)"],
          ["browser", "4. Job Board URLs"],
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
            </div>
          </div>

          {result && profileDraft && (
            <>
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
                    <select value={skillToAdd} onChange={(e) => setSkillToAdd(e.target.value)}>
                      <option value="">Add a skill...</option>
                      {skillCatalog.map((s) => (
                        <option key={s.skill_id || s.id} value={s.skill_id || s.id}>
                          {s.name || s.skill_id || s.id}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        if (!skillToAdd || profileDraft.canonical_skill_ids.includes(skillToAdd)) return;
                        setProfileDraft({
                          ...profileDraft,
                          canonical_skill_ids: [...profileDraft.canonical_skill_ids, skillToAdd],
                        });
                        setSkillToAdd("");
                      }}
                    >
                      Add Skill
                    </button>
                    <button type="button" className="btn btn-primary" disabled={loading} onClick={handleProfileSave}>
                      {loading ? "Updating..." : "Save & Re-Match"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="results-heading">
                <h2 style={{ margin: 0 }}>Matched Jobs ({matches.length})</h2>
              </div>

              {matches.map((m, idx) => {
                const job = m.job || m;
                const tier = getMatchTier(m);
                const transferLine = buildTransferLine(m);
                const failures = m.eligibility_reasons || m.hard_rule_failures || [];
                const warnings = m.soft_warnings || [];

                return (
                  <div key={job.job_id || idx} className={`job-card ${tier.eligible ? "eligible" : "ineligible"}`}>
                    <div className="job-top">
                      <div>
                        <h3 style={{ margin: "0 0 4px" }}>{job.title}</h3>
                        <div style={{ fontSize: "0.86rem", color: "var(--muted)" }}>
                          <strong>{job.company}</strong> · {job.location || "Remote / Flexible"}
                        </div>
                      </div>
                      <span className={`badge ${tier.badgeClass}`}>{tier.label}</span>
                    </div>

                    <div className="skill-match-grid" style={{ marginTop: 12 }}>
                      <div className="skill-match-row">
                        <span className="skill-label ok">Matched:</span>
                        {(m.matched_core_skills || []).map((s) => (
                          <span key={s} className="chip" style={{ background: "var(--ok-bg)", color: "var(--ok)" }}>
                            ✓ {s}
                          </span>
                        ))}
                      </div>
                      <div className="skill-match-row">
                        <span className="skill-label bad">To build:</span>
                        {(m.missing_core_skills || []).map((s) => (
                          <span key={s} className="chip">{s}</span>
                        ))}
                      </div>
                    </div>

                    {transferLine && (
                      <div
                        style={{
                          marginTop: 10,
                          padding: "7px 10px",
                          borderRadius: 8,
                          background: "var(--primary-soft)",
                          color: "var(--primary)",
                          fontSize: "0.82rem",
                          fontWeight: 600,
                        }}
                      >
                        {transferLine}
                      </div>
                    )}

                    {!tier.eligible && failures.length > 0 && (
                      <div className="ineligible-note">
                        <strong>Missing requirement:</strong> {failures.join(" · ")}
                      </div>
                    )}

                    {warnings.length > 0 && (
                      <div className="warning-box">{warnings.join(" · ")}</div>
                    )}

                    {(m.detailed_explanation || []).length > 0 && (
                      <ul style={{ margin: "10px 0 0", paddingLeft: 18, fontSize: "0.84rem", color: "var(--muted)" }}>
                        {m.detailed_explanation.slice(0, 3).map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </>
      )}

      {activeTab === "resumes" && (
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>Stored Resumes ({resumes.length})</h2>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Title</th>
                <th>Domain</th>
                <th>Exp (yrs)</th>
                <th>Work Auth</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {resumes.map((r) => (
                <tr key={r.candidate_id}>
                  <td>{r.name}</td>
                  <td>{r.current_title}</td>
                  <td>{r.domain}</td>
                  <td>{r.total_experience_years}</td>
                  <td>{r.work_authorization}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={loading}
                      onClick={() => handleRematchCandidate(r.candidate_id)}
                    >
                      Re-Match Jobs
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === "live" && (
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>Live Jobs (Adzuna API)</h2>
          <div className="edit-grid">
            <div className="control-item">
              <label>Keywords</label>
              <input type="text" value={liveWhat} onChange={(e) => setLiveWhat(e.target.value)} placeholder="e.g. Python Developer" />
            </div>
            <div className="control-item">
              <label>Location (optional)</label>
              <input type="text" value={liveWhere} onChange={(e) => setLiveWhere(e.target.value)} placeholder="e.g. Bengaluru" />
            </div>
            <div className="control-item">
              <label>Country</label>
              <select value={liveCountry} onChange={(e) => setLiveCountry(e.target.value)}>
                {ADZUNA_COUNTRIES.map(([code, name]) => (
                  <option key={code} value={code}>{name}</option>
                ))}
              </select>
            </div>
            <div className="control-item">
              <label>Target Resume</label>
              <select value={liveCandidateId} onChange={(e) => setLiveCandidateId(e.target.value)}>
                {resumes.map((r) => (
                  <option key={r.candidate_id} value={r.candidate_id}>{r.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-primary" disabled={loading || !liveWhat.trim()} onClick={handleLiveSearch}>
              {loading ? "Fetching..." : "Fetch & Match Live Jobs"}
            </button>
          </div>

          {liveResult && (
            <div style={{ marginTop: 18 }}>
              {(liveResult.recommendations || liveResult.matches || []).map((m, i) => {
                const job = m.job || m;
                return (
                  <div key={job.job_id || i} className="job-card">
                    <strong>{job.title}</strong> — {job.company} ({job.location})
                    {job.redirect_url && (
                      <div>
                        <a className="live-job-link" href={job.redirect_url} target="_blank" rel="noreferrer">
                          Open Posting
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === "browser" && (
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>Pull Jobs from Career URLs</h2>
          <div className="chip-list" style={{ marginBottom: 12 }}>
            {browserSources.map((src) => (
              <label key={src.id} className="chip" style={{ cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={selectedPresetIds.includes(src.id)}
                  onChange={() =>
                    setSelectedPresetIds((prev) =>
                      prev.includes(src.id) ? prev.filter((x) => x !== src.id) : [...prev, src.id]
                    )
                  }
                />{" "}
                {src.name || src.id}
              </label>
            ))}
          </div>

          <div className="edit-grid">
            <div className="control-item">
              <label>Keyword Filter (optional)</label>
              <input type="text" value={browserKeyword} onChange={(e) => setBrowserKeyword(e.target.value)} />
            </div>
            <div className="control-item">
              <label>Target Resume</label>
              <select value={browserCandidateId} onChange={(e) => setBrowserCandidateId(e.target.value)}>
                {resumes.map((r) => (
                  <option key={r.candidate_id} value={r.candidate_id}>{r.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ marginTop: 12 }}>
            <textarea
              style={{ minHeight: 90 }}
              value={customUrlsText}
              onChange={(e) => setCustomUrlsText(e.target.value)}
              placeholder="Optional custom URLs (one per line)"
            />
          </div>

          <div className="btn-row">
            <button type="button" className="btn btn-primary" disabled={loading} onClick={handleBrowserPull}>
              {loading ? "Pulling..." : "Pull & Match Jobs"}
            </button>
          </div>

          {browserResult && (
            <div style={{ marginTop: 18 }}>
              {(browserResult.recommendations || browserResult.matches || []).map((m, i) => {
                const job = m.job || m;
                return (
                  <div key={job.job_id || i} className="job-card">
                    <strong>{job.title}</strong> — {job.company}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}