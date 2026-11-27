import { createServer } from 'node:http';
import { createHash, createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { readRoster } from './roster.mjs';
import { VERSION, questions, normalizeCrm, indicators, themes, validateAnswer } from './public/survey.js';

const demo = process.argv.includes('--demo');
const env = process.env;
const port = Number(env.PORT || 3000);
const host = demo ? '127.0.0.1' : env.HOST || '127.0.0.1';
const adminKey = demo ? randomBytes(32).toString('hex') : env.ADMIN_KEY;
const pepper = demo ? randomBytes(32).toString('hex') : env.CRM_PEPPER;
const publicOrigin = demo ? '' : env.PUBLIC_ORIGIN || '';
const privacyContact = demo ? '' : (env.PRIVACY_CONTACT || '').trim();
const model = demo ? '' : env.OPENAI_MODEL;
const aiEnabled = Boolean(env.OPENAI_API_KEY && model);
const localRoster = !demo && env.CRM_ROSTER_PATH ? readRoster(env.CRM_ROSTER_PATH) : null;
const firestore = !demo && env.FIRESTORE_PROJECT_ID
  ? (await import('./firestore.mjs')).createFirestoreStore(env.FIRESTORE_PROJECT_ID, env.FIRESTORE_DATABASE_ID)
  : null;
if (!adminKey || !pepper || adminKey.length < 32 || pepper.length < 32 || adminKey === pepper) {
  throw Error('Configure ADMIN_KEY e CRM_PEPPER distintos com pelo menos 32 caracteres ou use npm run demo.');
}
if (publicOrigin && (new URL(publicOrigin).origin !== publicOrigin || !publicOrigin.startsWith('https://'))) {
  throw Error('PUBLIC_ORIGIN deve ser a origem HTTPS, sem barra final.');
}
const secure = Boolean(publicOrigin);
const cookieName = secure ? '__Host-raja' : 'raja_session';
const path = demo ? ':memory:' : env.DB_PATH || './data/rajacoop.sqlite';
if (!firestore && path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
const db = firestore ? null : new DatabaseSync(path);
db?.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id=1), phase TEXT, baseline INTEGER, followup INTEGER);
  INSERT OR IGNORE INTO settings VALUES (1, 'closed', 0, 0);
  CREATE TABLE IF NOT EXISTS responses (
    id INTEGER PRIMARY KEY, phase TEXT NOT NULL, fingerprint TEXT NOT NULL,
    received_at TEXT NOT NULL, version TEXT NOT NULL, answers TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]',
    UNIQUE(phase, fingerprint)
  );
  CREATE TABLE IF NOT EXISTS actions (id INTEGER PRIMARY KEY, payload TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS records (id INTEGER PRIMARY KEY, payload TEXT NOT NULL);
`);
const phases = { baseline: 'Diagnóstico inicial', followup: 'Avaliação pós-piloto' };
const minimum = 5;
const actionsStates = ['Planejada', 'Em andamento', 'Concluída'];
const mac = (secret, value) => createHmac('sha256', secret).update(value).digest('base64url');
const fingerprint = (phase, crm) => mac(pepper, `crm:${phase}:${crm}`);
const digest = value => createHash('sha256').update(value).digest();
const equal = (a, b) => timingSafeEqual(digest(a), digest(b));
const allowlist = !demo && env.CRM_ALLOWLIST_PATH ? new Set(
  readFileSync(env.CRM_ALLOWLIST_PATH, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)
    .map(line => line.trim().toUpperCase()).filter(line => line && !line.startsWith('#')).map(line => {
      const crm = normalizeCrm(line);
      if (!crm) throw Error('Use um número de CRM por linha na lista de cooperados.');
      return crm;
    })
) : null;
if (allowlist && !allowlist.size) throw Error('A lista de cooperados está vazia.');
const staticFiles = new Map([
  ['/', ['index.html', 'text/html']], ['/painel', ['index.html', 'text/html']],
  ['/logo-rajacoop.png', ['logo-rajacoop.png', 'image/png']],
  ['/app.js', ['app.js', 'text/javascript']], ['/survey.js', ['survey.js', 'text/javascript']],
  ['/styles.css', ['styles.css', 'text/css']]
].map(([url, [file, type]]) => [url, { data: readFileSync(new URL(`./public/${file}`, import.meta.url)), type }]));
const insert = db?.prepare('INSERT OR IGNORE INTO responses (phase, fingerprint, received_at, version, answers, tags) VALUES (?, ?, ?, ?, ?, ?)');
const findResponse = db?.prepare('SELECT 1 FROM responses WHERE phase=? AND fingerprint=?');
const getSettings = () => firestore ? firestore.settings() : { ...db.prepare('SELECT phase, baseline, followup FROM settings WHERE id=1').get() };
const readList = table => firestore ? firestore.list(table) : db.prepare(`SELECT id, payload FROM ${table} ORDER BY id DESC`).all().map(row => ({ ...JSON.parse(row.payload), id: row.id }));
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());

if (demo) {
  db.exec("UPDATE settings SET phase='baseline', baseline=60, followup=60 WHERE id=1");
  for (const [phase, size] of [['baseline', 28], ['followup', 19]]) {
    for (let i = 0; i < size; i++) {
      const answers = Object.fromEntries(questions.map((q, j) => {
        const sample = (i * 7 + j * 3) % 13;
        if (q.type === 'multi') return [q.id, [[0], [0, 1], [1, 2], [2], [0, 4]][sample % 5]];
        if (q.type === 'text') return [q.id, i % 4 === 0 ? (q.id === 'suggestion'
          ? ['Avisar com antecedência sobre assembleias.', 'Enviar um resumo das negociações.', 'Oferecer horários alternativos.'][(i / 4) % 3]
          : 'Manter a disponibilidade da equipe para esclarecer dúvidas.') : ''];
        if (q.type === 'scale') return [q.id, Math.max(0, Math.min(4, Math.floor((sample + (phase === 'followup' ? 3 : 0)) / 3)))];
        return [q.id, q.id === 'priority' ? [0, 1, 1, 2, 3, 4, 1][sample % 7] : sample % q.options.length];
      }));
      insert.run(phase, mac(pepper, `demo:${phase}:${i}`), new Date().toISOString(), VERSION, JSON.stringify(answers), JSON.stringify(i % 4 === 0 ? [i % 3] : []));
    }
  }
  db.prepare('INSERT INTO actions (payload) VALUES (?)').run(JSON.stringify({
    name: 'Calendário de comunicados da cooperativa', owner: 'Secretaria executiva',
    due: today(), metric: 'Comunicados publicados / previstos', evidence: 'Preferências de comunicação no diagnóstico',
    target: 'Publicar 4 comunicados no piloto', resources: 'Agenda editorial e equipe de comunicação',
    status: 'Em andamento', completed: ''
  }));
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };
const sessionCookie = () => {
  const data = `${Date.now() + 8 * 3600_000}.${randomBytes(18).toString('base64url')}`;
  return `${cookieName}=${data}.${mac(adminKey, data)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure ? '; Secure' : ''}`;
};
function isAdmin(req) {
  const value = req.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  const parts = value?.split('.') || [];
  if (parts.length !== 3 || Number(parts[0]) <= Date.now() || !/^\d+$/.test(parts[0])) return false;
  return equal(mac(adminKey, parts.slice(0, 2).join('.')), parts[2]);
}
const attempts = new Map();
setInterval(() => { for (const [key, limit] of attempts) if (limit.until < Date.now()) attempts.delete(key); }, 300_000).unref();
function throttle(key, max, duration) {
  const now = Date.now();
  const bucket = attempts.get(key);
  if (!bucket || bucket.until <= now) {
    attempts.set(key, { count: 1, until: now + duration });
    return;
  }
  if (++bucket.count > max) fail(429, 'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.');
}
function requireSameOrigin(req) {
  const origin = req.headers.origin;
  const expected = publicOrigin || `http://${req.headers.host}`;
  if (origin !== expected || req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'Origem inválida.');
}
async function readJson(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) fail(415, 'Formato inválido.');
  const buffer = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32_768) fail(413, 'O envio é maior que o permitido.');
    buffer.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(buffer).toString('utf8')); } catch { fail(400, 'Envio inválido.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Envio inválido.');
  return body;
}
const send = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};
const percent = (count, total) => total ? Math.round(count * 1000 / total) / 10 : null;
async function getResponses(phase) {
  const rows = firestore ? await firestore.responses(phase) :
    db.prepare('SELECT id, version, answers, tags FROM responses WHERE phase=? ORDER BY id DESC').all(phase)
      .map(row => ({ ...row, answers: JSON.parse(row.answers), tags: JSON.parse(row.tags) }));
  return rows.filter(row => row.version === VERSION);
}

