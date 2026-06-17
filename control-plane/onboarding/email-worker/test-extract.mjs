// test-extract.mjs — regressão da extração de license key (bug: tags HTML strigadas escondiam o ?key= do href).
import { extractKey } from './src/index.js';

let fails = 0;
const t = (n, c) => { if (!c) fails++; console.log(`${c ? '✅' : '❌'} ${n}`); };
const UUID = 'a1b2c3d4-5e6f-1a2b-9c0d-1e2f3a4b5c6d';

t('chave no href ?key= (quoted-printable)', extractKey(`<a href=3D"https://n8n.io/redeem?key=3D${UUID}">ativar</a>`) === UUID);
t('chave no ?key= simples', extractKey(`https://n8n.io/redeem?key=${UUID}`) === UUID);
t('uuid solto em texto', extractKey(`Sua chave: ${UUID}`) === UUID);
t('email sem chave → null', extractKey('Obrigado por usar a n8n. Bem-vindo!') === null);
t('headers DKIM não dão falso-positivo', extractKey('b=ZX6v3c4+NSTY1Jd+IXCezYI0mpKmulQYuN8\r\nDKIM-Signature: v=1') === null);
t('uuid quebrado por soft-break QP (=\\r\\n)', extractKey(`?key=3Da1b2c3d4-5e6f=\r\n-1a2b-9c0d-1e2f3a4b5c6d`) === UUID);

console.log(`\n${fails === 0 ? '🎉 extração OK' : `💥 ${fails} falha(s)`}`);
process.exit(fails === 0 ? 0 : 1);
