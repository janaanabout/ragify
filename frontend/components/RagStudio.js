import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
const STORAGE_KEY = 'rag_pipeline_settings';

function formatSliderBadge(p, value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  if (p.step != null && p.step < 1) {
    return p.unit ? `${num.toFixed(1)} ${p.unit}` : num.toFixed(1);
  }
  if (p.unit) return `${num} ${p.unit}`;
  return String(num);
}

function ParamRow({ param, value, onChange }) {
  const label = (
    <>
      {param.label} <span className="param-tech">({param.technical_key})</span>
      <span className="param-tooltip-wrap">
        <button
          type="button"
          className="param-info-btn"
          aria-label={`More about ${param.technical_key}`}
        >
          ?
        </button>
        <span className="param-tooltip-popup" role="tooltip">{param.tooltip}</span>
      </span>
    </>
  );

  if (param.control === 'select') {
    const opt = param.options?.find((o) => o.value === value) || param.options?.[0];
    return (
      <div className="param-card">
        <div className="param-card-header">
          <div>
            <h3 className="param-label">{label}</h3>
            <p className="param-hint">{param.hint}</p>
          </div>
        </div>
        <select
          className="param-select"
          value={value}
          onChange={(e) => onChange(param.technical_key, e.target.value)}
          aria-label={`${param.label}, ${param.technical_key}`}
        >
          {(param.options || []).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {opt?.description ? <p className="option-description">{opt.description}</p> : null}
      </div>
    );
  }

  const num = Number(value);
  return (
    <div className="param-card">
      <div className="param-card-header">
        <div>
          <h3 className="param-label">{label}</h3>
          <p className="param-hint">{param.hint}</p>
        </div>
        <span className="param-value-badge" aria-live="polite">
          {formatSliderBadge(param, num)}
        </span>
      </div>
      <input
        type="range"
        className="param-slider"
        min={param.min}
        max={param.max}
        step={param.step}
        value={num}
        onChange={(e) => onChange(param.technical_key, e.target.value)}
        aria-valuemin={param.min}
        aria-valuemax={param.max}
        aria-valuenow={num}
        aria-label={`${param.label}, ${param.technical_key}`}
      />
    </div>
  );
}

function ChatMeta({ detail }) {
  if (!detail) return null;
  const qp = detail.query_parameters || {};
  const ip = detail.index_parameters || {};
  const rm = detail.retrieval_metadata || {};
  return (
    <details className="chat-meta-details">
      <summary>What shaped this answer</summary>
      <ul className="chat-meta-kv">
        <li>
          <strong>Query:</strong> top_k = {qp.top_k ?? '—'}, max_context_chars = {qp.max_context_chars ?? '—'},
          temperature = {qp.temperature != null ? Number(qp.temperature).toFixed(1) : '—'}
        </li>
        {rm.context_chars_used != null ? (
          <li>
            <strong>Context sent to LLM:</strong> {rm.context_chars_used} chars
            {rm.context_truncated ? ' (truncated)' : ''} / cap {rm.max_context_chars ?? '—'}
          </li>
        ) : null}
        {ip.embedding_model != null ? (
          <li>
            <strong>Index (last rebuild):</strong> embedding_model = {String(ip.embedding_model)}
          </li>
        ) : null}
        {ip.chunk_size != null ? (
          <li>
            <strong>Index:</strong> chunk_size = {ip.chunk_size}, chunk_overlap = {ip.chunk_overlap ?? '—'}
          </li>
        ) : null}
        {ip.vector_backend ? (
          <li>
            <strong>Vector DB:</strong> {ip.vector_backend}
          </li>
        ) : null}
        {detail.llm_model ? (
          <li>
            <strong>LLM:</strong> {detail.llm_model}
          </li>
        ) : (
          <li>
            <strong>LLM:</strong> not configured (set GROQ_API_KEY for generated answers)
          </li>
        )}
        <li>
          <strong>Retrieval:</strong> {rm.passages_returned ?? 0} passage(s); L2 distances:{' '}
          {Array.isArray(rm.distances_l2) && rm.distances_l2.length
            ? rm.distances_l2.map((d) => Number(d).toFixed(3)).join(', ')
            : '—'}
        </li>
        {rm.how_to_interpret ? (
          <li style={{ marginTop: '0.35rem' }}>
            <em>{rm.how_to_interpret}</em>
          </li>
        ) : null}
      </ul>
    </details>
  );
}

export default function RagStudio({ token, userEmail, companyName }) {
  const [meta, setMeta] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [values, setValues] = useState({});
  const [savedValues, setSavedValues] = useState(null);
  const [configSaved, setConfigSaved] = useState(false);
  const [files, setFiles] = useState(null);
  const [uploadMsg, setUploadMsg] = useState('');
  const [ingestMsg, setIngestMsg] = useState('');
  const [ingesting, setIngesting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [querying, setQuerying] = useState(false);
  const sampleQuestions = [
    'What is our refund policy?',
    'Summarize onboarding steps',
    'What does this contract say about renewal?',
  ];

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API}/pipeline/parameters`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (cancelled) return;
        setMeta(data);
        const init = {};
        (data.parameters || []).forEach((p) => {
          init[p.technical_key] = p.default;
        });
        let merged = { ...init };
        let hadStoredConfig = false;
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const saved = JSON.parse(raw);
            merged = { ...init, ...saved };
            hadStoredConfig = true;
          }
        } catch (_) {
          /* ignore */
        }
        setValues(merged);
        if (hadStoredConfig) {
          setSavedValues({ ...merged });
          setConfigSaved(true);
        } else {
          setSavedValues(null);
          setConfigSaved(false);
        }
      } catch (e) {
        if (!cancelled) setLoadError(e.message || 'Failed to load settings');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const paramsBySection = useMemo(() => {
    const m = { load: [], embed: [], store: [], retrieve: [] };
    if (!meta?.parameters) return m;
    meta.parameters.forEach((p) => {
      const sid = p.section_id;
      if (m[sid]) m[sid].push(p);
    });
    return m;
  }, [meta]);

  const isDirty = useMemo(() => {
    if (savedValues == null || !meta?.parameters) return false;
    return meta.parameters.some((p) => values[p.technical_key] !== savedValues[p.technical_key]);
  }, [values, savedValues, meta]);

  const setVal = useCallback((key, raw) => {
    setValues((prev) => ({
      ...prev,
      [key]: key === 'embedding_model' ? raw : Number(raw),
    }));
  }, []);

  const saveConfiguration = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(values));
    } catch (_) {
      /* ignore */
    }
    setSavedValues({ ...values });
    setConfigSaved(true);
  }, [values]);

  const resetDefaults = useCallback(() => {
    if (!meta?.parameters) return;
    const init = {};
    meta.parameters.forEach((p) => {
      init[p.technical_key] = p.default;
    });
    setValues(init);
  }, [meta]);

  const uploadFiles = async () => {
    if (!files || files.length === 0) {
      setUploadMsg('Choose one or more files first.');
      return;
    }
    setUploadMsg('');
    setUploading(true);
    try {
      const fd = new FormData();
      for (let i = 0; i < files.length; i++) fd.append('files', files[i]);
      const res = await fetch(`${API}/upload`, { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
      setUploadMsg(`${(data.files || []).length} files uploaded`);
    } catch (e) {
      setUploadMsg(e.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const runIngest = async () => {
    setIngestMsg('');
    setIngesting(true);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const body = {
        chunk_size: values.chunk_size,
        chunk_overlap: values.chunk_overlap,
        embedding_model: values.embedding_model,
      };
      const res = await fetch(`${API}/ingest`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || data.message || `HTTP ${res.status}`);
      setIngestMsg('Knowledge base rebuilt. Ready for questions');
      setChatOpen(true);
    } catch (e) {
      setIngestMsg(e.message || 'Rebuild failed');
    } finally {
      setIngesting(false);
    }
  };

  const sendChat = async () => {
    const q = chatInput.trim();
    if (!q) return;
    setChatInput('');
    setQuerying(true);
    setMessages((m) => [...m, { role: 'user', text: q }]);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${API}/query`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          question: q,
          top_k: values.top_k,
          max_context_chars: values.max_context_chars,
          temperature: values.temperature,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || data.message || `HTTP ${res.status}`);
      const text = data.answer || data.note || 'No answer text returned.';
      setMessages((m) => [...m, { role: 'assistant', text, detail: data }]);
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', text: e.message || 'Request failed.', detail: null }]);
    } finally {
      setQuerying(false);
    }
  };

  if (loadError) {
    return (
      <div className="status-banner error" role="alert">
        Could not load pipeline ({loadError}). Is the API running at {API}?
      </div>
    );
  }

  if (!meta) {
    return <div className="status-banner info">Loading studio…</div>;
  }

  const diagram = meta.diagram || [];
  const sections = meta.sections || [];

  return (
    <>
      <div className="rag-diagram" role="img" aria-label="RAG pipeline: load, embed, store, retrieve">
        {diagram.map((step, i) => (
          <Fragment key={step.id}>
            {i > 0 ? (
              <span className="rag-diagram-arrow" aria-hidden="true">
                →
              </span>
            ) : null}
            <div className="rag-diagram-step">
              <strong>{step.label}</strong>
              <span>{step.blurb}</span>
            </div>
          </Fragment>
        ))}
      </div>

      {sections.map((sec) => (
        <section key={sec.id} className="phase-block" aria-labelledby={`sec-${sec.id}`}>
          <header className="phase-header">
            <h2 id={`sec-${sec.id}`}>{sec.title}</h2>
            <p>{sec.subtitle}</p>
          </header>

          {sec.id === 'load' ? (
            <>
              <div className="upload-drop-zone">
                <input type="file" multiple onChange={(e) => setFiles(e.target.files)} />
              </div>
              <div className="pipeline-actions" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
                <button type="button" className="btn btn-primary" disabled={uploading} onClick={uploadFiles}>
                  {uploading ? 'Uploading…' : 'Upload files'}
                </button>
              </div>
              {uploadMsg ? (
                <div
                  className={`status-banner ${uploadMsg.includes('fail') || uploadMsg.includes('Choose') ? 'error' : 'success'}`}
                >
                  {uploadMsg}
                </div>
              ) : null}
            </>
          ) : null}

          {sec.id === 'embed'
            ? (paramsBySection.embed || []).map((p) => (
                <ParamRow key={p.id} param={p} value={values[p.technical_key] ?? p.default} onChange={setVal} />
              ))
            : null}

          {sec.id === 'store' ? (
            <>
              <div className="static-section-card">
                Chunks are stored as numbers. Rebuild the database after you change options above.
              </div>
              <div className="pipeline-actions" style={{ borderTop: 'none', paddingTop: 0 }}>
                <button type="button" className="btn btn-primary" disabled={ingesting} onClick={runIngest}>
                  {ingesting ? 'Rebuilding…' : 'Rebuild vector index'}
                </button>
              </div>
              {ingestMsg ? (
                <div
                  className={`status-banner ${ingestMsg.includes('fail') || ingestMsg.toLowerCase().includes('error') ? 'error' : 'success'}`}
                >
                  {ingestMsg}
                </div>
              ) : null}
            </>
          ) : null}

          {sec.id === 'retrieve'
            ? (paramsBySection.retrieve || []).map((p) => (
                <ParamRow key={p.id} param={p} value={values[p.technical_key] ?? p.default} onChange={setVal} />
              ))
            : null}
        </section>
      ))}

      <div className="save-bar">
        <button type="button" className="btn btn-primary" onClick={saveConfiguration}>
          Save configuration
        </button>
        <button type="button" className="btn btn-ghost" onClick={resetDefaults}>
          Reset defaults
        </button>
        <span className="save-hint">
          {!configSaved
            ? 'Click Save configuration to lock in your choices.'
            : isDirty
              ? 'You have unsaved changes.'
              : 'Configuration saved.'}
        </span>
      </div>

      {(userEmail || companyName) && (
        <p style={{ color: 'var(--muted)', fontSize: '0.88rem', marginTop: '1rem' }}>
          {userEmail ? (
            <>
              Signed in as <strong style={{ color: 'var(--text)' }}>{userEmail}</strong>
            </>
          ) : null}
          {companyName ? (
            <>
              {userEmail ? ' · ' : null}
              <strong>{companyName}</strong>
            </>
          ) : null}
        </p>
      )}

      <button
        type="button"
        className="chat-fab"
        title="Toggle chat"
        aria-label="Toggle chat assistant"
        onClick={() => setChatOpen((o) => !o)}
      >
        💬
      </button>

      <div className={`chat-panel${chatOpen ? ' chat-panel-open' : ''}`} role="dialog" aria-label="Chat assistant" aria-hidden={!chatOpen}>
          <div className="chat-panel-header">
            <h2>Try your knowledge base</h2>
            <button type="button" className="chat-panel-close" onClick={() => setChatOpen(false)} aria-label="Close chat">
              ×
            </button>
          </div>
          {isDirty ? (
            <div className="status-banner info" style={{ margin: '0.5rem 0.75rem 0', fontSize: '0.8rem' }}>
              Unsaved changes — the next message still uses your <strong>current</strong> sliders.
            </div>
          ) : null}
          <div className="chat-messages">
            {messages.length === 0 ? (
              <div className="chat-sample-questions">
                <p className="chat-sample-title">Try sample questions</p>
                {sampleQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="sample-question-chip"
                    onClick={() => setChatInput(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>
            ) : null}
            {messages.map((msg, idx) => (
              <div key={idx} className={`chat-bubble ${msg.role}`}>
                <div style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</div>
                {msg.role === 'assistant' ? <ChatMeta detail={msg.detail} /> : null}
              </div>
            ))}
            {querying ? (
              <div className="chat-bubble assistant">
                <span className="typing-indicator">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                </span>
              </div>
            ) : null}
          </div>
          <div className="chat-input-row">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Type a question…"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (!querying) sendChat();
                }
              }}
              disabled={querying}
              aria-label="Chat message"
            />
            <button type="button" className="btn btn-primary" disabled={querying} onClick={sendChat}>
              Send
            </button>
          </div>
        </div>
    </>
  );
}
