'use client';
import { useState, useEffect, useRef } from 'react';

const PHASES = ['solicitacao', 'infra', 'dominio', 'setup', 'licenca', 'kit', 'pronto'];
const LABELS = {
  solicitacao: 'Recebendo seu pedido',
  infra: 'Provisionando seu n8n',
  dominio: 'Configurando o endereço',
  setup: 'Criando seu acesso',
  licenca: 'Ativando a licença',
  kit: 'Gerando seu client-kit',
  pronto: 'Pronto',
};

const C = {
  bg: 'linear-gradient(135deg,#d9d0f0 0%,#c3b3ea 55%,#b6a3e6 100%)',
  card: '#16131f', ink: '#ece9f5', muted: '#9c95b5', acc: '#7c5cff',
  ok: '#5ad19a', err: '#ff6b6b', inputBg: '#0f0d18', border: '#2b2540',
};

const btn = (busy) => ({
  width: '100%', marginTop: 18, padding: '12px', border: 0, borderRadius: 10,
  background: busy ? '#4a3f7a' : 'linear-gradient(135deg,#7c5cff,#9a6bff)',
  color: '#fff', fontSize: 15, fontWeight: 600, cursor: busy ? 'not-allowed' : 'pointer',
});

function Field({ label, hint, ...props }) {
  return (
    <label style={{ display: 'block', marginTop: 12 }}>
      <span style={{ display: 'block', color: C.muted, fontSize: 12, marginBottom: 5 }}>{label}</span>
      <input {...props} style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 9, border: `1px solid ${C.border}`, background: C.inputBg, color: C.ink, fontSize: 14, outline: 'none' }} />
      {hint && <span style={{ display: 'block', color: C.muted, fontSize: 11, marginTop: 4 }}>{hint}</span>}
    </label>
  );
}

function Stepper({ phases }) {
  const byName = Object.fromEntries((phases || []).map((p) => [p.name, p.status]));
  return (
    <div style={{ margin: '6px 0' }}>
      {PHASES.map((name, i) => {
        const st = byName[name] || 'pending';
        const color = st === 'done' ? C.ok : st === 'error' ? C.err : st === 'running' ? C.acc : C.muted;
        const glyph = st === 'done' ? '✓' : st === 'error' ? '✕' : st === 'running' ? '●' : i + 1;
        const filled = st === 'done' || st === 'running' || st === 'error';
        return (
          <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '7px 0' }}>
            <div style={{ width: 28, height: 28, borderRadius: '50%', flex: '0 0 auto', display: 'grid', placeItems: 'center', border: `2px solid ${color}`, background: filled ? color : 'transparent', color: filled ? '#15121d' : color, fontSize: 13, fontWeight: 700 }}>
              {glyph}
            </div>
            <div style={{ color: st === 'pending' ? C.muted : C.ink, fontSize: 14 }}>{LABELS[name]}</div>
            {st === 'running' && <span style={{ marginLeft: 'auto', color: C.muted, fontSize: 12 }}>…</span>}
          </div>
        );
      })}
    </div>
  );
}

