import { makeRunner } from './harness.mjs';
const { t, done } = makeRunner('smoke');
t('harness carrega e t() funciona', true);
t('2+2=4', 2 + 2 === 4);
done();
