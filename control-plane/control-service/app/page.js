'use client';
import { useState, useEffect, useRef } from 'react';

const PHASES = ['solicitacao', 'infra', 'dominio', 'setup', 'licenca', 'kit', 'pronto'];
const LABELS = {
  solicitacao: 'Receiving your request',
  infra: 'Provisioning your n8n',
  dominio: 'Configuring the address',
  setup: 'Creating your access',
  licenca: 'Activating the license',
  kit: 'Generating your client-kit',
  pronto: 'Done',
};

const RAILWAY_TOKENS_URL = 'https://railway.com/account/tokens';
const RAILWAY_PLANS_URL = 'https://railway.com/account/plans';
const RAILWAY_DOCS_URL = 'https://docs.railway.com/guides/public-api';

function classifyError(raw) {
  const s = String(raw || '');
  const inner = (s.match(/"message":"([^"]+)"/) || [])[1] || s;
  if (/trial has expired|select a plan|please select a plan/i.test(s)) {
    return { msg: 'Your Railway account has no active plan (the trial period has expired). Activate a plan — it takes 1 minute — then click Try again.', plan: true, detail: inner };
  }
  if (/too quickly|1 project per|rate limit/i.test(s)) {
    return { msg: 'You tried too quickly. Wait about 30 seconds and click Try again.', detail: inner };
  }
  if (/token recusado|account token|not authorized/i.test(s)) {
    return { msg: 'This token is not a Railway Account Token. Get the correct token (with Workspace = "No workspace") and try again.', token: true, detail: inner };
  }
  return { msg: inner || 'A step did not complete. Try again or contact support.', detail: inner !== s ? inner : '' };
}
const SUPORTE_WHATSAPP = '447729602404';
const SUPORTE_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || '';
const SUPORTE_HREF = SUPORTE_WHATSAPP
  ? `https://wa.me/${SUPORTE_WHATSAPP}?text=${encodeURIComponent('Hi! I got stuck getting my Railway Token on n8n-governance-kit.')}`
  : `mailto:${SUPORTE_EMAIL}?subject=${encodeURIComponent('Help — Railway Token')}`;

function Mark() {
  return (
    <svg className="mark" viewBox="0 0 120 140" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" opacity="0.26">
        <path d="M74 24 L104 39 L74 54 L44 39 Z" />
        <path d="M104 39 L104 69 L74 84 L74 54 Z" />
        <path d="M44 39 L44 69 L74 84 L74 54 Z" />
      </g>
      <path d="M60 36 L90 51 L60 66 L30 51 Z" fill="currentColor" />
      <path d="M90 51 L90 96 L60 111 L60 66 Z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" opacity="0.55" />
      <path d="M30 51 L30 96 L60 111 L60 66 Z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" opacity="0.55" />
    </svg>
  );
}

const ArrowUR = () => (
  <svg className="arr" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M3.5 8.5 8.5 3.5M8.5 3.5H4M8.5 3.5V8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
  </svg>
);
const ArrowDown = () => (
  <svg className="arr" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M6 2.5v7M6 9.5 3 6.5M6 9.5 9 6.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" strokeLinejoin="round" />
  </svg>
);
const Check = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M2.5 6.2 5 8.5 9.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" strokeLinejoin="round" />
  </svg>
);

function GlassCube() {
  return (
    <div className="scene" aria-hidden="true">
      <div className="glow" />
      <div className="tilt">
        <div className="cube">
          <div className="face f-front" />
          <div className="face f-back" />
          <div className="face f-right" />
          <div className="face f-left" />
          <div className="face f-top" />
          <div className="face f-bottom" />
        </div>
      </div>
    </div>
  );
}

