import React, { useCallback, useEffect, useState } from 'react';
import { bookInfo } from '../Book/Books.js';

// Study admin: roster management and log browsing. Gated by the shared
// ADMIN_TOKEN the server holds; the token lives in sessionStorage so it is gone
// when the tab closes rather than sitting in localStorage on a shared machine.
const API_BASE = process.env.REACT_APP_API_BASE || 'http://localhost:5001';
const TOKEN_KEY = 'jennie.adminToken';

const readToken = () => { try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } };
const saveToken = (t) => { try { sessionStorage.setItem(TOKEN_KEY, t); } catch { /* private mode */ } };
const dropToken = () => { try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ } };

const KB = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

// Log files are written as session_<id>_<stream>.csv, plus a per-participant
// sessions.csv. Anything else (a stray README, older flat session_<id>.csv) lands
// in "other" so it is still reachable through the filter rather than invisible.
const NO_PARTICIPANT = '(top level)';
const streamOf = (name) => {
  const m = String(name).match(/_(events|questions|transcript)\.csv$/i);
  if (m) return m[1].toLowerCase();
  if (/(^|[/\\])sessions\.csv$/i.test(name)) return 'sessions';
  return 'other';
};
const WHEN = (ms) => new Date(ms).toLocaleString();

// Plain names for the raw roster keys and log streams. Anything not listed is
// shown under its own key, since the roster file can hold extra hand-added fields.
const FIELD_LABELS = { user_id: 'Participant ID', parent: 'Parent', child: 'Child', 'parent-figure': 'Parent figure' };
const TYPE_LABELS = { events: 'Events', questions: 'Questions', transcript: 'Transcript', sessions: 'Sessions', other: 'Other' };
const EXPORTS = [
  { type: 'sessions', path: '/api/study-log/download-sessions', file: 'sessions.csv', about: 'One row per reading session: book, start and end time, pages reached.' },
  { type: 'transcript', path: '/api/study-log/download/transcript', file: 'transcript-logs.csv', about: 'What was said, and which line was expected.' },
  { type: 'questions', path: '/api/study-log/download/questions', file: 'questions-logs.csv', about: 'Questions asked and the answers given.' },
  { type: 'events', path: '/api/study-log/download/events', file: 'events-logs.csv', about: 'Detailed activity log: line changes, manual interventions, timing.' },
];
const hint = { fontSize: 13, color: '#666', margin: '0 0 10px' };

// Toggleable chips. Multi-select on purpose: picking questions and transcript
// shows both, rather than the last one clicked.
function FilterRow({ label, options, picked, onToggle, labels = {} }) {
  if (options.length === 0) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
      <span style={{ fontSize: 12, color: '#666', width: 82 }}>{label}</span>
      {options.map((opt) => {
        const on = picked.includes(opt);
        return (
          <button
            key={opt} type="button" onClick={() => onToggle(opt)}
            aria-pressed={on}
            style={{
              fontSize: 12, padding: '3px 10px', borderRadius: 12, cursor: 'pointer',
              border: `1px solid ${on ? '#0d6efd' : '#ccc'}`,
              background: on ? '#0d6efd' : '#fff',
              color: on ? '#fff' : '#333',
            }}
          >{labels[opt] || opt}</button>
        );
      })}
    </div>
  );
}

const DAYS_SHOWN = 14;
const bookTitle = (id) => bookInfo.find((b) => String(b.id) === String(id))?.title || `Book ${id}`;

function BookCircle({ bookId, finished, title }) {
  return (
    <span
      role="img" title={title}
      aria-label={`Book ${bookId}, ${finished ? 'finished' : 'started, not finished'}`}
      style={{
        display: 'inline-block', width: 22, height: 22, lineHeight: '22px', borderRadius: '50%',
        margin: 1, textAlign: 'center', fontSize: 12, fontWeight: 600,
        background: finished ? '#198754' : '#fff', color: finished ? '#fff' : '#000',
        boxShadow: finished ? 'none' : 'inset 0 0 0 2px #e09b00',
      }}
    >{bookId}</span>
  );
}

