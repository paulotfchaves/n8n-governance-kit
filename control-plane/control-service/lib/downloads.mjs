// downloads.mjs — registry IN-MEMORY de downloads one-time (token → zip). Mesma filosofia do
// server.mjs: vive no processo Node de longa duracao (Railway). O zip fica em disco ate ser servido.
import { randomBytes } from 'node:crypto';

const _downloads = new Map(); // token → { zipPath, filename }

export function registerDownload(zipPath, slug) {
  const token = randomBytes(16).toString('hex');
  _downloads.set(token, { zipPath, filename: `equipe_invisivel_${slug || 'kit'}.zip` });
  return token;
}

// Uso unico: devolve { zipPath, filename } e remove do registry. null se invalido/ja usado.
export function consumeDownload(token) {
  const d = _downloads.get(token);
  if (!d) return null;
  _downloads.delete(token);
  return d;
}

export function _pending() { return _downloads.size; } // so p/ teste
