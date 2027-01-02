/* PR 5: Consumer Job-Board Theme Polish */
:root {
  --bg: #f6f7f9;
  --border: #dde2ea;
  --text: #14213d;
  --muted: #4a5568;
  --primary: #0f62fe;
  --primary-soft: #eef4ff;
  --ok: #0e9f6e;
  --ok-bg: #ecfdf5;
}

.job-card {
  transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease;
}

.job-card:hover {
  border-color: #b8c4d6;
  box-shadow: 0 4px 14px rgba(20, 33, 61, 0.06);
}

.btn-primary:hover:not(:disabled) {
  background: #0043ce;
  border-color: #0043ce;
}

.badge {
  letter-spacing: 0.01em;
}