// test-extract.mjs — license key extraction regression (bug: stripped HTML tags were hiding the ?key= from the href).
import { extractKey } from './src/index.js';

let fails = 0;
const t = (n, c) => { if (!c) fails++; console.log(`${c ? '✅' : '❌'} ${n}`); };
const UUID = 'a1b2c3d4-5e6f-1a2b-9c0d-1e2f3a4b5c6d';

t('key in href ?key= (quoted-printable)', extractKey(`<a href=3D"https://n8n.io/redeem?key=3D${UUID}">activate</a>`) === UUID);
t('key in plain ?key=', extractKey(`https://n8n.io/redeem?key=${UUID}`) === UUID);
t('bare uuid in text', extractKey(`Your key: ${UUID}`) === UUID);
t('email without key → null', extractKey('Thank you for using n8n. Welcome!') === null);
t('DKIM headers do not false-positive', extractKey('b=ZX6v3c4+NSTY1Jd+IXCezYI0mpKmulQYuN8\r\nDKIM-Signature: v=1') === null);
t('uuid split by QP soft-break (=\\r\\n)', extractKey(`?key=3Da1b2c3d4-5e6f=\r\n-1a2b-9c0d-1e2f3a4b5c6d`) === UUID);

console.log(`\n${fails === 0 ? '🎉 extraction OK' : `💥 ${fails} failure(s)`}`);
process.exit(fails === 0 ? 0 : 1);