function GuideModal({ open, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="guide-overlay" onClick={onClose}>
      <div className="guide-modal" role="dialog" aria-modal="true" aria-label="How to get your Railway Token" onClick={(e) => e.stopPropagation()}>
        <button className="guide-x" onClick={onClose} aria-label="Close">✕</button>
        <span className="plabel">Step by step</span>
        <h3 className="guide-title">How to get your Railway Token</h3>
        <p className="guide-lead">Takes about 30 seconds. This code is only used to create your n8n instance — nothing else.</p>
        <a className="btn" href={RAILWAY_TOKENS_URL} target="_blank" rel="noopener noreferrer">Open Railway in a new tab<ArrowUR /></a>

        <ol className="gsteps">
          <li className="gstep">
            <div className="gnum">1</div>
            <div className="gbody">
              <p className="gt">Log in to Railway and open the <b>Tokens</b> page</p>
              <p className="gd">Use the button above. In the left menu, <b>Tokens</b> will already be selected. You will land on this screen:</p>
              <a className="gshot" href="/guide/railway-1-tokens.png" target="_blank" rel="noopener noreferrer">
                <img src="/guide/railway-1-tokens.png" alt="Railway Tokens page with the Tokens menu item selected and the New Token section" loading="lazy" />
              </a>
              <span className="gshot-cap">Tap the image to enlarge</span>
            </div>
          </li>
          <li className="gstep">
            <div className="gnum">2</div>
            <div className="gbody">
              <p className="gt">Enter a name and click <b>Create</b></p>
              <p className="gd">In the <b>Name</b> field, type any name (e.g. <i>ProjectX</i>). Leave <b>Workspace</b> as-is (<i>No workspace</i>) and click the purple <b>Create</b> button.</p>
              <a className="gshot" href="/guide/railway-2-create.png" target="_blank" rel="noopener noreferrer">
                <img src="/guide/railway-2-create.png" alt="Name field filled with ProjectX and the Create button highlighted" loading="lazy" />
              </a>
            </div>
          </li>
          <li className="gstep">
            <div className="gnum">3</div>
            <div className="gbody">
              <p className="gt">Copy the code — it appears <b>only once</b></p>
              <p className="gd">Railway shows the token a single time. Click the <b>copy</b> icon on the right. Do not close this dialog before copying!</p>
              <a className="gshot" href="/guide/railway-3-copy.png" target="_blank" rel="noopener noreferrer">
                <img src="/guide/railway-3-copy.png" alt="New Token dialog showing the token and the copy icon" loading="lazy" />
              </a>
            </div>
          </li>
          <li className="gstep">
            <div className="gnum">4</div>
            <div className="gbody">
              <p className="gt">Paste it here and create your team</p>
              <p className="gd">Come back to this page, paste the code into the <span className="gkbd">Railway Account Token</span> field and click <b>Create my team</b>. Done. ✅</p>
            </div>
          </li>
        </ol>

        <div className="guide-foot">
          <p className="gd">Stuck on a step?</p>
          <div className="guide-foot-btns">
            <a className="btn ghost small" href={RAILWAY_DOCS_URL} target="_blank" rel="noopener noreferrer">Railway docs<ArrowUR /></a>
            <a className="btn small" href={SUPORTE_HREF} target="_blank" rel="noopener noreferrer">Contact support<ArrowUR /></a>
          </div>
        </div>
      </div>
    </div>
  );
}

function Copy({ value }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="copy" aria-label="Copy" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard unavailable */ }
    }}>{done ? 'copied' : 'copy'}</button>
  );
}

