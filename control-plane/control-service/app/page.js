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

const RAILWAY_TOKENS_URL = 'https://railway.com/account/tokens';
const RAILWAY_PLANS_URL = 'https://railway.com/account/plans';
const RAILWAY_DOCS_URL = 'https://docs.railway.com/guides/public-api';

function classifyError(raw) {
  const s = String(raw || '');
  const inner = (s.match(/"message":"([^"]+)"/) || [])[1] || s;
  if (/trial has expired|select a plan|please select a plan/i.test(s)) {
    return { msg: 'Sua conta no Railway está sem plano ativo (o período de teste expirou). Ative um plano — leva 1 minuto — e clique em Tentar de novo.', plan: true, detail: inner };
  }
  if (/too quickly|1 project per|rate limit/i.test(s)) {
    return { msg: 'Você tentou rápido demais. Espere uns 30 segundos e clique em Tentar de novo.', detail: inner };
  }
  if (/token recusado|account token|not authorized/i.test(s)) {
    return { msg: 'Esse token não é um Account Token do Railway. Pegue o token certo (com Workspace = "No workspace") e tente de novo.', token: true, detail: inner };
  }
  return { msg: inner || 'Uma etapa não concluiu. Tente de novo ou fale com o suporte.', detail: inner !== s ? inner : '' };
}
const SUPORTE_WHATSAPP = '447729602404';
const SUPORTE_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || '';
const SUPORTE_HREF = SUPORTE_WHATSAPP
  ? `https://wa.me/${SUPORTE_WHATSAPP}?text=${encodeURIComponent('Oi! Travei pra pegar meu Railway Token na Equipe Invisível.')}`
  : `mailto:${SUPORTE_EMAIL}?subject=${encodeURIComponent('Ajuda — Railway Token')}`;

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
      <div className="guide-modal" role="dialog" aria-modal="true" aria-label="Como pegar seu Railway Token" onClick={(e) => e.stopPropagation()}>
        <button className="guide-x" onClick={onClose} aria-label="Fechar">✕</button>
        <span className="plabel">Passo a passo</span>
        <h3 className="guide-title">Como pegar seu Railway Token</h3>
        <p className="guide-lead">Leva uns 30 segundos. Esse código serve só pra a gente criar o seu n8n pra você — nada além disso.</p>
        <a className="btn" href={RAILWAY_TOKENS_URL} target="_blank" rel="noopener noreferrer">Abrir o Railway numa nova aba<ArrowUR /></a>

        <ol className="gsteps">
          <li className="gstep">
            <div className="gnum">1</div>
            <div className="gbody">
              <p className="gt">Faça login no Railway e abra a página <b>Tokens</b></p>
              <p className="gd">Use o botão acima. No menu da esquerda, <b>Tokens</b> já vem selecionado. Você vai cair nesta tela:</p>
              <a className="gshot" href="/guide/railway-1-tokens.png" target="_blank" rel="noopener noreferrer">
                <img src="/guide/railway-1-tokens.png" alt="Página de Tokens do Railway com o menu Tokens selecionado e a seção New Token" loading="lazy" />
              </a>
              <span className="gshot-cap">Toque na imagem pra ampliar</span>
            </div>
          </li>
          <li className="gstep">
            <div className="gnum">2</div>
            <div className="gbody">
              <p className="gt">Dê um nome e clique em <b>Create</b></p>
              <p className="gd">No campo <b>Name</b>, escreva qualquer nome (ex.: <i>ProjetoX</i>). Deixe <b>Workspace</b> como está (<i>No workspace</i>) e clique no botão roxo <b>Create</b>.</p>
              <a className="gshot" href="/guide/railway-2-create.png" target="_blank" rel="noopener noreferrer">
                <img src="/guide/railway-2-create.png" alt="Campo Name preenchido com ProjetoX e o botão Create destacado" loading="lazy" />
              </a>
            </div>
          </li>
          <li className="gstep">
            <div className="gnum">3</div>
            <div className="gbody">
              <p className="gt">Copie o código — ele aparece <b>só uma vez</b></p>
              <p className="gd">O Railway mostra o token uma única vez. Clique no ícone de <b>copiar</b> à direita. Não feche essa caixa antes de copiar!</p>
              <a className="gshot" href="/guide/railway-3-copy.png" target="_blank" rel="noopener noreferrer">
                <img src="/guide/railway-3-copy.png" alt="Caixa New Token mostrando o token e o ícone de copiar" loading="lazy" />
              </a>
            </div>
          </li>
          <li className="gstep">
            <div className="gnum">4</div>
            <div className="gbody">
              <p className="gt">Cole aqui e crie sua equipe</p>
              <p className="gd">Volte pra esta página, cole o código no campo <span className="gkbd">Railway Account Token</span> e clique em <b>Criar minha equipe</b>. Pronto. ✅</p>
            </div>
          </li>
        </ol>

        <div className="guide-foot">
          <p className="gd">Travou em algum passo?</p>
          <div className="guide-foot-btns">
            <a className="btn ghost small" href={RAILWAY_DOCS_URL} target="_blank" rel="noopener noreferrer">Doc do Railway<ArrowUR /></a>
            <a className="btn small" href={SUPORTE_HREF} target="_blank" rel="noopener noreferrer">Falar com o suporte<ArrowUR /></a>
          </div>
        </div>
      </div>
    </div>
  );
}