async function summarize(phase, invited) {
  const records = await getResponses(phase);
  const total = records.length;
  const results = questions.filter(q => q.type !== 'text').map(q => {
    const values = records.map(record => record.answers[q.id]).filter(value => validateAnswer(q, value));
    const options = q.extra ? [...q.options, q.extra] : q.options;
    const counts = options.map((label, index) => {
      const count = values.filter(value => q.type === 'multi' ? value.includes(index) : value === index).length;
      return { label, count, pct: percent(count, values.length) };
    });
    const rated = q.type === 'scale' ? values.filter(value => value < 5) : [];
    return { id: q.id, title: q.title, multi: q.type === 'multi', n: values.length, counts,
      rated: rated.length, favorableCount: q.type === 'scale' ? rated.filter(value => value >= 3).length : null,
      favorable: percent(rated.filter(value => value >= 3).length, rated.length) };
  });
  return { phase, label: phases[phase], version: VERSION, invited: invited || null, total, rate: percent(total, invited),
    results, themeCounts: themes.map((label, i) => ({ label, count: records.filter(row => row.tags.includes(i)).length })),
    commentCount: records.filter(row => row.answers.suggestion || row.answers.positive).length,
    codedCount: records.filter(row => row.tags.length).length };
}
const summaries = settings => Promise.all(Object.keys(phases).map(phase => summarize(phase, settings[phase])));
async function shareReport() {
  const [surveys, records] = await Promise.all([summaries(await getSettings()), readList('records')]);
  const transferable = surveys.filter(item => item.total >= minimum).map(({ results, themeCounts, ...rest }) => ({
    ...rest, results, themeCounts: themeCounts.filter(theme => theme.count >= minimum)
  }));
  return { title: 'Escuta Rajacoop', scope: 'Diagnóstico e avaliação após as ações-piloto', surveys: transferable,
    institutional: records.filter(row => row.denominator >= minimum).map(({ phase, indicator, start, end, numerator, denominator }) =>
      ({ phase: phases[phase], indicator: indicators.find(item => item.id === indicator).name, start, end, numerator, denominator, pct: percent(numerator, denominator) })),
    interpretation: 'Convite censitário e participação voluntária. Considere viés de não resposta, diferenças entre amostras e períodos, e o denominador de cada medida. A comparação não identifica causalidade. Temas qualitativos são marcados pela equipe; a ausência de um tema no arquivo pode refletir o limite de divulgação.' };
}
const prompt = 'Você é analista de pesquisa aplicada. Use apenas os dados consolidados fornecidos. Em português do Brasil, apresente achados com n e denominadores, limitações, e até três ações-piloto ligadas às evidências. Para cada ação indique responsável sugerido, prazo, indicador, linha de base quando disponível e método de avaliação. Distinga opiniões, comportamento declarado e registros institucionais. Não presuma causalidade e não invente dados, metas ou comentários. Sinalize quando as evidências forem insuficientes e proponha validação com cooperados e gestão.';
const field = (value, max, optional = false) => {
  if (typeof value !== 'string' || value.trim().length > max || (!optional && !value.trim())) fail(422, 'Verifique os campos obrigatórios e seus limites.');
  return value.trim();
};
const isoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const requireDate = value => {
  if (!isoDate(value)) fail(422, 'Informe uma data válida.');
  return value;
};
const validPhase = phase => Object.hasOwn(phases, phase);
const validId = id => firestore ? typeof id === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(id) : Number.isSafeInteger(id) && id > 0;
const updateItem = async (table, id, payload) => {
  if (id != null && !validId(id)) fail(422, 'Registro inválido.');
  if (firestore) {
    const saved = await firestore.saveItem(table, id, payload);
    if (!saved) fail(404, 'Registro não encontrado.');
    return saved;
  }
  if (id == null) return Number(db.prepare(`INSERT INTO ${table} (payload) VALUES (?)`).run(JSON.stringify(payload)).lastInsertRowid);
  if (!db.prepare(`UPDATE ${table} SET payload=? WHERE id=?`).run(JSON.stringify(payload), id).changes) fail(404, 'Registro não encontrado.');
  return id;
};
const remoteKey = req => req.socket.remoteAddress || 'local';
const notEligible = () => fail(422, 'CRM não localizado no cadastro da pesquisa. Confira o número ou fale com a equipe.');
const duplicateResponse = () => fail(409, 'Já existe uma resposta registrada para este CRM nesta etapa.');