function Field({ label, hint, ...props }) {
  return (
    <label className="field">
      <span className="lab">{label}</span>
      <input {...props} />
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

function Stepper({ phases }) {
  const byName = Object.fromEntries((phases || []).map((p) => [p.name, p.status]));
  return (
    <div className="steps">
      {PHASES.map((name, i) => {
        const st = byName[name] || 'pending';
        const cls = st === 'done' ? 'done' : st === 'error' ? 'error' : st === 'running' ? 'running' : st === 'skipped' ? 'skipped' : 'pending';
        const skippedTip = name === 'licenca' ? 'License not activated' : 'Step not completed';
        return (
          <div key={name} className={`step ${cls}`} title={st === 'skipped' ? skippedTip : undefined}>
            <div className="node">{st === 'done' ? <Check /> : st === 'error' ? '✕' : st === 'skipped' ? '–' : i + 1}</div>
            <div className="slabel">{LABELS[name]}{st === 'skipped' && <span className="skiptag"> · {skippedTip}</span>}</div>
            {st === 'running' && <div className="spin" />}
          </div>
        );
      })}
    </div>
  );
}

export default function Home() {
  const [screen, setScreen] = useState('form');
  const [form, setForm] = useState({ name: '', email: '', token: '', ws: '', pw: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [provId, setProvId] = useState(null);
  const [status, setStatus] = useState(null);
  const [guide, setGuide] = useState(false);
  const timer = useRef(null);
  const inFlight = useRef(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit() {
    setErr('');
    if (!form.name || !form.email || !form.token || !form.pw) { setErr('Please fill in project, email, password and token.'); return; }
    setBusy(true);
    try {
      const g = await fetch('/api/solicitar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: form.email, name: form.name }) });
      const gd = await g.json().catch(() => ({}));
      if (g.status === 403) { setErr(gd.reason === 'nao_assinante' ? 'This email is not registered as a buyer on hub.la.' : 'Not authorized.'); setBusy(false); return; }
      if (!g.ok) { setErr('Error: ' + (gd.error || g.status)); setBusy(false); return; }
      const p = await fetch('/api/provision', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: form.email, name: form.name, railway_token: form.token, workspace_id: form.ws || undefined, owner_password: form.pw }) });
      const pd = await p.json().catch(() => ({}));
      // The 400 for an invalid password carries a `regra` field explaining the rule; showing only the
      // error code leaves the user without guidance on what to fix. The 400 for an invalid email became
      // stricter (aligned with the n8n validator), so it also needs to describe what is accepted instead
      // of returning a bare `email_invalido` code.
      if (p.status !== 202) {
        const msg = pd.error === 'senha_invalida' ? `Password does not meet the policy: ${pd.regra || '8 to 64 characters, with at least 1 uppercase letter and 1 number'}.`
          : pd.error === 'email_invalido' ? 'This email is not accepted by n8n. Use an address without accented characters or consecutive dots — e.g. john.doe@company.com.'
            : 'Error: ' + (pd.error || p.status);
        setErr(msg); setBusy(false); return;
      }
      setProvId(pd.provision_id);
      setScreen('progress');
    } catch (e) { setErr('Network error: ' + e.message); setBusy(false); }
  }

  function reset() {
    if (timer.current) clearInterval(timer.current);
    setScreen('form'); setProvId(null); setStatus(null); setBusy(false); setErr('');
  }

  useEffect(() => {
    if (!provId) return undefined;
    const poll = async () => {
      // Reading status is destructive for the credential (delivered only once): two overlapping polls
      // would race for the claim and the loser receives nothing — hence the in-flight guard and the
      // merge below.
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        const r = await fetch('/api/status/' + provId);
        const d = await r.json();
        // Never let a later response overwrite a credential already received (it will not come back).
        setStatus((prev) => ({ ...d, n8n_owner: d.n8n_owner ?? prev?.n8n_owner }));
        if (d.download_url || d.state === 'ready') { setScreen('done'); clearInterval(timer.current); }
        else if (String(d.state || '').startsWith('error')) { setScreen('error'); clearInterval(timer.current); }
      } catch { /* keep polling */ } finally { inFlight.current = false; }
    };
    poll();
    timer.current = setInterval(poll, 3000);
    return () => clearInterval(timer.current);
  }, [provId]);

  const errPhase = (status?.phases || []).find((p) => p.status === 'error');
  const errInfo = classifyError(errPhase?.error);

  return (
    <main className="stage">
      <div className="grain" />
      <div className="vignette" />

      <header className="nav">
        <div className="brand">
          <Mark />
          <span className="wordmark">INVISIBLE <span className="inv">TEAM</span></span>
        </div>
        <span className="by">BY PAULO CHAVES</span>
      </header>

      <section className="hero">
        <GlassCube />
        <div className="hero-copy">
          <span className="eyebrow rise d1">AUTONOMOUS PROVISIONING</span>
          <h1 className="rise d2">Your <span className="inv">invisible</span> team,<br />live in minutes.</h1>
          <p className="lede rise d3">A dedicated, licensed and hardened n8n — provisioned in your own Railway account and delivered as a ready-to-use kit for Claude Code. You keep full control. The kit does the setup.</p>
          <ul className="facts rise d4">
            <li>Dedicated n8n</li>
            <li>License activated</li>
            <li>Governed kit</li>
            <li>Zero config</li>
          </ul>
        </div>

        <div className="panel rise d3">
          {screen === 'form' && (
            <>
              <span className="plabel">Provisioning</span>
              <h2 className="ptitle">Create your team</h2>
              <p className="psub">Four fields. The kit handles the rest.</p>
              <Field label="Project name" value={form.name} onChange={set('name')} placeholder="e.g. My Store" />
              <Field label="Your email" type="email" value={form.email} onChange={set('email')} placeholder="this will be your n8n login" />
              <Field label="n8n administrator password" type="password" value={form.pw} onChange={set('pw')} placeholder="8 to 64 characters, 1 uppercase and 1 number" hint="This is the password we submit to n8n in the last step. The final screen shows the exact email and password that were accepted — save what appears there, because this instance does not send password-recovery emails." />
              <Field label="Railway Account Token" type="password" value={form.token} onChange={set('token')} placeholder="paste your Account Token" hint="Only used to create your n8n. Do not share it with anyone else." />
              <div className="help-row">
                <button type="button" className="help-btn" onClick={() => setGuide(true)}>
                  <span className="qmark">?</span> I don't know where to find this token — show me the steps
                </button>
                <a className="help-open" href={RAILWAY_TOKENS_URL} target="_blank" rel="noopener noreferrer">Open Railway <ArrowUR /></a>
              </div>
              <details className="adv">
                <summary>Advanced options</summary>
                <Field label="Workspace ID (optional)" value={form.ws} onChange={set('ws')} placeholder="leave blank — we detect it automatically" />
              </details>
              {err && <p className="err">{err}</p>}
              <button onClick={submit} disabled={busy} className="btn">
                {busy ? 'Validating…' : 'Create my team'}<ArrowUR />
              </button>
            </>
          )}

          {(screen === 'progress' || screen === 'error') && (
            <>
              <span className="plabel">{screen === 'error' ? 'Could not create right now' : 'In progress'}</span>
              <h2 className="ptitle">{screen === 'error' ? 'Almost there — just one fix' : 'Setting up your team…'}</h2>
              <p className="psub">{screen === 'error' ? 'See the reason below. Usually just fix and try again.' : 'Seven steps. This may take a few minutes.'}</p>
              <div style={{ marginTop: 22 }}><Stepper phases={status?.phases} /></div>
              {screen === 'error' ? (
                <>
                  <p className="err">{errInfo.msg}</p>
                  <button onClick={reset} className="btn">Try again<ArrowUR /></button>
                  {errInfo.plan ? (
                    <a href={RAILWAY_PLANS_URL} target="_blank" rel="noopener noreferrer">
                      <button className="btn ghost" style={{ marginTop: 12 }}>Activate plan on Railway<ArrowUR /></button>
                    </a>
                  ) : errInfo.token ? (
                    <button type="button" onClick={() => setGuide(true)} className="btn ghost" style={{ marginTop: 12 }}>See how to get the correct token</button>
                  ) : (
                    <a href={SUPORTE_HREF} target="_blank" rel="noopener noreferrer">
                      <button className="btn ghost" style={{ marginTop: 12 }}>Contact support<ArrowUR /></button>
                    </a>
                  )}
                  {errInfo.detail && <p className="note" style={{ opacity: 0.6 }}>Technical detail: {errInfo.detail}</p>}
                </>
              ) : (
                <p className="note">Do not close this page while the team is working.</p>
              )}
            </>
          )}

          {screen === 'done' && (
            <>
              <div className="done-mark"><Check /></div>
              <span className="plabel">All done</span>
              <h2 className="ptitle">Your team is live</h2>
              {status?.n8n_url && (
                <p className="linkrow">
                  n8n: <a href={status.n8n_url} target="_blank" rel="noopener noreferrer">{status.n8n_url}</a>
                </p>
              )}
              {status?.n8n_owner && (
                <div className="creds">
                  <span className="creds-label">n8n dashboard access</span>
                  <div className="cred-row">
                    <span className="ck">Email</span>
                    <code className="cv">{status.n8n_owner.email}</code>
                    <Copy value={status.n8n_owner.email} />
                  </div>
                  {status.n8n_owner.password && (
                    <div className="cred-row">
                      <span className="ck">Password</span>
                      <code className="cv">{status.n8n_owner.password}</code>
                      <Copy value={status.n8n_owner.password} />
                    </div>
                  )}
                  <p className="creds-tip">
                    {status.n8n_owner.password
                      ? <>Save this now — shown only once. You only need this to log in to n8n via the browser. If you prefer, change the password (and email) inside n8n under <b>Settings → Users</b>.</>
                      : 'Log in to n8n with the email and password you entered in the form.'}
                  </p>
                </div>
              )}
              {status?.download_url && (
                <a href={status.download_url}>
                  <button className="btn">Download my client-kit<ArrowDown /></button>
                </a>
              )}
              <p className="note">Unzip, open the folder in Claude Code and type <code>/configure</code>.</p>
            </>
          )}
        </div>
      </section>

      <footer className="foot">
        <div className="cols">
          <div className="col">
            <h4>Product</h4>
            <p>Governed n8n · Client-kit · Monthly update</p>
          </div>
          <div className="col">
            <h4>How it works</h4>
            <p>Purchase on hub.la → provisioning → kit download</p>
          </div>
        </div>
        <span className="fbrand">© 2026 Paulo Chaves · n8n-governance-kit</span>
      </footer>

      <GuideModal open={guide} onClose={() => setGuide(false)} />
    </main>
  );
}
