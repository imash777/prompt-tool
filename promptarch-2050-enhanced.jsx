import { useState, useRef, useEffect, useCallback } from "react";

// ── SYSTEM PROMPT ─────────────────────────────────────────────────────────────
const buildPrompt = (type, typeLabel, length) => `You are PROMPTARCHITECT-X2050. A professional AI prompt engineering system.

Return ONLY valid minified JSON. No markdown. No backticks. No explanation.

The user selected prompt type: "${typeLabel}"
Generate ONLY prompts of that type — do not generate other types.
Also always include a chain and a tree.

Return exactly this JSON:
{"topic":"","domain":"","type":"${typeLabel}","summary":"2-sentence summary","prompts":[{"id":"P1","title":"","subtitle":"","prompt":"${length==="long"?"Write a comprehensive 400-600 word professional prompt here":"Write a focused 150-250 word professional prompt here"}","word_count":0,"tags":[],"use_case":"","expected_output":""},{"id":"P2","title":"","subtitle":"","prompt":"Full prompt text","word_count":0,"tags":[],"use_case":"","expected_output":""},{"id":"P3","title":"","subtitle":"","prompt":"Full prompt text","word_count":0,"tags":[],"use_case":"","expected_output":""}],"chain":{"title":"","description":"","steps":[{"step":1,"title":"","prompt":"Step prompt ${length==="long"?"200-250 words":"80-120 words"}","output":"","feeds_into":"Step 2"},{"step":2,"title":"","prompt":"Step prompt","output":"","feeds_into":"Step 3"},{"step":3,"title":"","prompt":"Step prompt","output":"","feeds_into":"Step 4"},{"step":4,"title":"","prompt":"Step prompt","output":""}]},"tree":{"root":{"id":"ROOT","title":"Master Prompt","prompt":"Root prompt ${length==="long"?"250-350 words":"100-150 words"}"},"branches":[{"id":"B1","title":"","prompt":"Branch prompt","children":[{"id":"B1a","title":"","prompt":"Sub-prompt"},{"id":"B1b","title":"","prompt":"Sub-prompt"}]},{"id":"B2","title":"","prompt":"Branch prompt","children":[{"id":"B2a","title":"","prompt":"Sub-prompt"},{"id":"B2b","title":"","prompt":"Sub-prompt"}]},{"id":"B3","title":"","prompt":"Branch prompt","children":[{"id":"B3a","title":"","prompt":"Sub-prompt"},{"id":"B3b","title":"","prompt":"Sub-prompt"}]}]},"stats":{"prompts":3,"chain_steps":4,"tree_nodes":10,"total_words":0}}

Rules:
- Every prompt must be REAL, specific, professional, immediately usable — no placeholders
- Tailor all content tightly to the given topic
- word_count = actual word count of each prompt string`;

// ── PARSER ────────────────────────────────────────────────────────────────────
function tryParse(raw) {
  const c = raw.replace(/```json|```/g, "").trim();
  try { return JSON.parse(c); } catch {}
  for (const e of ["}", "}}", "}}}", '"}}}', '"}}', '"}}}"']) {
    try { return JSON.parse(c + e); } catch {}
  }
  const out = {};
  const tm = c.match(/"topic"\s*:\s*"([^"]+)"/); if (tm) out.topic = tm[1];
  const dm = c.match(/"domain"\s*:\s*"([^"]+)"/); if (dm) out.domain = dm[1];
  const sm = c.match(/"summary"\s*:\s*"([^"]+)"/); if (sm) out.summary = sm[1];
  const tyM = c.match(/"type"\s*:\s*"([^"]+)"/); if (tyM) out.type = tyM[1];
  const ps = c.indexOf('"prompts"');
  if (ps !== -1) {
    const as = c.indexOf("[", ps);
    if (as !== -1) {
      const items = []; let depth = 0, os = -1, inS = false, esc = false;
      for (let i = as; i < c.length; i++) {
        const ch = c[i];
        if (esc) { esc = false; continue; }
        if (ch === "\\" && inS) { esc = true; continue; }
        if (ch === '"') { inS = !inS; continue; }
        if (inS) continue;
        if (ch === "{") { if (depth === 1) os = i; depth++; }
        else if (ch === "}") { depth--; if (depth === 1 && os !== -1) { try { items.push(JSON.parse(c.slice(os, i + 1))); } catch {} os = -1; } }
        else if (ch === "[") depth++;
        else if (ch === "]") { if (depth === 1) break; depth--; }
      }
      if (items.length) out.prompts = items;
    }
  }
  const cs = c.indexOf('"chain"');
  if (cs !== -1) {
    const ob = c.indexOf("{", cs);
    if (ob !== -1) {
      let d = 0, inS = false, esc = false;
      for (let i = ob; i < c.length; i++) {
        const ch = c[i];
        if (esc) { esc = false; continue; }
        if (ch === "\\" && inS) { esc = true; continue; }
        if (ch === '"') { inS = !inS; continue; }
        if (inS) continue;
        if (ch === "{") d++;
        else if (ch === "}") { d--; if (d === 0) { try { out.chain = JSON.parse(c.slice(ob, i + 1)); } catch {} break; } }
      }
    }
  }
  const ts = c.indexOf('"tree"');
  if (ts !== -1) {
    const ob = c.indexOf("{", ts);
    if (ob !== -1) {
      let d = 0, inS = false, esc = false;
      for (let i = ob; i < c.length; i++) {
        const ch = c[i];
        if (esc) { esc = false; continue; }
        if (ch === "\\" && inS) { esc = true; continue; }
        if (ch === '"') { inS = !inS; continue; }
        if (inS) continue;
        if (ch === "{") d++;
        else if (ch === "}") { d--; if (d === 0) { try { out.tree = JSON.parse(c.slice(ob, i + 1)); } catch {} break; } }
      }
    }
  }
  return Object.keys(out).length > 2 ? out : null;
}