function Copy({ value }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="copy" aria-label="Copiar" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard indisponível */ }
    }}>{done ? 'copiado' : 'copiar'}</button>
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
        const skippedTip = name === 'licenca' ? 'Licença não ativada' : 'Etapa não concluída';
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
    if (!form.name || !form.email || !form.token || !form.pw) { setErr('Preencha projeto, email, senha e token.'); return; }
    setBusy(true);
    try {
      const g = await fetch('/api/solicitar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: form.email, name: form.name }) });
      const gd = await g.json().catch(() => ({}));
      if (g.status === 403) { setErr(gd.reason === 'nao_assinante' ? 'Este email não consta como comprador na hub.la.' : 'Não autorizado.'); setBusy(false); return; }
      if (!g.ok) { setErr('Erro: ' + (gd.error || g.status)); setBusy(false); return; }
      const p = await fetch('/api/provision', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: form.email, name: form.name, railway_token: form.token, workspace_id: form.ws || undefined, owner_password: form.pw }) });
      const pd = await p.json().catch(() => ({}));
      // o 400 de senha carrega `regra` explicando o critério; mostrar só o código deixa o usuário sem
      // saber o que corrigir. O 400 de email ficou mais restrito (alinhado ao validador do n8n), então
      // também precisa dizer o que é aceito em vez de devolver `email_invalido` cru.
      if (p.status !== 202) {
        const msg = pd.error === 'senha_invalida' ? `Senha fora da regra: ${pd.regra || 'de 8 a 64 caracteres, com pelo menos 1 letra maiúscula e 1 número'}.`
          : pd.error === 'email_invalido' ? 'Esse email não é aceito pelo n8n. Use um endereço sem acentos e sem pontos duplicados — ex: joao.silva@empresa.com.br.'
            : 'Erro: ' + (pd.error || p.status);
        setErr(msg); setBusy(false); return;
      }
      setProvId(pd.provision_id);
      setScreen('progress');
    } catch (e) { setErr('Falha de rede: ' + e.message); setBusy(false); }
  }

  function reset() {
    if (timer.current) clearInterval(timer.current);
    setScreen('form'); setProvId(null); setStatus(null); setBusy(false); setErr('');
  }

  useEffect(() => {
    if (!provId) return undefined;
    const poll = async () => {
      // A leitura de status é destrutiva para a credencial (sai uma vez só): dois polls sobrepostos
      // brigariam pelo claim e o perdedor não recebe nada — daí o guard de in-flight e o merge abaixo.
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        const r = await fetch('/api/status/' + provId);
        const d = await r.json();
        // Nunca deixa uma resposta posterior apagar credencial já recebida (ela não volta).
        setStatus((prev) => ({ ...d, n8n_owner: d.n8n_owner ?? prev?.n8n_owner }));
        if (d.download_url || d.state === 'ready') { setScreen('done'); clearInterval(timer.current); }
        else if (String(d.state || '').startsWith('error')) { setScreen('error'); clearInterval(timer.current); }
      } catch { /* mantém o poll */ } finally { inFlight.current = false; }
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
          <span className="wordmark">EQUIPE <span className="inv">INVISÍVEL</span></span>
        </div>
        <span className="by">BY PAULO CHAVES</span>
      </header>

      <section className="hero">
        <GlassCube />
        <div className="hero-copy">
          <span className="eyebrow rise d1">PROVISIONAMENTO AUTÔNOMO</span>
          <h1 className="rise d2">Sua equipe <span className="inv">invisível</span>,<br />no ar em minutos.</h1>
          <p className="lede rise d3">Um n8n dedicado, licenciado e blindado — provisionado na sua própria conta Railway e entregue como um kit pronto pro Claude Code. Você não vê o trabalho. Só o resultado.</p>
          <ul className="facts rise d4">
            <li>n8n dedicado</li>
            <li>Licença ativada</li>
            <li>Kit governado</li>
            <li>Zero config</li>
          </ul>
        </div>

        <div className="panel rise d3">
          {screen === 'form' && (
            <>
              <span className="plabel">Provisionamento</span>
              <h2 className="ptitle">Crie sua equipe</h2>
              <p className="psub">Quatro campos. O resto a equipe invisível resolve por você.</p>
              <Field label="Nome do projeto" value={form.name} onChange={set('name')} placeholder="ex: Minha Loja" />
              <Field label="Seu email" type="email" value={form.email} onChange={set('email')} placeholder="será o login do seu n8n" />
              <Field label="Senha do administrador do seu n8n" type="password" value={form.pw} onChange={set('pw')} placeholder="de 8 a 64 caracteres, 1 maiúscula e 1 número" hint="É a senha que pedimos ao n8n na última etapa. Na tela final mostramos qual email e senha valem de verdade — guarde o que aparecer lá, porque esta instância não envia email de recuperação." />
              <Field label="Railway Account Token" type="password" value={form.token} onChange={set('token')} placeholder="cole o Account Token" hint="A gente usa só pra criar seu n8n. Não compartilhe com mais ninguém." />
              <div className="help-row">
                <button type="button" className="help-btn" onClick={() => setGuide(true)}>
                  <span className="qmark">?</span> Não sei onde achar esse token — me mostra o passo a passo
                </button>
                <a className="help-open" href={RAILWAY_TOKENS_URL} target="_blank" rel="noopener noreferrer">Abrir Railway <ArrowUR /></a>
              </div>
              <details className="adv">
                <summary>Opções avançadas</summary>
                <Field label="Workspace ID (opcional)" value={form.ws} onChange={set('ws')} placeholder="deixe vazio — descobrimos automaticamente" />
              </details>
              {err && <p className="err">{err}</p>}
              <button onClick={submit} disabled={busy} className="btn">
                {busy ? 'Validando…' : 'Criar minha equipe'}<ArrowUR />
              </button>
            </>
          )}

          {(screen === 'progress' || screen === 'error') && (
            <>
              <span className="plabel">{screen === 'error' ? 'Não deu pra criar agora' : 'Em andamento'}</span>
              <h2 className="ptitle">{screen === 'error' ? 'Quase lá — só ajustar' : 'Montando sua equipe…'}</h2>
              <p className="psub">{screen === 'error' ? 'Veja o motivo abaixo. Quase sempre é só corrigir e tentar de novo.' : 'Sete etapas. Pode levar alguns minutos.'}</p>
              <div style={{ marginTop: 22 }}><Stepper phases={status?.phases} /></div>
              {screen === 'error' ? (
                <>
                  <p className="err">{errInfo.msg}</p>
                  <button onClick={reset} className="btn">Tentar de novo<ArrowUR /></button>
                  {errInfo.plan ? (
                    <a href={RAILWAY_PLANS_URL} target="_blank" rel="noopener noreferrer">
                      <button className="btn ghost" style={{ marginTop: 12 }}>Ativar plano no Railway<ArrowUR /></button>
                    </a>
                  ) : errInfo.token ? (
                    <button type="button" onClick={() => setGuide(true)} className="btn ghost" style={{ marginTop: 12 }}>Ver como pegar o token certo</button>
                  ) : (
                    <a href={SUPORTE_HREF} target="_blank" rel="noopener noreferrer">
                      <button className="btn ghost" style={{ marginTop: 12 }}>Falar com o suporte<ArrowUR /></button>
                    </a>
                  )}
                  {errInfo.detail && <p className="note" style={{ opacity: 0.6 }}>Detalhe técnico: {errInfo.detail}</p>}
                </>
              ) : (
                <p className="note">Não feche a página enquanto a equipe trabalha.</p>
              )}
            </>
          )}

          {screen === 'done' && (
            <>
              <div className="done-mark"><Check /></div>
              <span className="plabel">Tudo pronto</span>
              <h2 className="ptitle">Sua equipe está no ar</h2>
              {status?.n8n_url && (
                <p className="linkrow">
                  n8n: <a href={status.n8n_url} target="_blank" rel="noopener noreferrer">{status.n8n_url}</a>
                </p>
              )}
              {status?.n8n_owner && (
                <div className="creds">
                  <span className="creds-label">Acesso ao painel do n8n</span>
                  <div className="cred-row">
                    <span className="ck">Email</span>
                    <code className="cv">{status.n8n_owner.email}</code>
                    <Copy value={status.n8n_owner.email} />
                  </div>
                  {status.n8n_owner.password && (
                    <div className="cred-row">
                      <span className="ck">Senha</span>
                      <code className="cv">{status.n8n_owner.password}</code>
                      <Copy value={status.n8n_owner.password} />
                    </div>
                  )}
                  <p className="creds-tip">
                    {status.n8n_owner.password
                      ? <>Guarde agora — mostramos só aqui. Você só precisa disso pra entrar no n8n pelo navegador. Se preferir, troque a senha (e o email) dentro do n8n em <b>Settings → Users</b>.</>
                      : 'Entre no n8n com o email e a senha que você escolheu no formulário.'}
                  </p>
                </div>
              )}
              {status?.download_url && (
                <a href={status.download_url}>
                  <button className="btn">Baixar meu client-kit<ArrowDown /></button>
                </a>
              )}
              <p className="note">Descompacte, abra a pasta no Claude Code e digite <code>/configurar</code>.</p>
            </>
          )}
        </div>
      </section>

      <footer className="foot">
        <div className="cols">
          <div className="col">
            <h4>Produto</h4>
            <p>n8n governado · Client-kit · Atualização mensal</p>
          </div>
          <div className="col">
            <h4>Como funciona</h4>
            <p>Compra na hub.la → provisão → download do kit</p>
          </div>
        </div>
        <span className="fbrand">© 2026 Equipe Invisível · by the author</span>
      </footer>

      <GuideModal open={guide} onClose={() => setGuide(false)} />
    </main>
  );
}