// One row per participant, one column per day, one circle per book opened that day.
function DailyReading({ roster, progress, th, td }) {
  const [daysBack, setDaysBack] = useState(0);
  // setDate rather than subtracting 24h, so a DST change cannot skip or repeat a day.
  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - daysBack - (DAYS_SHOWN - 1 - i));
    return d;
  });

  const today = new Date().toDateString();
  const shade = (d) => (d.toDateString() === today ? { background: '#eef4ff' } : {});
  const ids = roster.map((r) => r?.user_id ?? r);
  const notFinished = ids.filter((id) => !(progress[id] || [])
    .some((s) => s.finished && new Date(s.startedAt).toDateString() === today));

  return (
    <>
      <h3 style={{ marginTop: 28 }}>Daily reading</h3>
      {ids.length > 0 && (
        <p style={{ margin: '0 0 10px' }}>
          <strong>Today: {ids.length - notFinished.length} of {ids.length} participants finished a book.</strong>
          {notFinished.length > 0 && <> Not yet: {notFinished.join(', ')}</>}
        </p>
      )}
      <div style={{ fontSize: 13, marginBottom: 10 }}>
        <div>
          <BookCircle bookId="#" finished /> finished &nbsp; <BookCircle bookId="#" finished={false} /> started, not finished &nbsp; – no book opened
        </div>
        <div style={{ color: '#666' }}>
          The number is the book. Hover over a circle for times.
          {bookInfo.map((b) => <div key={b.id}>{b.id} = {b.title}</div>)}
        </div>
      </div>
      <button className="btn btn-sm btn-outline-secondary" style={{ marginRight: 8 }}
        onClick={() => setDaysBack(daysBack + DAYS_SHOWN)}>← Previous {DAYS_SHOWN} days</button>
      <button className="btn btn-sm btn-outline-secondary" disabled={daysBack === 0}
        onClick={() => setDaysBack(daysBack - DAYS_SHOWN)}>Next {DAYS_SHOWN} days →</button>
      <div style={{ overflowX: 'auto', marginTop: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>
            <th style={th}>Participant</th>
            {days.map((d) => (
              <th key={d.toDateString()} style={{ ...th, textAlign: 'center', ...shade(d) }}>
                <div style={{ fontWeight: 400, color: '#666' }}>
                  {d.toDateString() === today ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short' })}
                </div>
                {d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </th>
            ))}
            <th style={th}>Days with a finished book</th>
          </tr></thead>
          <tbody>
            {roster.map((r) => {
              const id = r?.user_id ?? r;
              const byDay = days.map((d) => (progress[id] || [])
                .filter((s) => new Date(s.startedAt).toDateString() === d.toDateString()));
              return (
                <tr key={id}>
                  <td style={td}>{id}</td>
                  {byDay.map((sessions, i) => (
                    <td key={days[i].toDateString()} style={{ ...td, textAlign: 'center', ...shade(days[i]) }}>
                      {sessions.length === 0 ? '–' : [...new Set(sessions.map((s) => s.bookId))].sort().map((bookId) => {
                        const opened = sessions.filter((s) => s.bookId === bookId);
                        const lines = opened.map((s) =>
                          `${new Date(s.startedAt).toLocaleTimeString()} – ${s.finished ? 'finished' : 'not finished'}`);
                        return (
                          <BookCircle key={bookId} bookId={bookId} finished={opened.some((s) => s.finished)}
                            title={[bookTitle(bookId), ...lines].join('\n')} />
                        );
                      })}
                    </td>
                  ))}
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    {byDay.filter((sessions) => sessions.some((s) => s.finished)).length} of {DAYS_SHOWN}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function Admin() {
  const [token, setToken] = useState(readToken);
  const [authed, setAuthed] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [roster, setRoster] = useState([]);
  const [files, setFiles] = useState([]);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [newRow, setNewRow] = useState({ user_id: '', parent: '', child: '', 'parent-figure': '' });
  // Within a category the picks are OR'd, across categories AND'd — so
  // [T001] + [questions, transcript] means T001's questions and transcripts.
  const [pickedIds, setPickedIds] = useState([]);
  const [pickedTypes, setPickedTypes] = useState([]);

  const api = useCallback(async (path, options = {}) => {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', 'x-admin-token': token, ...(options.headers || {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
    return data;
  }, [token]);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const [p, l] = await Promise.all([api('/api/admin/participants'), api('/api/admin/logs')]);
      setRoster(p.participants || []);
      setFiles(l.files || []);
      setError('');
      // On its own, so a failure here still leaves the roster and logs usable.
      // null hides the table: stale or empty circles would read as missed days.
      setProgress(null);
      setProgress((await api('/api/admin/progress')).progress || {});
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }, [api]);

  // Verify a stored token before showing the page, so a rotated token surfaces
  // as a login prompt rather than an empty table.
  useEffect(() => {
    if (!token) { setAuthed(false); return; }
    let cancelled = false;
    api('/api/admin/session')
      .then(() => { if (!cancelled) { setAuthed(true); refresh(); } })
      .catch((err) => { if (!cancelled) { setAuthed(false); dropToken(); setError(err.message); } });
    return () => { cancelled = true; };
  }, [token, api, refresh]);

  const signIn = (e) => {
    e.preventDefault();
    setError('');
    saveToken(tokenInput.trim());
    setToken(tokenInput.trim());
    setTokenInput('');
  };

  const signOut = () => { dropToken(); setToken(''); setAuthed(false); setRoster([]); setFiles([]); setProgress(null); };

  const addParticipant = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const body = Object.fromEntries(Object.entries(newRow).filter(([, v]) => String(v).trim()));
      const data = await api('/api/admin/participants', { method: 'POST', body: JSON.stringify(body) });
      setRoster(data.participants || []);
      setNewRow({ user_id: '', parent: '', child: '', 'parent-figure': '' });
      refresh();
    } catch (err) { setError(err.message); }
  };

  const removeParticipant = async (id) => {
    // Irreversible for the roster row, so make them say the id out loud.
    if (!window.confirm(`Remove "${id}" from the roster?\n\nTheir log files stay on disk and can still be downloaded.`)) return;
    setError('');
    try {
      const data = await api(`/api/admin/participants/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setRoster(data.participants || []);
    } catch (err) { setError(err.message); }
  };

  // A plain <a href> cannot carry the token header, so fetch the bytes and hand
  // the browser a blob instead.
  const download = async (path, filename) => {
    setError('');
    try {
      const res = await fetch(`${API_BASE}${path}`, { headers: { 'x-admin-token': token } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `HTTP ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } catch (err) { setError(err.message); }
  };

  const box = { maxWidth: 1000, margin: '40px auto', padding: '0 20px', fontFamily: 'system-ui, sans-serif' };
  const th = { textAlign: 'left', borderBottom: '2px solid #ddd', padding: '6px 8px', fontSize: 13 };
  const td = { borderBottom: '1px solid #eee', padding: '6px 8px', fontSize: 13 };
  const input = { padding: '6px 8px', marginRight: 6, border: '1px solid #ccc', borderRadius: 4 };

  if (!authed) {
    return (
      <div style={{ ...box, maxWidth: 420 }}>
        <h2>Study admin</h2>
        <form onSubmit={signIn}>
          <input
            type="password" style={{ ...input, width: '100%', marginBottom: 10 }}
            placeholder="Admin token" value={tokenInput} autoFocus
            onChange={(e) => setTokenInput(e.target.value)}
          />
          <button className="btn btn-primary" type="submit">Sign in</button>
        </form>
        {error && <p style={{ color: '#b00', marginTop: 12 }}>{error}</p>}
      </div>
    );
  }

  const columns = [...new Set(roster.flatMap((r) => Object.keys(r || {})))];

  // Options come from the files actually present, so a filter can never offer a
  // choice that matches nothing.
  const idOptions = [...new Set(files.map((f) => f.participant || NO_PARTICIPANT))].sort();
  const typeOptions = [...new Set(files.map((f) => streamOf(f.file)))].sort();
  const toggle = (setter) => (value) =>
    setter((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  // An empty category means "no constraint", not "match nothing".
  const visibleFiles = files.filter((f) =>
    (pickedIds.length === 0 || pickedIds.includes(f.participant || NO_PARTICIPANT)) &&
    (pickedTypes.length === 0 || pickedTypes.includes(streamOf(f.file))));

  return (
    <div style={box}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>Study admin</h2>
        <div>
          <button className="btn btn-outline-secondary" onClick={refresh} disabled={busy} style={{ marginRight: 8 }}>
            {busy ? 'Loading…' : 'Refresh'}
          </button>
          <button className="btn btn-outline-secondary" onClick={signOut}>Sign out</button>
        </div>
      </div>
      {error && <p style={{ color: '#b00' }}>{error}</p>}

      {progress && <DailyReading roster={roster} progress={progress} th={th} td={td} />}

      <h3 style={{ marginTop: 36 }}>Participants ({roster.length})</h3>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr>{columns.map((c) => <th key={c} style={th}>{FIELD_LABELS[c] || c}</th>)}<th style={th} /></tr></thead>
        <tbody>
          {roster.map((r) => (
            <tr key={r.user_id}>
              {columns.map((c) => <td key={c} style={td}>{String(r?.[c] ?? '')}</td>)}
              <td style={{ ...td, textAlign: 'right' }}>
                <button className="btn btn-sm btn-outline-danger" onClick={() => removeParticipant(r.user_id)}>Remove</button>
              </td>
            </tr>
          ))}
          {roster.length === 0 && <tr><td style={td} colSpan={columns.length + 1}>Roster is empty.</td></tr>}
        </tbody>
      </table>

      <form onSubmit={addParticipant} style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 6 }}>
        {Object.entries(FIELD_LABELS).map(([f, label]) => (
          <label key={f} style={{ fontSize: 12, color: '#666' }}>
            {label}{f === 'user_id' ? ' (required)' : ''}<br />
            <input
              style={input} value={newRow[f]}
              onChange={(e) => setNewRow({ ...newRow, [f]: e.target.value })}
              required={f === 'user_id'}
            />
          </label>
        ))}
        <button className="btn btn-primary" type="submit">Add participant</button>
      </form>

      <h3 style={{ marginTop: 36 }}>Download data</h3>
      <p style={hint}>Each file combines all participants.</p>
      {EXPORTS.map((x) => (
        <div key={x.type} style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8, fontSize: 13 }}>
          <button className="btn btn-sm btn-outline-secondary" style={{ width: 110, flexShrink: 0 }}
            onClick={() => download(x.path, x.file)}>{TYPE_LABELS[x.type]}</button>
          <span>{x.about}</span>
        </div>
      ))}

      <details style={{ margin: '24px 0 40px' }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600, marginBottom: 12 }}>
        Individual log files ({visibleFiles.length}{visibleFiles.length !== files.length ? ` of ${files.length}` : ''})
      </summary>

      <div style={{ marginBottom: 12 }}>
        <FilterRow label="Participant" options={idOptions} picked={pickedIds} onToggle={toggle(setPickedIds)} />
        <FilterRow label="Type" options={typeOptions} picked={pickedTypes} onToggle={toggle(setPickedTypes)} labels={TYPE_LABELS} />
        {(pickedIds.length > 0 || pickedTypes.length > 0) && (
          <button className="btn btn-sm btn-link" style={{ padding: 0 }}
            onClick={() => { setPickedIds([]); setPickedTypes([]); }}>
            Clear filters
          </button>
        )}
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr><th style={th}>Participant</th><th style={th}>Type</th><th style={th}>File</th><th style={th}>Size</th><th style={th}>Modified</th><th style={th} /></tr></thead>
        <tbody>
          {visibleFiles.map((f) => (
            <tr key={f.file}>
              <td style={td}>{f.participant || '—'}</td>
              <td style={td}>{TYPE_LABELS[streamOf(f.file)]}</td>
              <td style={td}>{f.file}</td>
              <td style={td}>{KB(f.bytes)}</td>
              <td style={td}>{WHEN(f.modified)}</td>
              <td style={{ ...td, textAlign: 'right' }}>
                <button className="btn btn-sm btn-outline-secondary"
                  onClick={() => download(`/api/admin/logs/download?file=${encodeURIComponent(f.file)}`, f.file.replace(/[/\\]/g, '_'))}>
                  Download
                </button>
              </td>
            </tr>
          ))}
          {visibleFiles.length === 0 && (
            <tr><td style={td} colSpan={6}>
              {files.length === 0 ? 'No log files yet.' : 'No files match these filters.'}
            </td></tr>
          )}
        </tbody>
      </table>
      </details>
    </div>
  );
}