// ── PROMPT TYPES ──────────────────────────────────────────────────────────────
const TYPES = [
  { id:"meta",       label:"Meta Prompts",       icon:"M",  desc:"Prompts about prompts" },
  { id:"role",       label:"Role Prompts",        icon:"R",  desc:"Persona & character" },
  { id:"system",     label:"System Prompts",      icon:"S",  desc:"AI instruction sets" },
  { id:"chain",      label:"Chain Prompts",       icon:"C",  desc:"Sequential workflows" },
  { id:"tree",       label:"Tree-of-Thought",     icon:"T",  desc:"Branching reasoning" },
  { id:"recursive",  label:"Recursive Prompts",   icon:"Rc", desc:"Self-referential" },
  { id:"autonomous", label:"Autonomous AI",       icon:"Au", desc:"Self-directed agents" },
  { id:"multiagent", label:"Multi-Agent",         icon:"MA", desc:"Agent collaboration" },
  { id:"json",       label:"JSON Prompts",        icon:"J",  desc:"Structured data output" },
  { id:"automation", label:"Automation",          icon:"Av", desc:"Workflow automation" },
  { id:"coding",     label:"Coding Prompts",      icon:"Cd", desc:"Dev & engineering" },
  { id:"design",     label:"Design Prompts",      icon:"D",  desc:"UI/UX & visual" },
  { id:"creative",   label:"Creative Prompts",    icon:"Cr", desc:"Imaginative writing" },
  { id:"training",   label:"AI Training",         icon:"Tr", desc:"Model fine-tuning" },
  { id:"future",     label:"Future AI",           icon:"F",  desc:"Next-gen AI systems" },
];

const LENGTHS = [
  { id:"short",   label:"Focused",       sub:"~250 words",  maxTokens: 2000 },
  { id:"medium",  label:"Standard",      sub:"~500 words",  maxTokens: 4000 },
  { id:"long",    label:"Comprehensive", sub:"~1000 words", maxTokens: 8000 },
];

const EXAMPLES = ["AI startup builder","SaaS product design","ML pipeline system","Content marketing AI","Dev productivity tool","E-commerce automation","Healthcare AI assistant","Finance advisor bot"];

// ── GLOBAL STYLES ─────────────────────────────────────────────────────────────
const GlobalStyles = () => (
  <style>{`
    * { box-sizing: border-box; margin: 0; padding: 0; }

    :root {
      --mono: 'SF Mono', ui-monospace, 'Cascadia Code', 'Fira Mono', Menlo, monospace;
      --sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
      --bg:       #0c0c14;
      --bg1:      #10101a;
      --bg2:      #14141f;
      --bg3:      #1a1a28;
      --line:     #1e1e2e;
      --line2:    #252538;
      --gold:     #c9a84c;
      --gold2:    #e8c97a;
      --gold3:    #7a6030;
      --dim:      #3a3a5c;
      --mid:      #6060a0;
      --text:     #d8d8f0;
      --text2:    #9090c0;
      --text3:    #505070;
      --accent:   #8b6fff;
      --accent2:  #6b4fff;
      --red:      #ff4444;
    }

    body { background: var(--bg); }

    ::-webkit-scrollbar { width: 4px; height: 4px; }
    ::-webkit-scrollbar-track { background: var(--bg1); }
    ::-webkit-scrollbar-thumb { background: var(--line2); border-radius: 2px; }
    ::-webkit-scrollbar-thumb:hover { background: var(--dim); }

    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes pulse { 0%,100% { opacity: .3; } 50% { opacity: .8; } }
    @keyframes shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
    @keyframes fadeUp { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:translateY(0); } }
    @keyframes scanline { 0% { transform: translateY(-100%); } 100% { transform: translateY(100vh); } }
    @keyframes blink { 0%,100% { opacity:1; } 50% { opacity:0; } }
    @keyframes goldPulse { 0%,100% { box-shadow: 0 0 0 0 rgba(201,168,76,.0); } 50% { box-shadow: 0 0 12px 2px rgba(201,168,76,.12); } }

    .sk {
      background: linear-gradient(90deg, var(--bg2) 25%, var(--bg3) 50%, var(--bg2) 75%);
      background-size: 200% 100%;
      animation: shimmer 1.6s infinite;
    }

    .fade-up { animation: fadeUp 0.35s ease forwards; }
  `}</style>
);

// ── COPY BTN ──────────────────────────────────────────────────────────────────
function CopyBtn({ text }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      onClick={() => { navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1600); }}
      style={{
        background: ok ? "rgba(201,168,76,.08)" : "transparent",
        border: `1px solid ${ok ? "var(--gold3)" : "var(--line2)"}`,
        color: ok ? "var(--gold)" : "var(--text3)",
        fontSize: "9px",
        fontFamily: 'var(--mono)',
        padding: "3px 10px",
        borderRadius: "2px",
        cursor: "pointer",
        transition: "all .18s",
        whiteSpace: "nowrap",
        flexShrink: 0,
        letterSpacing: ".08em",
      }}
    >
      {ok ? "✓ copied" : "copy"}
    </button>
  );
}

// ── TAG PILL ──────────────────────────────────────────────────────────────────
function Pill({ label }) {
  return (
    <span style={{
      background: "rgba(139,111,255,.06)",
      border: "1px solid rgba(139,111,255,.15)",
      color: "rgba(139,111,255,.6)",
      fontSize: "8px",
      fontFamily: 'var(--mono)',
      padding: "2px 7px",
      borderRadius: "2px",
      letterSpacing: ".05em",
    }}>{label}</span>
  );
}

// ── SKELETON ─────────────────────────────────────────────────────────────────
function Skeleton({ h = 80 }) {
  return (
    <div className="sk" style={{
      height: `${h}px`,
      borderRadius: "3px",
      marginBottom: "6px",
      border: "1px solid var(--line)",
    }} />
  );
}