function requireCrm(raw) {
  const crm = normalizeCrm(raw);
  if (!crm) fail(422, 'Informe um número de CRM válido.');
  if ((allowlist && !allowlist.has(crm)) || (localRoster && !localRoster.has(crm))) notEligible();
  return crm;
}

function requireCurrentPhase(phase, body) {
  if (!validPhase(phase)) fail(409, 'A coleta está encerrada no momento.');
  if (body.phase !== phase || body.version !== VERSION) fail(409, 'A pesquisa mudou. Recarregue a página antes de responder.');
}

async function api(req, res, url) {
  const route = url.pathname;
  const method = req.method;
  if (method === 'POST') requireSameOrigin(req);
  if (route === '/api/config' && method === 'GET') return send(res, 200, {
    demo, phase: (await getSettings()).phase, privacyContact, version: VERSION
  });
  if (route === '/api/identify' && method === 'POST') {
    throttle(`identify:${remoteKey(req)}`, 180, 60_000);
    const body = await readJson(req);
    const { phase } = await getSettings();
    requireCurrentPhase(phase, body);
    const crm = requireCrm(body.crm);
    if (body.voluntary !== true) fail(422, 'Confirme sua participação voluntária.');
    const key = fingerprint(phase, crm);
    const [registration, answered] = firestore
      ? await Promise.all([firestore.participant(crm), firestore.hasResponse(key)])
      : [{ required: Boolean(localRoster), profile: localRoster?.get(crm) }, findResponse.get(phase, key)];
    if (registration.required && !registration.profile) notEligible();
    if (answered) duplicateResponse();
    const participant = demo ? { name: 'Alex Ribeiro', specialty: 'Clínica Médica' } : registration.profile || null;
    return send(res, 200, { participant });
  }
  if (route === '/api/response' && method === 'POST') {
    throttle(`response:${remoteKey(req)}`, 1200, 10 * 60_000);
    const body = await readJson(req);
    const settings = await getSettings();
    requireCurrentPhase(settings.phase, body);
    const crm = requireCrm(body.crm);
    if (body.voluntary !== true) fail(422, 'Confirme sua participação voluntária.');
    const answers = {};
    for (const q of questions) {
      const value = body.answers?.[q.id];
      if (!validateAnswer(q, value)) fail(422, `Revise a resposta: ${q.title}`);
      answers[q.id] = q.type === 'text' ? value.trim() : value;
    }
    const key = fingerprint(settings.phase, crm);
    const result = firestore
      ? await firestore.submit(settings.phase, key, VERSION, answers, crm)
      : insert.run(settings.phase, key, new Date().toISOString(), VERSION, JSON.stringify(answers), '[]').changes ? 'saved' : 'duplicate';
    if (result === 'phase_changed') fail(409, 'A pesquisa mudou. Recarregue a página antes de responder.');
    if (result === 'not_eligible') notEligible();
    if (result === 'duplicate') duplicateResponse();
    return send(res, 201, { saved: true });
  }
  if (route === '/api/login' && method === 'POST') {
    const body = await readJson(req);
    if (!demo && (typeof body.key !== 'string' || !equal(body.key, adminKey))) {
      throttle(`login:${remoteKey(req)}`, 10, 15 * 60_000);
      fail(401, 'Chave de acesso inválida.');
    }
    res.setHeader('Set-Cookie', sessionCookie());
    return send(res, 200, { ok: true });
  }
  if (!route.startsWith('/api/admin/')) fail(404, 'Página indisponível.');
  if (!isAdmin(req)) fail(401, 'Entre no painel da equipe.');
  if (route === '/api/admin/logout' && method === 'POST') {
    res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure ? '; Secure' : ''}`);
    return send(res, 200, { ok: true });
  }
  if (route === '/api/admin/dashboard' && method === 'GET') {
    const settings = await getSettings();
    const [surveys, actions, records] = await Promise.all([summaries(settings), readList('actions'), readList('records')]);
    return send(res, 200, { settings, surveys, actions, records, aiEnabled, minimum });
  }
  if (route === '/api/admin/comments' && method === 'GET') {
    const phase = url.searchParams.get('phase');
    if (!validPhase(phase)) fail(422, 'Selecione uma etapa.');
    return send(res, 200, (await getResponses(phase)).filter(row => row.answers.suggestion || row.answers.positive)
      .map(({ id, answers, tags }) => ({ id, suggestion: answers.suggestion, positive: answers.positive, tags })));
  }
  if (route === '/api/admin/export' && method === 'GET') {
    const report = await shareReport();
    if (!report.surveys.length) fail(422, `São necessárias pelo menos ${minimum} respostas em uma etapa.`);
    return send(res, 200, { prompt, report });
  }
  if (route === '/api/admin/settings' && method === 'POST') {
    const { phase, baseline, followup } = await readJson(req);
    if ((!validPhase(phase) && phase !== 'closed') ||
      ![baseline, followup].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 100_000)) fail(422, 'Informe a etapa e o número de convidados de cada coleta.');
    if (validPhase(phase) && !(phase === 'baseline' ? baseline : followup)) fail(422, 'Informe o número de cooperados convidados da etapa aberta.');
    if (validPhase(phase) && !demo && !privacyContact) fail(422, 'Configure o contato de privacidade no servidor antes de abrir a coleta.');
    if (firestore) await firestore.saveSettings({ phase, baseline, followup });
    else db.prepare('UPDATE settings SET phase=?, baseline=?, followup=? WHERE id=1').run(phase, baseline, followup);
    return send(res, 200, { ok: true });
  }
  if (route === '/api/admin/tags' && method === 'POST') {
    const { id, tags } = await readJson(req);
    if (!validId(id) || !Array.isArray(tags) || tags.length > themes.length ||
      new Set(tags).size !== tags.length || !tags.every(i => Number.isInteger(i) && i >= 0 && i < themes.length)) fail(422, 'Temas inválidos.');
    const updated = firestore ? await firestore.tags(id, tags)
      : db.prepare('UPDATE responses SET tags=? WHERE id=?').run(JSON.stringify(tags), id).changes;
    if (!updated) fail(404, 'Comentário não encontrado.');
    return send(res, 200, { ok: true });
  }
  if (route === '/api/admin/action' && method === 'POST') {
    const b = await readJson(req);
    if (!actionsStates.includes(b.status)) fail(422, 'Selecione uma situação.');
    const payload = { name: field(b.name, 160), owner: field(b.owner, 100), due: requireDate(b.due),
      metric: field(b.metric, 160), evidence: field(b.evidence, 280), target: field(b.target, 120, true),
      resources: field(b.resources, 200, true), status: b.status, completed: b.status === 'Concluída' ? requireDate(b.completed) : '' };
    return send(res, 200, { id: await updateItem('actions', b.id, payload) });
  }
  if (route === '/api/admin/record' && method === 'POST') {
    const b = await readJson(req);
    if (!validPhase(b.phase) || !indicators.some(item => item.id === b.indicator) || !Number.isSafeInteger(b.numerator) ||
      !Number.isSafeInteger(b.denominator) || b.denominator < 1 || b.denominator > 1_000_000 ||
      b.numerator < 0 || b.numerator > b.denominator) fail(422, 'Verifique o indicador e os valores informados.');
    const start = requireDate(b.start);
    const end = requireDate(b.end);
    if (start > end) fail(422, 'A data final deve ser igual ou posterior à inicial.');
    return send(res, 200, { id: await updateItem('records', b.id, { phase: b.phase, indicator: b.indicator, start, end,
      numerator: b.numerator, denominator: b.denominator, source: field(b.source, 180) }) });
  }
  if (route === '/api/admin/ai' && method === 'POST') {
    await readJson(req);
    if (!aiEnabled) fail(503, 'A integração com IA ainda não foi configurada.');
    const report = await shareReport();
    if (!report.surveys.length) fail(422, `São necessárias pelo menos ${minimum} respostas em uma etapa.`);
    throttle('ai', 5, 60_000);
    let response;
    try {
      response = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST', headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, instructions: prompt, input: JSON.stringify(report), store: false, max_output_tokens: 3000 }),
        signal: AbortSignal.timeout(45_000)
      });
    } catch { fail(502, 'Não foi possível conectar à IA. Tente novamente ou baixe o relatório.'); }
    if (!response.ok) fail(502, 'A IA não conseguiu gerar a análise. Confira a configuração ou tente novamente.');
    const data = await response.json();
    const analysis = (data.output || []).filter(item => item.type === 'message')
      .flatMap(item => item.content || []).filter(item => item.type === 'output_text').map(item => item.text).join('\n').trim();
    if (!analysis) fail(502, 'A análise não retornou texto. Baixe o relatório ou tente novamente.');
    return send(res, 200, { analysis, incomplete: data.status === 'incomplete' });
  }
  fail(404, 'Página indisponível.');
}

const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; img-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const file = staticFiles.get(url.pathname);
    if (!file || !['GET', 'HEAD'].includes(req.method)) return send(res, 404, { error: 'Página indisponível.' });
    res.writeHead(200, { 'Content-Type': file.type.startsWith('image/') ? file.type : `${file.type}; charset=utf-8` });
    res.end(req.method === 'HEAD' ? undefined : file.data);
  } catch (error) {
    if (!error.status) console.error(error.message);
    if (!res.headersSent) send(res, error.status || 500, { error: error.status ? error.message : 'Ocorreu uma falha. Tente novamente.' });
  }
});
server.listen(port, host, () => console.log(`Escuta Rajacoop disponível em http://${host}:${server.address().port}${demo ? ' · Demonstração com dados fictícios' : ''}`));
