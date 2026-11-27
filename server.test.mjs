import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { VERSION, questions } from './public/survey.js';

const key = 'chave-exclusiva-para-o-teste-do-painel';
const answers = Object.fromEntries(questions.map(q => [q.id, q.type === 'text' ? '' : q.type === 'multi' ? [0] : 3]));

test('fluxo completo de coleta, deduplicação, pesquisa e análise', async t => {
  const work = await mkdtemp(join(tmpdir(), 'escuta-raja-'));
  const allowlist = join(work, 'crm.txt');
  const rosterPath = join(work, 'roster.json');
  await writeFile(allowlist, '12345\n12346\n12347\n12348\n12349\n');
  const profile = { name: 'Alex Teste', specialty: 'Clínica Médica' };
  const roster = ['12345', '12346', '12347', '12348', '12349'].map(crm => ({ crm: crm + '/MG', ...profile }));
  await writeFile(rosterPath, JSON.stringify(roster));
  const useEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const firestoreProject = useEmulator ? `demo-raja-${randomUUID().slice(0, 8)}` : '';
  if (useEmulator) {
    const { createFirestoreStore } = await import('./firestore.mjs');
    const { readRoster } = await import('./roster.mjs');
    await createFirestoreStore(firestoreProject).saveRoster('test-roster', [...readRoster(rosterPath)]);
  }
  const server = spawn(process.execPath, ['server.mjs'], {
    env: {
      ...process.env, PORT: '0', HOST: '127.0.0.1', PUBLIC_ORIGIN: '', DB_PATH: join(work, 'test.sqlite'),
      ADMIN_KEY: key, CRM_PEPPER: 'segredo-independente-apenas-para-teste', PRIVACY_CONTACT: 'equipe@example.invalid',
      FIRESTORE_PROJECT_ID: firestoreProject, FIRESTORE_DATABASE_ID: '',
      CRM_ROSTER_PATH: useEmulator ? '' : rosterPath,
      CRM_ALLOWLIST_PATH: useEmulator ? '' : allowlist, OPENAI_API_KEY: '', OPENAI_MODEL: ''
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const stopped = once(server, 'exit');
  t.after(async () => {
    server.kill();
    await stopped;
    await rm(work, { recursive: true, force: true });
  });
  let errors = '';
  server.stderr.setEncoding('utf8').on('data', data => { errors += data; });
  const [[output]] = await Promise.race([
    once(server.stdout, 'data').then(args => [args]),
    stopped.then(() => { throw Error(errors); })
  ]);
  const origin = output.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0];

  let cookie;
  async function request(path, expected, body, headers = {}) {
    const init = body === undefined ? { headers } : {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Origin: origin, ...headers }
    };
    if (cookie) init.headers.Cookie = cookie;
    const res = await fetch(`${origin}${path}`, init);
    assert.equal(res.status, expected, `${path}: ${res.status} ${res.status === expected ? '' : await res.text()}`);
    return res;
  }
  for (const path of ['/', '/painel', '/app.js', '/survey.js', '/styles.css']) await request(path, 200);
  const logo = await request('/logo-rajacoop.png', 200);
  assert.equal(logo.headers.get('content-type'), 'image/png');
  assert.equal((await (await request('/api/config', 200)).json()).phase, 'closed');
  const identification = { crm: '0012345', phase: 'baseline', version: VERSION, voluntary: true };
  await request('/api/identify', 409, identification);
  await request('/api/admin/dashboard', 401);
  await request('/api/login', 403, { key }, { Origin: 'https://example.invalid' });
  await request('/api/login', 401, { key: 'incorreta' });
  const login = await request('/api/login', 200, { key });
  cookie = login.headers.get('set-cookie').split(';')[0];
  await request('/api/admin/export', 422);
  await request('/api/admin/settings', 200, { phase: 'baseline', baseline: 10, followup: 10 });
  await request('/api/identify', 422, { ...identification, crm: '54321' });
  await request('/api/identify', 422, { ...identification, crm: '12345/MG' });
  await request('/api/identify', 422, { ...identification, voluntary: false });
  const welcome = await (await request('/api/identify', 200, identification)).json();
  assert.deepEqual(welcome, { participant: profile });
  const sample = { crm: '12345', phase: 'baseline', version: VERSION, voluntary: true, answers: { ...answers, suggestion: '<exemplo de resposta individual>' } };
  await request('/api/response', 422, { ...sample, crm: '00000' });
  await request('/api/response', 422, { ...sample, crm: '54321' });
  await request('/api/response', 422, { ...sample, voluntary: false });
  await request('/api/response', 422, { ...sample, answers: { ...answers, barriers: [0, 8] } });
  await request('/api/response', 201, sample);
  await request('/api/identify', 409, identification);
  await request('/api/response', 409, { ...sample, crm: '0012345' });
  const concurrent = await Promise.all([1, 2].map(() => fetch(`${origin}/api/response`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ ...sample, crm: '12346' })
  })));
  assert.deepEqual(concurrent.map(item => item.status).sort(), [201, 409]);
  for (let i = 12347; i <= 12349; i++) await request('/api/response', 201, { ...sample, crm: String(i) });
  const comments = await (await request('/api/admin/comments?phase=baseline', 200)).json();
  for (const row of comments) await request('/api/admin/tags', 200, { id: row.id, tags: [0] });
  const action = { name: 'Calendário', owner: 'Secretaria', due: '2026-12-10', metric: 'Publicações', evidence: 'Preferências declaradas', target: '', resources: '', status: 'Planejada' };
  const savedAction = await (await request('/api/admin/action', 200, action)).json();
  await request('/api/admin/action', 200, { ...action, id: savedAction.id, status: 'Concluída', completed: '2026-12-03' });
  const record = { phase: 'baseline', indicator: 'assembly', start: '2026-10-01', end: '2026-10-31', numerator: 2, denominator: 10, source: 'Ata' };
  await request('/api/admin/record', 422, { ...record, numerator: 20 });
  await request('/api/admin/record', 200, record);
  await request('/api/admin/settings', 200, { phase: 'followup', baseline: 10, followup: 10 });
  await request('/api/response', 409, { ...sample, crm: '12347' });
  await request('/api/response', 201, { ...sample, phase: 'followup' });
  const dashboard = await (await request('/api/admin/dashboard', 200)).json();
  assert.equal(dashboard.actions[0].status, 'Concluída');
  assert.deepEqual(dashboard.surveys.map(s => [s.total, s.rate]), [[5, 50], [1, 10]]);
  const { report } = await (await request('/api/admin/export', 200)).json();
  assert.equal(report.surveys.length, 1);
  assert.equal(report.surveys[0].themeCounts[0].count, 5);
  assert.equal(report.institutional[0].pct, 20);
  assert.doesNotMatch(JSON.stringify(report), /12345|Alex Teste|exemplo de resposta individual|fingerprint|Secretaria|Ata/);
  await request('/api/admin/ai', 503, {});
  await request('/api/admin/logout', 200, {});
  cookie = '';
  await request('/api/admin/comments?phase=baseline', 401);
});