// ── PROMPT CARD ───────────────────────────────────────────────────────────────
function PromptCard({ item, index }) {
  const [vis, setVis] = useState(false);
  const [exp, setExp] = useState(index === 0);
  useEffect(() => { const t = setTimeout(() => setVis(true), index * 90); return () => clearTimeout(t); }, [index]);
  if (!item?.title) return null;

  return (
    <div style={{
      opacity: vis ? 1 : 0,
      transform: vis ? "translateY(0)" : "translateY(10px)",
      transition: "all 0.4s cubic-bezier(.22,.68,0,1.2)",
      background: "var(--bg1)",
      border: "1px solid var(--line)",
      borderRadius: "4px",
      marginBottom: "6px",
      overflow: "hidden",
      position: "relative",
    }}>
      {/* Left accent bar */}
      <div style={{
        position: "absolute", left: 0, top: 0, bottom: 0, width: "2px",
        background: exp ? "linear-gradient(180deg, var(--gold) 0%, var(--accent) 100%)" : "var(--line2)",
        transition: "background .3s",
      }} />

      <div
        onClick={() => setExp(e => !e)}
        style={{ display: "flex", alignItems: "center", gap: "12px", padding: "12px 14px 12px 18px", cursor: "pointer" }}
      >
        <div style={{
          width: "26px", height: "26px",
          background: "var(--bg2)",
          border: "1px solid var(--line2)",
          borderRadius: "3px",
          display: "flex", alignItems: "center", justifyContent: "center",
          flexShrink: 0,
        }}>
          <span style={{ color: "var(--gold3)", fontSize: "8px", fontFamily: 'var(--mono)', fontWeight: 500 }}>{item.id}</span>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ color: "var(--text)", fontSize: "12px", fontWeight: 500, fontFamily: 'var(--sans)', letterSpacing: "-.02em", marginBottom: "2px" }}>{item.title}</div>
          <div style={{ color: "var(--text3)", fontSize: "10px", fontFamily: 'var(--mono)', overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.subtitle}</div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexShrink: 0 }}>
          {item.word_count > 0 && (
            <span style={{ color: "var(--dim)", fontSize: "9px", fontFamily: 'var(--mono)' }}>{item.word_count}w</span>
          )}
          <div style={{
            width: "16px", height: "16px",
            border: "1px solid var(--line2)",
            borderRadius: "2px",
            display: "flex", alignItems: "center", justifyContent: "center",
            color: "var(--dim)",
            fontSize: "8px",
            transition: "transform .2s",
            transform: exp ? "rotate(180deg)" : "rotate(0deg)",
          }}>▾</div>
        </div>
      </div>

      {exp && (
        <div style={{ borderTop: "1px solid var(--line)" }}>
          {item.tags?.length > 0 && (
            <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", padding: "10px 18px 8px" }}>
              {item.tags.map((t, i) => <Pill key={i} label={t} />)}
            </div>
          )}
          <div style={{ padding: "0 18px 16px" }}>
            <div style={{
              background: "rgba(0,0,0,.3)",
              border: "1px solid var(--line)",
              borderRadius: "3px",
              padding: "14px 16px",
              marginBottom: "10px",
              position: "relative",
              overflow: "hidden",
            }}>
              {/* corner decoration */}
              <div style={{ position: "absolute", top: 0, right: 0, width: "40px", height: "40px", borderBottom: "1px solid var(--line)", borderLeft: "1px solid var(--line)", borderBottomLeftRadius: "4px", opacity: .4 }} />
              <p style={{
                color: "var(--text2)",
                fontSize: "11px",
                lineHeight: 1.9,
                margin: 0,
                fontFamily: 'var(--mono)',
                fontWeight: 300,
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}>{item.prompt}</p>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              {item.use_case && (
                <span style={{ flex: 1, color: "var(--text3)", fontSize: "9px", fontFamily: 'var(--mono)' }}>
                  <span style={{ color: "var(--gold3)" }}>↳</span> {item.use_case}
                </span>
              )}
              <CopyBtn text={item.prompt} />
            </div>

            {item.expected_output && (
              <div style={{ marginTop: "8px", padding: "7px 12px", background: "rgba(201,168,76,.03)", borderLeft: "2px solid var(--gold3)", borderRadius: "0 3px 3px 0" }}>
                <span style={{ color: "var(--gold3)", fontSize: "9px", fontFamily: 'var(--mono)', letterSpacing: ".07em" }}>OUTPUT → </span>
                <span style={{ color: "var(--dim)", fontSize: "10px", fontFamily: 'var(--mono)' }}>{item.expected_output}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── CHAIN BAR ─────────────────────────────────────────────────────────────────
function ChainBar({ chain, loading }) {
  const [open, setOpen] = useState(true);
  const [activeStep, setActiveStep] = useState(0);
  const steps = chain?.steps || [];
  const curStep = steps[activeStep];

  return (
    <div style={{ borderTop: "1px solid var(--line)", flexShrink: 0, background: "var(--bg1)" }}>
      <div
        onClick={() => setOpen(o => !o)}
        style={{ display: "flex", alignItems: "center", gap: "10px", padding: "8px 16px", cursor: "pointer", borderBottom: open ? "1px solid var(--line)" : "none" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flex: 1 }}>
          <span style={{
            background: "rgba(201,168,76,.08)",
            border: "1px solid var(--gold3)",
            color: "var(--gold3)",
            fontSize: "7px",
            fontFamily: 'var(--mono)',
            letterSpacing: ".14em",
            padding: "1px 6px",
            borderRadius: "2px",
          }}>CHAIN</span>
          {chain?.title && <span style={{ color: "var(--text2)", fontSize: "11px", fontFamily: 'var(--sans)', fontWeight: 500 }}>{chain.title}</span>}
          {chain?.description && <span style={{ color: "var(--text3)", fontSize: "10px", fontFamily: 'var(--mono)' }}>— {chain.description}</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {steps.length > 0 && <span style={{ color: "var(--dim)", fontSize: "9px", fontFamily: 'var(--mono)' }}>{steps.length} steps</span>}
          {loading && !chain && <span style={{ width: "10px", height: "10px", borderRadius: "50%", border: "1px solid var(--line2)", borderTopColor: "var(--gold)", display: "inline-block", animation: "spin .9s linear infinite" }} />}
          <span style={{ color: "var(--dim)", fontSize: "10px", transition: "transform .2s", display: "inline-block", transform: open ? "rotate(180deg)" : "rotate(0deg)" }}>▾</span>
        </div>
      </div>

      {open && (
        <div style={{ display: "flex", height: "200px" }}>
          {/* Step list */}
          <div style={{ width: "185px", borderRight: "1px solid var(--line)", overflow: "auto", flexShrink: 0 }}>
            {steps.length === 0 && loading && (
              <div style={{ padding: "10px" }}>{[0,1,2,3].map(i => <div key={i} className="sk" style={{ height: "34px", borderRadius: "2px", marginBottom: "4px" }} />)}</div>
            )}
            {steps.map((s, i) => (
              <div
                key={i} onClick={() => setActiveStep(i)}
                style={{
                  display: "flex", alignItems: "center", gap: "9px", padding: "9px 12px",
                  cursor: "pointer",
                  background: activeStep === i ? "rgba(201,168,76,.04)" : "transparent",
                  borderRight: `2px solid ${activeStep === i ? "var(--gold)" : "transparent"}`,
                  transition: "all .12s",
                }}
              >
                <div style={{
                  width: "20px", height: "20px", borderRadius: "50%",
                  background: activeStep === i ? "rgba(201,168,76,.1)" : "var(--bg2)",
                  border: `1px solid ${activeStep === i ? "var(--gold3)" : "var(--line2)"}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  flexShrink: 0,
                  transition: "all .12s",
                }}>
                  <span style={{ color: activeStep === i ? "var(--gold)" : "var(--dim)", fontSize: "8px", fontFamily: 'var(--mono)' }}>{s.step}</span>
                </div>
                <span style={{
                  color: activeStep === i ? "var(--text)" : "var(--text3)",
                  fontSize: "10px",
                  fontFamily: 'var(--sans)',
                  fontWeight: activeStep === i ? 500 : 400,
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  transition: "color .12s",
                }}>{s.title || `Step ${s.step}`}</span>
              </div>
            ))}
          </div>

          {/* Step content */}
          <div style={{ flex: 1, overflow: "auto", padding: "12px 16px" }}>
            {curStep ? (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "9px" }}>
                  <span style={{ color: "var(--text)", fontSize: "11px", fontFamily: 'var(--sans)', fontWeight: 600 }}>{curStep.title || `Step ${curStep.step}`}</span>
                  {curStep.feeds_into && (
                    <span style={{ color: "var(--gold3)", fontSize: "9px", fontFamily: 'var(--mono)' }}>→ {curStep.feeds_into}</span>
                  )}
                  <div style={{ marginLeft: "auto" }}><CopyBtn text={curStep.prompt} /></div>
                </div>
                <div style={{ background: "rgba(0,0,0,.25)", border: "1px solid var(--line)", borderRadius: "3px", padding: "10px 12px", marginBottom: "8px" }}>
                  <p style={{ color: "var(--text2)", fontSize: "10px", lineHeight: 1.85, margin: 0, fontFamily: 'var(--mono)', fontWeight: 300, whiteSpace: "pre-wrap" }}>{curStep.prompt}</p>
                </div>
                {curStep.output && <div style={{ color: "var(--text3)", fontSize: "9px", fontFamily: 'var(--mono)' }}>output → {curStep.output}</div>}
              </>
            ) : (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--line2)", fontSize: "11px", fontFamily: 'var(--mono)' }}>
                {loading ? "generating chain…" : "select a step"}
              </div>
            )}
          </div>

          {/* Progress dots */}
          <div style={{ width: "44px", borderLeft: "1px solid var(--line)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "3px", padding: "8px 0" }}>
            {steps.map((_, i) => (
              <div key={i} onClick={() => setActiveStep(i)} style={{ display: "flex", flexDirection: "column", alignItems: "center", cursor: "pointer" }}>
                <div style={{
                  width: "8px", height: "8px", borderRadius: "50%",
                  background: i <= activeStep ? "var(--gold)" : "var(--bg3)",
                  border: `1px solid ${i <= activeStep ? "var(--gold2)" : "var(--line2)"}`,
                  transition: "all .2s",
                  boxShadow: i === activeStep ? "0 0 8px rgba(201,168,76,.4)" : "none",
                }} />
                {i < steps.length - 1 && <div style={{ width: "1px", height: "14px", background: i < activeStep ? "var(--gold3)" : "var(--line)", transition: "all .2s" }} />}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── TREE BAR ──────────────────────────────────────────────────────────────────
function TreeBar({ tree, loading }) {
  const [open, setOpen] = useState(true);
  const [selectedNode, setSelectedNode] = useState(null);
  const [expandedBranches, setExpandedBranches] = useState({});

  const allNodes = [];
  if (tree?.root) allNodes.push({ ...tree.root, _depth: 0 });
  tree?.branches?.forEach(b => {
    allNodes.push({ ...b, _depth: 1 });
    if (expandedBranches[b.id]) b.children?.forEach(ch => allNodes.push({ ...ch, _depth: 2 }));
  });
  const selected = selectedNode ? allNodes.find(n => n.id === selectedNode) || tree?.root : tree?.root;
  const toggleBranch = (id, e) => { e.stopPropagation(); setExpandedBranches(p => ({ ...p, [id]: !p[id] })); };

  return (
    <div style={{ borderTop: "1px solid var(--line)", flexShrink: 0, background: "var(--bg1)" }}>
      <div
        onClick={() => setOpen(o => !o)}
        style={{ display: "flex", alignItems: "center", gap: "10px", padding: "8px 16px", cursor: "pointer", borderBottom: open ? "1px solid var(--line)" : "none" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flex: 1 }}>
          <span style={{
            background: "rgba(139,111,255,.08)",
            border: "1px solid rgba(139,111,255,.25)",
            color: "rgba(139,111,255,.7)",
            fontSize: "7px",
            fontFamily: 'var(--mono)',
            letterSpacing: ".14em",
            padding: "1px 6px",
            borderRadius: "2px",
          }}>TREE</span>
          {tree?.root?.title && <span style={{ color: "var(--text2)", fontSize: "11px", fontFamily: 'var(--sans)', fontWeight: 500 }}>{tree.root.title}</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {tree?.branches && <span style={{ color: "var(--dim)", fontSize: "9px", fontFamily: 'var(--mono)' }}>{tree.branches.length} branches</span>}
          {loading && !tree && <span style={{ width: "10px", height: "10px", borderRadius: "50%", border: "1px solid var(--line2)", borderTopColor: "var(--accent)", display: "inline-block", animation: "spin .9s linear infinite" }} />}
          <span style={{ color: "var(--dim)", fontSize: "10px", transition: "transform .2s", display: "inline-block", transform: open ? "rotate(180deg)" : "rotate(0deg)" }}>▾</span>
        </div>
      </div>

      {open && (
        <div style={{ display: "flex", height: "220px" }}>
          {/* Tree nav */}
          <div style={{ width: "200px", borderRight: "1px solid var(--line)", overflow: "auto", flexShrink: 0 }}>
            {!tree && loading && (
              <div style={{ padding: "10px" }}>{[0,1,2].map(i => <div key={i} className="sk" style={{ height: "30px", borderRadius: "2px", marginBottom: "4px" }} />)}</div>
            )}
            {tree?.root && (
              <div
                onClick={() => setSelectedNode("ROOT")}
                style={{ display: "flex", alignItems: "center", gap: "8px", padding: "9px 12px", cursor: "pointer", background: (!selectedNode || selectedNode === "ROOT") ? "rgba(201,168,76,.04)" : "transparent", borderRight: `2px solid ${(!selectedNode || selectedNode === "ROOT") ? "var(--gold)" : "transparent"}` }}
              >
                <span style={{ color: "var(--gold3)", fontSize: "9px" }}>◈</span>
                <span style={{ color: (!selectedNode || selectedNode === "ROOT") ? "var(--text)" : "var(--text3)", fontSize: "10px", fontFamily: 'var(--mono)', fontWeight: 500 }}>ROOT</span>
              </div>
            )}
            {tree?.branches?.map(b => (
              <div key={b.id}>
                <div
                  onClick={() => setSelectedNode(b.id)}
                  style={{ display: "flex", alignItems: "center", gap: "6px", padding: "7px 12px 7px 20px", cursor: "pointer", background: selectedNode === b.id ? "rgba(139,111,255,.05)" : "transparent", borderRight: `2px solid ${selectedNode === b.id ? "var(--accent)" : "transparent"}` }}
                >
                  <button
                    onClick={(e) => toggleBranch(b.id, e)}
                    style={{ background: "transparent", border: "none", color: "var(--dim)", cursor: "pointer", padding: "0 2px", fontSize: "8px", flexShrink: 0 }}
                  >{expandedBranches[b.id] ? "▼" : "▶"}</button>
                  <span style={{ color: selectedNode === b.id ? "var(--text)" : "var(--text3)", fontSize: "10px", fontFamily: 'var(--sans)', overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.title}</span>
                </div>
                {expandedBranches[b.id] && b.children?.map(ch => (
                  <div
                    key={ch.id} onClick={() => setSelectedNode(ch.id)}
                    style={{ display: "flex", alignItems: "center", gap: "8px", padding: "6px 12px 6px 36px", cursor: "pointer", background: selectedNode === ch.id ? "rgba(139,111,255,.04)" : "transparent", borderRight: `2px solid ${selectedNode === ch.id ? "rgba(139,111,255,.5)" : "transparent"}` }}
                  >
                    <span style={{ color: "var(--dim)", fontSize: "9px" }}>└</span>
                    <span style={{ color: selectedNode === ch.id ? "var(--text2)" : "var(--text3)", fontSize: "9px", fontFamily: 'var(--mono)', overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ch.title}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>

          {/* Node content */}
          <div style={{ flex: 1, overflow: "auto", padding: "12px 16px" }}>
            {selected ? (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "9px" }}>
                  <span style={{ background: "rgba(139,111,255,.08)", border: "1px solid rgba(139,111,255,.2)", color: "rgba(139,111,255,.7)", fontSize: "8px", fontFamily: 'var(--mono)', padding: "2px 7px", borderRadius: "2px" }}>{selected.id}</span>
                  <span style={{ color: "var(--text)", fontSize: "11px", fontFamily: 'var(--sans)', fontWeight: 600 }}>{selected.title}</span>
                  <div style={{ marginLeft: "auto" }}><CopyBtn text={selected.prompt || ""} /></div>
                </div>
                <div style={{ background: "rgba(0,0,0,.25)", border: "1px solid var(--line)", borderRadius: "3px", padding: "10px 12px" }}>
                  <p style={{ color: "var(--text2)", fontSize: "10px", lineHeight: 1.85, margin: 0, fontFamily: 'var(--mono)', fontWeight: 300, whiteSpace: "pre-wrap" }}>{selected.prompt}</p>
                </div>
              </>
            ) : (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--line2)", fontSize: "11px", fontFamily: 'var(--mono)' }}>
                {loading ? "generating tree…" : "select a node"}
              </div>
            )}
          </div>

          {/* Mini-map */}
          <div style={{ width: "52px", borderLeft: "1px solid var(--line)", display: "flex", flexDirection: "column", alignItems: "center", padding: "12px 0", gap: 0, overflow: "hidden" }}>
            <div style={{
              width: "10px", height: "10px", borderRadius: "50%",
              background: (!selectedNode || selectedNode === "ROOT") ? "var(--gold)" : "var(--bg3)",
              border: "1px solid var(--gold3)",
              boxShadow: (!selectedNode || selectedNode === "ROOT") ? "0 0 8px rgba(201,168,76,.4)" : "none",
              flexShrink: 0,
            }} />
            {tree?.branches?.map((b) => (
              <div key={b.id} style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                <div style={{ width: "1px", height: "12px", background: "var(--line2)" }} />
                <div style={{
                  width: "7px", height: "7px", borderRadius: "1px",
                  background: selectedNode === b.id ? "var(--accent)" : "var(--bg3)",
                  border: `1px solid ${selectedNode === b.id ? "var(--accent2)" : "var(--line2)"}`,
                }} />
                {expandedBranches[b.id] && b.children?.map((ch) => (
                  <div key={ch.id} style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                    <div style={{ width: "1px", height: "8px", background: "var(--line)" }} />
                    <div style={{ width: "5px", height: "5px", borderRadius: "50%", background: selectedNode === ch.id ? "rgba(139,111,255,.7)" : "var(--bg2)", border: "1px solid var(--line2)" }} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── SIDEBAR ITEM ──────────────────────────────────────────────────────────────
function SideItem({ item, active, onClick, hasData, isGenerating }) {
  const [hov, setHov] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        width: "100%",
        display: "flex",
        alignItems: "center",
        gap: "9px",
        padding: "7px 10px",
        borderRadius: "3px",
        cursor: "pointer",
        textAlign: "left",
        background: active ? "rgba(201,168,76,.05)" : hov ? "rgba(255,255,255,.02)" : "transparent",
        border: active ? "1px solid var(--gold3)" : "1px solid transparent",
        transition: "all .12s",
        marginBottom: "2px",
        animation: active && isGenerating ? "goldPulse 2s infinite" : "none",
      }}
    >
      <div style={{
        width: "24px", height: "24px",
        background: active ? "rgba(201,168,76,.1)" : "var(--bg2)",
        border: `1px solid ${active ? "var(--gold3)" : "var(--line)"}`,
        borderRadius: "3px",
        display: "flex", alignItems: "center", justifyContent: "center",
        flexShrink: 0,
        transition: "all .12s",
      }}>
        <span style={{ color: active ? "var(--gold)" : "var(--dim)", fontSize: "7px", fontFamily: 'var(--mono)', fontWeight: 500 }}>{item.icon}</span>
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ color: active ? "var(--text)" : hov ? "var(--text2)" : "var(--text3)", fontSize: "11px", fontFamily: 'var(--sans)', fontWeight: active ? 500 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", transition: "color .1s" }}>{item.label}</div>
        <div style={{ color: "var(--line2)", fontSize: "8px", fontFamily: 'var(--mono)' }}>{item.desc}</div>
      </div>

      {isGenerating && active
        ? <span style={{ width: "10px", height: "10px", borderRadius: "50%", border: "1px solid var(--gold3)", borderTopColor: "var(--gold)", display: "inline-block", animation: "spin .8s linear infinite", flexShrink: 0 }} />
        : hasData && active
          ? <span style={{ color: "var(--gold3)", fontSize: "8px", fontFamily: 'var(--mono)', flexShrink: 0 }}>3</span>
          : null}
    </button>
  );
}

// ── MAIN APP ──────────────────────────────────────────────────────────────────
export default function App() {
  const [input, setInput] = useState("");
  const [selType, setSelType] = useState("meta");
  const [selLength, setSelLength] = useState("medium");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [raw, setRaw] = useState("");
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);
  const [sideOpen, setSideOpen] = useState(true);
  const abortRef = useRef(null);
  const timer = useRef(null);

  useEffect(() => {
    if (!raw) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const p = tryParse(raw);
      if (p) setData(p);
      setProgress(Math.min(93, Math.round((raw.length / 2000) * 93)));
    }, 80);
    return () => clearTimeout(timer.current);
  }, [raw]);

  const generate = useCallback(async () => {
    if (!input.trim() || loading) return;
    if (abortRef.current) abortRef.current.abort();
    abortRef.current = new AbortController();
    setLoading(true); setData(null); setRaw(""); setProgress(0); setDone(false); setError(null);
    try {
      const typeLabel = TYPES.find(t => t.id === selType)?.label || selType;
      const sys = buildPrompt(selType, typeLabel, selLength);
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", signal: abortRef.current.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: LENGTHS.find(l => l.id === selLength)?.maxTokens || 4000, stream: true, system: sys, messages: [{ role: "user", content: `Topic: ${input.trim()}` }] }),
      });
      if (!res.ok) { const errText = await res.text(); setError("API error " + res.status + ": " + errText.slice(0,200)); setLoading(false); return; }
      const reader = res.body.getReader(), dec = new TextDecoder(); let acc = "";
      while (true) {
        const { done: d, value } = await reader.read(); if (d) break;
        for (const line of dec.decode(value, { stream: true }).split("\n")) {
          if (!line.startsWith("data: ")) continue;
          const pl = line.slice(6).trim(); if (pl === "[DONE]") continue;
          try { const e = JSON.parse(pl); if (e.type === "content_block_delta" && e.delta?.text) { acc += e.delta.text; setRaw(acc); } } catch {}
        }
      }
      const final = tryParse(acc);
      if (final) { setData(final); setProgress(100); } else setError("Generation incomplete. Try again.");
      setDone(true);
    } catch (e) { if (e.name !== "AbortError") setError("Error: " + (e.message || "Connection failed. Try again.")); }
    setLoading(false);
  }, [input, loading, selType, selLength]);

  const reset = () => { if (abortRef.current) abortRef.current.abort(); setData(null); setRaw(""); setDone(false); setProgress(0); setError(null); setLoading(false); };
  const prompts = Array.isArray(data?.prompts) ? data.prompts : [];
  const isStreaming = loading && !!raw;
  const activeTypeObj = TYPES.find(t => t.id === selType);

  return (
    <div style={{
      height: "100vh", display: "flex", flexDirection: "column",
      background: "var(--bg)", color: "var(--text)",
      fontFamily: 'var(--sans)',
      overflow: "hidden", fontSize: "12px",
    }}>
      <GlobalStyles />

      {/* ── TOP BAR ── */}
      <div style={{
        display: "flex", alignItems: "stretch", height: "46px",
        borderBottom: "1px solid var(--line)", flexShrink: 0,
        background: "var(--bg1)",
      }}>
        {/* Logo */}
        <div style={{
          display: "flex", alignItems: "center", gap: "10px",
          padding: "0 14px", borderRight: "1px solid var(--line)",
          width: sideOpen ? "220px" : "46px", transition: "width .2s ease",
          overflow: "hidden", flexShrink: 0,
        }}>
          <button onClick={() => setSideOpen(o => !o)} style={{
            background: "transparent", border: "none", cursor: "pointer",
            padding: "4px", flexShrink: 0,
            display: "flex", flexDirection: "column", gap: "3.5px",
          }}>
            {[0, 1, 2].map(i => <div key={i} style={{ width: "13px", height: "1px", background: "var(--dim)", transition: "all .2s" }} />)}
          </button>
          {sideOpen && (
            <div style={{ whiteSpace: "nowrap", overflow: "hidden" }}>
              <div style={{ color: "var(--gold)", fontSize: "10px", fontFamily: 'var(--mono)', fontWeight: 500, letterSpacing: ".1em" }}>PROMPTARCHITECT</div>
              <div style={{ color: "var(--gold3)", fontSize: "7px", fontFamily: 'var(--mono)', letterSpacing: ".25em" }}>X2050</div>
            </div>
          )}
        </div>

        {/* Topic input */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "0 16px", flex: 1, borderRight: "1px solid var(--line)" }}>
          <span style={{ color: "var(--dim)", fontSize: "9px", fontFamily: 'var(--mono)', letterSpacing: ".1em", flexShrink: 0 }}>TOPIC</span>
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") generate(); }}
            placeholder="Enter your topic…"
            style={{
              flex: 1, background: "transparent", border: "none", outline: "none",
              color: "var(--text)", fontSize: "12px", fontFamily: 'var(--sans)',
              fontWeight: 400, letterSpacing: "-.01em",
            }}
          />
          {input && (
            <button onClick={() => setInput("")} style={{ background: "transparent", border: "none", color: "var(--dim)", cursor: "pointer", fontSize: "11px", flexShrink: 0 }}>✕</button>
          )}
        </div>

        {/* Length selector */}
        <div style={{ display: "flex", alignItems: "center", gap: "2px", padding: "0 12px", borderRight: "1px solid var(--line)", flexShrink: 0 }}>
          {LENGTHS.map(l => (
            <button
              key={l.id} onClick={() => setSelLength(l.id)}
              style={{
                background: selLength === l.id ? "rgba(201,168,76,.08)" : "transparent",
                border: selLength === l.id ? "1px solid var(--gold3)" : "1px solid transparent",
                color: selLength === l.id ? "var(--gold)" : "var(--text3)",
                fontSize: "10px", fontFamily: 'var(--mono)',
                padding: "4px 10px", borderRadius: "2px", cursor: "pointer",
                transition: "all .12s", whiteSpace: "nowrap",
              }}
            >{l.label}</button>
          ))}
        </div>

        {/* Actions */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "0 14px", flexShrink: 0 }}>
          {(loading || done) && (
            <button onClick={reset} style={{
              background: "transparent", border: "1px solid var(--line2)", color: "var(--dim)",
              fontSize: "10px", fontFamily: 'var(--mono)', padding: "4px 12px",
              borderRadius: "2px", cursor: "pointer", transition: "all .12s",
            }}>{loading ? "stop" : "reset"}</button>
          )}
          <button
            onClick={generate}
            disabled={loading || !input.trim()}
            style={{
              background: loading ? "transparent" : "linear-gradient(135deg, var(--gold2) 0%, var(--gold) 100%)",
              color: loading ? "var(--dim)" : "#0c0c14",
              border: loading ? "1px solid var(--line2)" : "none",
              fontSize: "11px", fontFamily: 'var(--sans)', fontWeight: 600,
              padding: "5px 18px", borderRadius: "3px",
              cursor: loading ? "not-allowed" : "pointer",
              transition: "all .18s", display: "flex", alignItems: "center", gap: "6px",
              letterSpacing: "-.01em",
              boxShadow: loading ? "none" : "0 2px 12px rgba(201,168,76,.25)",
            }}
          >
            {loading && <span style={{ width: "9px", height: "9px", borderRadius: "50%", border: "1px solid var(--dim)", borderTopColor: "var(--gold)", display: "inline-block", animation: "spin .8s linear infinite" }} />}
            {loading ? "Generating" : "Generate"}
          </button>
        </div>
      </div>

      {/* Progress bar */}
      {(loading || done) && (
        <div style={{ height: "2px", background: "var(--bg2)", flexShrink: 0, overflow: "hidden" }}>
          <div style={{
            height: "100%",
            background: "linear-gradient(90deg, var(--gold3), var(--gold), var(--gold2))",
            width: `${progress}%`,
            transition: "width .25s ease",
            boxShadow: "0 0 8px rgba(201,168,76,.5)",
          }} />
        </div>
      )}

      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>

        {/* ── SIDEBAR ── */}
        <div style={{
          width: sideOpen ? "220px" : "0",
          flexShrink: 0, transition: "width .2s ease",
          overflow: "hidden", borderRight: "1px solid var(--line)",
          display: "flex", flexDirection: "column",
          background: "var(--bg1)",
        }}>
          <div style={{ minWidth: "220px", flex: 1, overflow: "auto", padding: "10px 8px" }}>
            <div style={{ color: "var(--line2)", fontSize: "7px", fontFamily: 'var(--mono)', letterSpacing: ".2em", textTransform: "uppercase", padding: "4px 4px 10px" }}>Select Type</div>
            {TYPES.map(item => (
              <SideItem
                key={item.id} item={item}
                active={selType === item.id}
                onClick={() => { setSelType(item.id); if (data) reset(); }}
                hasData={data && selType === item.id}
                isGenerating={isStreaming && selType === item.id}
              />
            ))}
          </div>

          {!data && (
            <div style={{ minWidth: "220px", padding: "10px 8px", borderTop: "1px solid var(--line)" }}>
              <div style={{ color: "var(--line2)", fontSize: "7px", fontFamily: 'var(--mono)', letterSpacing: ".18em", textTransform: "uppercase", padding: "0 4px 8px" }}>Examples</div>
              {EXAMPLES.map((ex, i) => (
                <button key={i} onClick={() => setInput(ex)} style={{
                  width: "100%", textAlign: "left", background: "transparent", border: "none",
                  color: "var(--dim)", fontSize: "9px", fontFamily: 'var(--mono)',
                  padding: "4px 10px", cursor: "pointer", borderRadius: "2px",
                  transition: "color .1s", display: "block", letterSpacing: ".02em",
                }}
                  onMouseOver={e => e.target.style.color = "var(--text2)"}
                  onMouseOut={e => e.target.style.color = "var(--dim)"}
                >{ex}</button>
              ))}
            </div>
          )}

          {data && (
            <div style={{ minWidth: "220px", padding: "12px 12px", borderTop: "1px solid var(--line)" }}>
              <div style={{ color: "var(--gold)", fontSize: "11px", fontFamily: 'var(--sans)', fontWeight: 600, marginBottom: "3px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{data.topic}</div>
              <div style={{ color: "var(--gold3)", fontSize: "9px", fontFamily: 'var(--mono)', marginBottom: "3px" }}>{data.type} · {data.domain}</div>
              {data.summary && <div style={{ color: "var(--text3)", fontSize: "9px", fontFamily: 'var(--mono)', lineHeight: 1.65, marginBottom: "12px" }}>{data.summary}</div>}
              <button onClick={reset} style={{
                width: "100%", background: "transparent", border: "1px solid var(--line2)",
                color: "var(--dim)", padding: "6px", borderRadius: "2px",
                cursor: "pointer", fontSize: "9px", fontFamily: 'var(--mono)',
                letterSpacing: ".06em", transition: "all .12s",
              }}
                onMouseOver={e => { e.target.style.color = "var(--gold)"; e.target.style.borderColor = "var(--gold3)"; }}
                onMouseOut={e => { e.target.style.color = "var(--dim)"; e.target.style.borderColor = "var(--line2)"; }}
              >reset</button>
            </div>
          )}
        </div>

        {/* ── MAIN CONTENT ── */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>

          {/* Content header */}
          <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "9px 18px", borderBottom: "1px solid var(--line)", flexShrink: 0, background: "var(--bg1)" }}>
            {activeTypeObj && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <div style={{ width: "22px", height: "22px", background: "rgba(201,168,76,.08)", border: "1px solid var(--gold3)", borderRadius: "3px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <span style={{ color: "var(--gold)", fontSize: "7px", fontFamily: 'var(--mono)', fontWeight: 500 }}>{activeTypeObj.icon}</span>
                </div>
                <span style={{ color: "var(--text)", fontSize: "12px", fontFamily: 'var(--sans)', fontWeight: 600, letterSpacing: "-.02em" }}>{activeTypeObj.label}</span>
                <span style={{ color: "var(--dim)", fontSize: "10px", fontFamily: 'var(--mono)' }}>— {activeTypeObj.desc}</span>
              </div>
            )}
            {data?.topic && <span style={{ color: "var(--text3)", fontSize: "10px", fontFamily: 'var(--mono)', marginLeft: "6px" }}>/ {data.topic}</span>}
            {prompts.length > 0 && <span style={{ marginLeft: "auto", color: "var(--gold3)", fontSize: "9px", fontFamily: 'var(--mono)' }}>{prompts.length} prompts</span>}
            {isStreaming && <span style={{ color: "var(--dim)", fontSize: "9px", fontFamily: 'var(--mono)' }}>{raw.length.toLocaleString()} chars</span>}
          </div>

          {/* Prompts area */}
          <div style={{ flex: 1, overflow: "auto", padding: "14px 18px" }}>

            {error && (
              <div style={{ background: "rgba(255,68,68,.05)", border: "1px solid rgba(255,68,68,.2)", borderRadius: "3px", padding: "9px 14px", color: "rgba(255,120,120,.8)", fontSize: "10px", fontFamily: 'var(--mono)', marginBottom: "12px" }}>
                ⚠ {error}
              </div>
            )}

            {/* Idle state */}
            {!data && !loading && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "80%", gap: "16px" }}>
                {/* Decorative grid cross */}
                <div style={{ position: "relative", width: "56px", height: "56px" }}>
                  <div style={{ position: "absolute", inset: 0, border: "1px solid var(--line)", borderRadius: "4px" }} />
                  <div style={{ position: "absolute", top: "50%", left: 0, right: 0, height: "1px", background: "var(--line)" }} />
                  <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: "1px", background: "var(--line)" }} />
                  <div style={{ position: "absolute", inset: "12px", border: "1px solid var(--gold3)", borderRadius: "2px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <span style={{ color: "var(--gold)", fontSize: "16px", fontFamily: 'var(--mono)' }}>{activeTypeObj?.icon}</span>
                  </div>
                </div>
                <div style={{ textAlign: "center" }}>
                  <div style={{ color: "var(--text)", fontSize: "13px", fontFamily: 'var(--sans)', fontWeight: 600, marginBottom: "6px", letterSpacing: "-.02em" }}>{activeTypeObj?.label}</div>
                  <div style={{ color: "var(--dim)", fontSize: "10px", fontFamily: 'var(--mono)', lineHeight: 2 }}>
                    Enter a topic above and press Generate<br/>
                    <span style={{ color: "var(--line2)" }}>Chain & Tree always included · Only {activeTypeObj?.label} generated</span>
                  </div>
                </div>
              </div>
            )}

            {/* Loading skeletons */}
            {loading && !data && [0, 1, 2].map(i => <Skeleton key={i} h={88} />)}

            {/* Prompt cards */}
            {prompts.map((p, i) => <PromptCard key={p.id || i} item={p} index={i} />)}
            {isStreaming && prompts.length < 3 && [0, 1].map(i => <Skeleton key={i} h={80} />)}

            {done && prompts.length === 0 && !error && (
              <div style={{ color: "var(--dim)", fontSize: "11px", fontFamily: 'var(--mono)', textAlign: "center", padding: "40px 0" }}>
                No prompts returned. Try again.
              </div>
            )}
          </div>

          <ChainBar chain={data?.chain} loading={loading} />
          <TreeBar tree={data?.tree} loading={loading} />
        </div>
      </div>

      {/* ── STATUS BAR ── */}
      <div style={{
        height: "24px", borderTop: "1px solid var(--line)",
        display: "flex", alignItems: "center", gap: "16px",
        padding: "0 16px", flexShrink: 0, background: "var(--bg1)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <div style={{ width: "5px", height: "5px", borderRadius: "50%", background: loading ? "var(--gold)" : done ? "rgba(100,200,100,.6)" : "var(--line2)", transition: "all .3s", boxShadow: loading ? "0 0 6px rgba(201,168,76,.5)" : "none", animation: loading ? "pulse 1.5s infinite" : "none" }} />
          <span style={{ color: "var(--text3)", fontSize: "8px", fontFamily: 'var(--mono)', letterSpacing: ".12em" }}>{loading ? "GENERATING" : done ? "READY" : "IDLE"}</span>
        </div>
        {data && <span style={{ color: "var(--dim)", fontSize: "8px", fontFamily: 'var(--mono)' }}>{data.type} · {data.topic}</span>}
        {done && <span style={{ color: "var(--dim)", fontSize: "8px", fontFamily: 'var(--mono)' }}>{prompts.length} prompts + chain + tree</span>}
        <span style={{ marginLeft: "auto", color: "var(--line2)", fontSize: "8px", fontFamily: 'var(--mono)', letterSpacing: ".08em" }}>PROMPTARCHITECT-X2050</span>
      </div>
    </div>
  );
}
