import { registerDownload, consumeDownload } from '../lib/downloads.mjs';
import { makeRunner } from './harness.mjs';

const { t, done } = makeRunner('downloads');

const tok = registerDownload('/tmp/kit-abc.zip', 'minha-loja');
t('register devolve token hex (32)', /^[0-9a-f]{32}$/.test(tok));

const d = consumeDownload(tok);
t('consume devolve zipPath', d.zipPath === '/tmp/kit-abc.zip');
t('filename = equipe_invisivel_{slug}.zip', d.filename === 'equipe_invisivel_minha-loja.zip');
t('consume e one-time (2a vez → null)', consumeDownload(tok) === null);
t('token invalido → null', consumeDownload('naoexiste') === null);

const tok2 = registerDownload('/tmp/x.zip', '');
t('slug vazio → fallback kit', consumeDownload(tok2).filename === 'equipe_invisivel_kit.zip');
done();