export default function Home() {
  const [screen, setScreen] = useState('form');
  const [form, setForm] = useState({ name: '', email: '', token: '', ws: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [provId, setProvId] = useState(null);
  const [status, setStatus] = useState(null);
  const timer = useRef(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit() {
    setErr('');
    if (!form.name || !form.email || !form.token) { setErr('Preencha projeto, email e token.'); return; }
    setBusy(true);
    try {
      const g = await fetch('/api/solicitar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: form.email, name: form.name }) });
      const gd = await g.json().catch(() => ({}));
      if (g.status === 403) { setErr(gd.reason === 'nao_assinante' ? 'Este email não consta como comprador na hub.la.' : 'Não autorizado.'); setBusy(false); return; }
      if (!g.ok) { setErr('Erro: ' + (gd.error || g.status)); setBusy(false); return; }
      const p = await fetch('/api/provision', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: form.email, name: form.name, railway_token: form.token, workspace_id: form.ws || undefined }) });
      const pd = await p.json().catch(() => ({}));
      if (p.status !== 202) { setErr('Erro: ' + (pd.error || p.status)); setBusy(false); return; }
      setProvId(pd.provision_id);
      setScreen('progress');
    } catch (e) { setErr('Falha de rede: ' + e.message); setBusy(false); }
  }

  useEffect(() => {
    if (!provId) return undefined;
    const poll = async () => {
      try {
        const r = await fetch('/api/status/' + provId);
        const d = await r.json();
        setStatus(d);
        if (d.download_url || d.state === 'ready') { setScreen('done'); clearInterval(timer.current); }
        else if (String(d.state || '').startsWith('error')) { setScreen('error'); clearInterval(timer.current); }
      } catch { /* mantém o poll */ }
    };
    poll();
    timer.current = setInterval(poll, 3000);
    return () => clearInterval(timer.current);
  }, [provId]);

  return (
    <main style={{ minHeight: '100vh', background: C.bg, display: 'grid', placeItems: 'center', fontFamily: 'system-ui,-apple-system,sans-serif', padding: 24 }}>
      <div style={{ width: '100%', maxWidth: 440, background: C.card, border: `1px solid ${C.border}`, borderRadius: 18, padding: 28, boxShadow: '0 24px 60px rgba(60,40,120,.28)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 18 }}>
          <span style={{ fontWeight: 700, color: C.ink, fontSize: 18 }}>Equipe Invisível</span>
        </div>

        {screen === 'form' && (
          <>
            <h1 style={{ color: C.ink, fontSize: 22, margin: '0 0 4px' }}>Crie sua Equipe 🚀</h1>
            <p style={{ color: C.muted, fontSize: 14, margin: '0 0 16px' }}>Em minutos você tem seu n8n governado rodando.</p>
            <Field label="Nome do projeto" value={form.name} onChange={set('name')} placeholder="ex: Minha Loja" />
            <Field label="Email de compra" type="email" value={form.email} onChange={set('email')} placeholder="o email que você usou na hub.la" />
            <Field label="Railway Account Token" type="password" value={form.token} onChange={set('token')} placeholder="cole o Account Token" hint="Pegue em railway.com/account/tokens → Create Token. Não compartilhe." />
            <details style={{ marginTop: 10 }}>
              <summary style={{ color: C.muted, fontSize: 13, cursor: 'pointer' }}>Opções avançadas</summary>
              <Field label="Workspace ID (opcional)" value={form.ws} onChange={set('ws')} placeholder="deixe vazio — descobrimos automaticamente" />
            </details>
            {err && <p style={{ color: C.err, fontSize: 13, marginTop: 12 }}>{err}</p>}
            <button onClick={submit} disabled={busy} style={btn(busy)}>{busy ? 'Validando…' : 'Criar minha Equipe'}</button>
          </>
        )}

        {(screen === 'progress' || screen === 'error') && (
          <>
            <h1 style={{ color: C.ink, fontSize: 20, margin: '0 0 14px' }}>{screen === 'error' ? 'Algo falhou' : 'Criando sua Equipe…'}</h1>
            <Stepper phases={status?.phases} />
            {screen === 'error' && <p style={{ color: C.err, fontSize: 13, marginTop: 10 }}>Uma etapa falhou. Tente de novo ou fale com o suporte.</p>}
            {screen === 'progress' && <p style={{ color: C.muted, fontSize: 12, marginTop: 10 }}>Pode levar alguns minutos. Não feche a página.</p>}
          </>
        )}

        {screen === 'done' && (
          <>
            <h1 style={{ color: C.ok, fontSize: 22, margin: '0 0 8px' }}>✅ Tudo pronto!</h1>
            {status?.n8n_url && (
              <p style={{ color: C.muted, fontSize: 13 }}>
                Seu n8n: <a href={status.n8n_url} target="_blank" rel="noopener noreferrer" style={{ color: C.acc }}>{status.n8n_url}</a>
              </p>
            )}
            {status?.download_url && (
              <a href={status.download_url}><button style={btn(false)}>⬇️ Baixar meu client-kit (.zip)</button></a>
            )}
            <p style={{ color: C.muted, fontSize: 12, marginTop: 14 }}>
              Descompacte, abra a pasta no Claude Code e digite <code style={{ color: C.ink }}>/configurar</code>.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
