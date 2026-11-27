import { sections, normalizeCrm, indicators, themes } from './survey.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('#privacy-dialog');
document.querySelector('#privacy').onclick = () => dialog.showModal();
const phaseNames = { baseline: 'Diagnóstico inicial', followup: 'Avaliação pós-piloto', closed: 'Coleta encerrada' };
const numbers = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const number = value => numbers.format(value);
const pct = value => value == null ? '—' : `${number(value)}%`;
const ratio = (a, b) => b ? a / b * 100 : null;
const escaped = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const formData = form => Object.fromEntries(new FormData(form));
const date = value => value ? value.split('-').reverse().join('/') : '—';
const selectOptions = (entries, picked) => entries.map(([key, label]) =>
  `<option value="${escaped(key)}" ${String(key) === String(picked) ? 'selected' : ''}>${escaped(label)}</option>`).join('');
const phasePairs = Object.entries(phaseNames).slice(0, 2);

async function api(path, body) {
  const response = await fetch(`/api/${path}`, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Não foi possível concluir.'), { status: response.status });
  return data;
}
function showError(form, error) {
  const status = form.querySelector('[role="alert"]');
  status.textContent = error.message || 'Falha de comunicação. Verifique a conexão e tente novamente.';
}
function wireForm(id, handler) {
  const form = document.querySelector(`#${id}`);
  form.onsubmit = async event => {
    event.preventDefault();
    const button = event.submitter || form.querySelector('[type="submit"]');
    const status = form.querySelector('[role="alert"]');
    if (status) status.textContent = '';
    button.disabled = true;
    try { await handler(formData(form), form); } catch (error) { showError(form, error); }
    finally { button.disabled = false; }
  };
}
function gotoHeading() {
  window.scrollTo(0, 0);
  const heading = app.querySelector('h1');
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
}
const press = label => `<button type="submit" class="press">${label}</button>`;
const alert = '<p class="error" role="alert"></p>';
const heroArt = `<div class="hero-art" aria-hidden="true"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="orbit orbit-three"></div><div class="spark spark-top">✦</div><div class="spark spark-bottom">✦</div><div class="bubble bubble-back"><span></span><span></span><span></span></div><div class="bubble bubble-front"><span></span><span></span><span></span></div></div>`;

let config;
let step = 0;
let crm = '';
let participant = null;
const answers = {};
let saved = false;

function landing() {
  const active = config.phase !== 'closed';
  app.innerHTML = `
    ${config.demo ? '<p class="demo-banner"><span></span> Modo demonstração · dados fictícios</p>' : ''}
    <div class="hero">
      <div class="hero-text"><p class="eyebrow">${active ? phaseNames[config.phase] : 'Pesquisa de relacionamento'}</p>
      <h1>Sua voz faz<br>a <em>diferença.</em></h1>
      <p>Ajude a Rajacoop a melhorar a comunicação, fortalecer o relacionamento e criar mais oportunidades de participação.</p></div>${heroArt}
    </div>
    <div class="landing-grid">
      <section class="card identity">
        <div class="tile" aria-hidden="true">●<i></i></div>
        <h2>${active ? 'Vamos começar?' : 'Coleta encerrada'}</h2>
        <p class="muted">${active ? 'Informe apenas o número do seu CRM, sem /MG.' : 'A pesquisa está fechada para novos envios neste momento.'}</p>
        ${active ? `<form id="identity">
          <label for="crm">Número do CRM</label>
          <input id="crm" name="crm" value="${escaped(crm)}" type="text" inputmode="numeric" pattern="[0-9]{1,10}" maxlength="10" autocomplete="off" placeholder="Apenas números" required>
          <label class="check"><input type="checkbox" name="voluntary" ${crm ? 'checked' : ''} required><span>Li as informações sobre a pesquisa e desejo participar voluntariamente.</span></label>
          ${alert}${press('Entrar na pesquisa')}
        </form>` : ''}
      </section>
      <aside class="about"><h2>Como funciona</h2>
         <div><span class="info-icon" aria-hidden="true">◷</span><p><strong>Em cerca de 6 minutos</strong><small>Responda no celular ou computador.</small></p></div>
         <div><span class="info-icon" aria-hidden="true">◇</span><p><strong>Apenas o CRM</strong><small>Uma resposta por cooperado em cada etapa.</small></p></div>
         <div><span class="info-icon" aria-hidden="true">▤</span><p><strong>Resultados consolidados</strong><small>As respostas ajudam a definir e avaliar as ações-piloto.</small></p></div>
         <button class="text-button" id="about-privacy">Ler sobre privacidade</button>
      </aside>
    </div>`;
  document.querySelector('#about-privacy').onclick = () => dialog.showModal();
  if (active) wireForm('identity', async data => {
    const identifiedCrm = normalizeCrm(data.crm);
    if (!identifiedCrm) throw Error('Digite um número de CRM válido.');
    const result = await api('identify', { crm: identifiedCrm, phase: config.phase, version: config.version, voluntary: true });
    crm = identifiedCrm;
    participant = result.participant;
    if (participant) welcome();
    else { step = 1; survey(); }
    gotoHeading();
  });
}

function welcome() {
  app.innerHTML = `<section class="card success welcome">
    <div class="tile" aria-hidden="true">✓</div>
    <h1>Bem-vindo, Dr. ${escaped(participant.name)}!</h1>
    <p class="specialty">${escaped(participant.specialty)}</p>
    <p>Obrigado por participar da nossa pesquisa.</p>
    <div class="toolbar"><button id="start-questions" class="press" type="button">Começar questionário</button>
    <button id="change-crm" class="secondary" type="button">Trocar CRM</button></div>
  </section>`;
  document.querySelector('#start-questions').onclick = () => { step = 1; survey(); gotoHeading(); };
  document.querySelector('#change-crm').onclick = () => {
    crm = '';
    participant = null;
    Object.keys(answers).forEach(key => delete answers[key]);
    landing();
    gotoHeading();
  };
}

function renderQuestion(q, index) {
  const title = `<span class="q-number">${index}.</span> ${escaped(q.title)}`;
  if (q.type === 'text') return `<div class="question"><label for="${q.id}">${title} <small>(opcional)</small></label>
    <textarea name="${q.id}" id="${q.id}" maxlength="1000" rows="4" placeholder="Escreva sua resposta em até 1.000 caracteres">${escaped(answers[q.id])}</textarea></div>`;
  const options = q.extra ? [...q.options, q.extra] : q.options;
  return `<fieldset class="question"><legend>${title}</legend>
    ${q.type === 'multi' ? '<small class="muted">Selecione todas as opções aplicáveis.</small>' : ''}
    <div class="choices ${q.type === 'scale' ? 'scale' : ''}">${options.map((option, i) => {
      const multi = q.type === 'multi';
      const selected = multi ? answers[q.id]?.includes(i) : answers[q.id] === i;
      return `<label class="choice ${q.extra && i === 5 ? 'scale-extra' : ''}"><input name="${q.id}" value="${i}" type="${multi ? 'checkbox' : 'radio'}" ${multi ? '' : 'required'} ${selected ? 'checked' : ''}><span>${escaped(option)}</span></label>`;
    }).join('')}</div></fieldset>`;
}
function remember(form, section) {
  const data = new FormData(form);
  for (const q of section.questions) {
    if (q.type === 'text') answers[q.id] = data.get(q.id) || '';
    else if (q.type === 'multi') answers[q.id] = data.getAll(q.id).map(Number);
    else if (data.has(q.id)) answers[q.id] = Number(data.get(q.id));
  }
}
function survey() {
  if (saved) {
    app.innerHTML = `<section class="card success"><div class="tile" aria-hidden="true">✓</div><h1>Resposta registrada!</h1><p>Obrigado por participar. Sua contribuição ajuda a Rajacoop a definir as próximas ações de relacionamento.</p><a class="press" href="/">Voltar ao início</a></section>`;
    return;
  }
  if (!step) { landing(); return; }
  const section = sections[step - 1];
  const offset = sections.slice(0, step - 1).reduce((total, s) => total + s.questions.length, 0);
  app.innerHTML = `<div class="survey-wrap"><div class="step-heading"><p class="eyebrow">${phaseNames[config.phase]}</p><span>Etapa ${step} de ${sections.length}</span></div>
    <progress max="${sections.length}" value="${step}" aria-label="Etapa atual"></progress>
    <h1>${section.name}</h1><p class="muted">${section.intro}</p>
    <form class="card question-card" id="survey-form">${section.questions.map((q, i) => renderQuestion(q, offset + i + 1)).join('')}
      ${step === sections.length ? '<p class="muted">Evite nomes e dados pessoais nos campos abertos.</p>' : ''}
      ${alert}<div class="form-actions"><button class="secondary" type="button" id="back">Voltar</button>${press(step === sections.length ? 'Enviar respostas' : 'Continuar')}</div>
    </form></div>`;
  const form = document.querySelector('#survey-form');
  document.querySelector('#back').onclick = () => {
    remember(form, section);
    --step;
    if (!step && participant) welcome();
    else survey();
    gotoHeading();
  };
  for (const q of section.questions.filter(q => q.type === 'multi')) {
    const group = Array.from(form.elements[q.id]);
    for (const box of group) box.addEventListener('change', () => {
      if (!box.checked) return;
      if (Number(box.value) === q.exclusive) group.filter(item => item !== box).forEach(item => { item.checked = false; });
      else group[q.exclusive].checked = false;
    });
  }
  wireForm('survey-form', async () => {
    remember(form, section);
    const missing = section.questions.find(q => q.type === 'multi' && !answers[q.id].length);
    if (missing) {
      form.elements[missing.id][0].focus();
      throw Error(`Escolha pelo menos uma opção. ${missing.title}`);
    }
    if (step === sections.length) {
      await api('response', { crm, phase: config.phase, version: config.version, voluntary: true, answers });
      saved = true;
      crm = '';
      participant = null;
      Object.keys(answers).forEach(key => delete answers[key]);
    } else ++step;
    survey();
    gotoHeading();
  });
}

let dashboard;
let tab = 'Visão geral';
let phase = 'baseline';
let questionId = 'priority';
const tabs = ['Visão geral', 'Comentários', 'IA e exportação', 'Plano de ação', 'Indicadores', 'Coleta'];

async function loadDashboard() {
  try { dashboard = await api('admin/dashboard'); renderDashboard(); }
  catch (error) {
    if (error.status === 401) login();
    else app.innerHTML = `<section class="card success"><h1>Painel indisponível</h1><p>${escaped(error.message)}</p><a class="secondary" href="/painel">Tentar novamente</a></section>`;
  }
}
function login() {
  app.innerHTML = `<section class="card access"><p class="eyebrow">Rajacoop</p><h1>Painel da equipe</h1>
    <p class="muted">${config.demo ? 'Explore o painel com dados fictícios.' : 'Área reservada para acompanhamento e análise da pesquisa.'}</p>
    <form id="login">${config.demo ? '' : '<label for="key">Chave de acesso</label><input type="password" id="key" name="key" autocomplete="current-password" required>'}
    ${alert}${press(config.demo ? 'Abrir demonstração' : 'Entrar no painel')}</form></section>`;
  wireForm('login', async data => { await api('login', data); await loadDashboard(); gotoHeading(); });
}
const metric = (title, value, description) => `<article class="card metric"><span>${title}</span><strong>${value}</strong><small>${description}</small></article>`;
function bars(result) {
  if (!result?.n) return '<p class="muted">Ainda não há respostas nesta etapa.</p>';
  return `<div class="bars">${result.counts.map(option => `<div class="bar-row"><div><span>${escaped(option.label)}</span><strong>${option.count} · ${pct(option.pct)}</strong></div><progress max="100" value="${option.pct}" aria-label="${escaped(option.label)}"></progress></div>`).join('')}</div>`;
}
function overview() {
  const survey = dashboard.surveys.find(item => item.phase === phase);
  const result = survey.results.find(q => q.id === questionId);
  const satisfaction = survey.results.find(q => q.id === 'satisfaction');
  const comparable = [
    ['Conhecimento da cobrança', 'billing'], ['Satisfação', 'satisfaction'], ['Valor percebido', 'value'],
    ['Confiança', 'trust'], ['Clareza da comunicação', 'clarity'], ['Interesse em participar', 'interest']
  ];
  return `<div class="panel-heading"><h2>Resultados da pesquisa</h2><label>Etapa<select id="overview-phase">${selectOptions(phasePairs, phase)}</select></label></div>
    <div class="metrics">${metric('Respostas válidas', number(survey.total), survey.label)}${metric('Taxa de resposta', pct(survey.rate), survey.invited ? `${number(survey.invited)} convidados` : 'Convidados ainda não informados')}${metric('Satisfação favorável', pct(satisfaction.favorable), `${satisfaction.rated} avaliações válidas`)}${metric('Respostas com comentários', number(survey.commentCount), `${survey.codedCount} com temas marcados`)}</div>
    <div class="dashboard-grid"><section class="card"><h3>Distribuição por pergunta</h3><label for="result">Pergunta</label><select id="result">${selectOptions(survey.results.map(q => [q.id, q.title]), questionId)}</select>
    <p class="muted chart-note">${result.n} respostas válidas para esta pergunta.${result.multi ? ' Opções múltiplas podem somar mais de 100%.' : ''}</p>${bars(result)}</section>
    <section class="card"><h3>Comparação entre etapas</h3><p class="muted">Percentual nas duas categorias mais altas. As bases refletem as avaliações válidas de cada etapa.</p>
      <div class="table-wrap"><table><thead><tr><th>Dimensão</th><th>Inicial</th><th>Pós-piloto</th><th>Diferença</th></tr></thead><tbody>
      ${comparable.map(([label, id]) => {
        const [before, after] = dashboard.surveys.map(item => item.results.find(q => q.id === id));
        const delta = before.favorable == null || after.favorable == null ? null : after.favorable - before.favorable;
        return `<tr><th>${label}</th><td>${pct(before.favorable)}<small>n = ${before.rated}</small></td><td>${pct(after.favorable)}<small>n = ${after.rated}</small></td><td>${delta == null ? '—' : `${delta > 0 ? '+' : ''}${number(delta)} p.p.`}</td></tr>`;
      }).join('')}</tbody></table></div></section></div>`;
}
function settings() {
  const current = dashboard.settings;
  return `<section class="card settings"><h2>Configurar coleta</h2><p class="muted">Informe o número de convidados efetivos de cada etapa. O link da pesquisa acompanha a etapa aberta.</p>
    <form id="settings-form"><label for="phase">Etapa aberta</label><select id="phase" name="phase">${selectOptions(Object.entries(phaseNames), current.phase)}</select>
    <div class="field-row"><label>Convidados no diagnóstico<input type="number" name="baseline" min="0" max="100000" value="${current.baseline}" required></label>
    <label>Convidados no pós-piloto<input type="number" name="followup" min="0" max="100000" value="${current.followup}" required></label></div>
    ${alert}${press('Salvar configuração')}<p id="settings-ok" class="muted" role="status"></p></form></section>`;
}
function comments() {
  return `<div class="panel-heading"><div><h2>Temas dos comentários</h2><p class="muted">Leia as respostas abertas e marque os temas recorrentes.</p></div>
    <label>Etapa<select id="comments-phase">${selectOptions(phasePairs, phase)}</select></label></div>
    <div id="comment-list"><p role="status">Carregando comentários…</p></div>`;
}
async function loadComments() {
  const list = document.querySelector('#comment-list');
  const chosen = phase;
  try {
    const rows = await api(`admin/comments?phase=${chosen}`);
    if (!list.isConnected || chosen !== phase) return;
    const summary = dashboard.surveys.find(item => item.phase === phase);
    list.innerHTML = `<p class="muted">${summary.codedCount} de ${summary.commentCount} respostas com comentários já têm temas marcados.</p>` +
      (rows.length ? rows.map(row => `<form id="comment-${row.id}" class="card comment">
        ${row.suggestion ? `<h3>Mudança sugerida</h3><p>${escaped(row.suggestion)}</p>` : ''}
        ${row.positive ? `<h3>Prática a manter</h3><p>${escaped(row.positive)}</p>` : ''}
        <fieldset><legend>Temas</legend><div class="tag-list">${themes.map((theme, i) => `<label class="choice"><input type="checkbox" name="tag" value="${i}" ${row.tags.includes(i) ? 'checked' : ''}><span>${escaped(theme)}</span></label>`).join('')}</div></fieldset>
        ${alert}<button class="secondary" type="submit">Salvar temas</button><span class="status-note" role="status"></span></form>`).join('') : '<p class="card">Ainda não há comentários nesta etapa.</p>');
    rows.forEach(row => wireForm(`comment-${row.id}`, async (_, form) => {
      const tags = new FormData(form).getAll('tag').map(Number);
      await api('admin/tags', { id: row.id, tags });
      summary.codedCount += Number(Boolean(tags.length)) - Number(Boolean(row.tags.length));
      row.tags = tags;
      list.firstElementChild.textContent = `${summary.codedCount} de ${summary.commentCount} respostas com comentários já têm temas marcados.`;
      form.querySelector('[role="status"]').textContent = 'Temas salvos.';
    }));
  } catch (error) { list.textContent = error.message; }
}
function aiPanel() {
  const ready = dashboard.surveys.some(survey => survey.total >= dashboard.minimum);
  return `<section class="card"><p class="eyebrow">Do diagnóstico ao piloto</p><h2>Análise com IA</h2>
    <p class="muted">Use frequências, denominadores e temas consolidados para levantar prioridades. A equipe valida os achados antes de definir as ações.</p>
    <p class="muted">Etapas com pelo menos ${dashboard.minimum} respostas entram no relatório. Temas abertos só aparecem quando marcados em pelo menos ${dashboard.minimum} respostas.</p>
    ${!ready ? '<p>O relatório será habilitado quando uma etapa atingir esse mínimo.</p>' : ''}
    ${!dashboard.aiEnabled ? '<p>A integração direta requer configuração no servidor. O arquivo JSON inclui um roteiro para análise externa.</p>' : ''}
    <div class="toolbar"><button id="download-json" class="secondary" ${ready ? '' : 'disabled'}>Baixar JSON para IA</button>
    <button id="download-csv" class="secondary" ${ready ? '' : 'disabled'}>Baixar CSV consolidado</button>
    ${dashboard.aiEnabled ? `<button id="run-ai" class="press" ${ready ? '' : 'disabled'}>Gerar análise com IA</button>` : ''}</div>
    <p id="export-status" role="status" class="muted"></p><pre id="analysis" hidden></pre></section>`;
}
function download(name, content, type) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type }));
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function bindExport(id, task) {
  const button = document.querySelector(`#${id}`);
  if (!button) return;
  button.onclick = async () => {
    const status = document.querySelector('#export-status');
    status.textContent = id === 'run-ai' ? 'Gerando análise…' : 'Preparando relatório…';
    button.disabled = true;
    try { status.textContent = await task() || ''; }
    catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  };
}
function csvReport(report) {
  const rows = [['Etapa', 'Tipo', 'Pergunta ou indicador', 'Opção ou período', 'Contagem', 'Base', 'Percentual']];
  for (const survey of report.surveys) {
    rows.push([survey.label, 'Taxa de resposta', '', '', survey.total, survey.invited, survey.rate]);
    for (const result of survey.results) {
      for (const option of result.counts) rows.push([survey.label, 'Resposta', result.title, option.label, option.count, result.n, option.pct]);
    }
    for (const theme of survey.themeCounts) rows.push([survey.label, 'Tema', theme.label, '', theme.count, survey.commentCount, '']);
  }
  for (const item of report.institutional) rows.push([item.phase, 'Registro institucional', item.indicator, `${item.start} a ${item.end}`, item.numerator, item.denominator, item.pct]);
  return '\uFEFF' + rows.map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(';')).join('\r\n');
}
const actionStatus = ['Planejada', 'Em andamento', 'Concluída'];
let editAction;
let editRecord;
function input(label, name, value, max, required = true) {
  return `<label>${label}<input type="text" name="${name}" value="${escaped(value)}" maxlength="${max}" ${required ? 'required' : ''}></label>`;
}
function dateInput(label, name, value, required = true) {
  return `<label>${label}<input type="date" name="${name}" value="${escaped(value)}" ${required ? 'required' : ''}></label>`;
}
function actionPanel() {
  const item = dashboard.actions.find(row => row.id === editAction) || {};
  const done = dashboard.actions.filter(row => row.status === 'Concluída' && row.completed <= row.due).length;
  return `<div class="panel-heading"><div><h2>Plano de ação</h2><p class="muted">${done} de ${dashboard.actions.length} ações concluídas no prazo · ${pct(ratio(done, dashboard.actions.length))}</p></div></div>
    <div class="dashboard-grid"><section class="card"><h3>${item.id ? 'Editar ação-piloto' : 'Registrar ação-piloto'}</h3><form id="action-form">
      ${input('Ação', 'name', item.name, 160)}${input('Evidência que motiva a ação', 'evidence', item.evidence, 280)}
      <div class="field-row">${input('Responsável', 'owner', item.owner, 100)}${dateInput('Prazo', 'due', item.due)}</div>
      ${input('Indicador de acompanhamento', 'metric', item.metric, 160)}${input('Meta (opcional)', 'target', item.target, 120, false)}
      ${input('Recursos (opcional)', 'resources', item.resources, 200, false)}
      <div class="field-row"><label>Situação<select name="status" id="action-status">${selectOptions(actionStatus.map(value => [value, value]), item.status)}</select></label>
      <div id="completion" ${item.status === 'Concluída' ? '' : 'hidden'}>${dateInput('Data de conclusão', 'completed', item.completed, item.status === 'Concluída')}</div></div>
      ${alert}<div class="toolbar">${press('Salvar ação')}${item.id ? '<button type="button" id="cancel-action" class="secondary">Cancelar</button>' : ''}</div>
    </form></section><section class="card"><h3>Ações registradas</h3>
    ${dashboard.actions.map(row => `<article class="item"><span class="pill">${row.status}</span><h4>${escaped(row.name)}</h4>
      <p>${escaped(row.evidence)}</p><p class="muted">${escaped(row.owner)} · Prazo ${date(row.due)}${row.completed ? ` · Conclusão ${date(row.completed)}` : ''}</p>
      <p><strong>Indicador</strong> ${escaped(row.metric)}</p>${row.target ? `<p><strong>Meta</strong> ${escaped(row.target)}</p>` : ''}
      <button class="text-button" type="button" data-action="${row.id}">Editar ação</button></article>`).join('') || '<p class="muted">Nenhuma ação registrada.</p>'}
    </section></div>`;
}
function indicatorPanel() {
  const item = dashboard.records.find(row => row.id === editRecord) || {};
  const current = indicators.find(x => x.id === item.indicator) || indicators[0];
  return `<div class="panel-heading"><div><h2>Indicadores institucionais</h2><p class="muted">Registre a linha de base e os resultados do piloto com períodos e fontes comparáveis.</p></div></div>
    <div class="dashboard-grid"><section class="card"><h3>${item.id ? 'Editar medição' : 'Registrar medição'}</h3><form id="record-form">
    <label>Etapa<select name="phase">${selectOptions(phasePairs, item.phase)}</select></label>
    <label>Indicador<select name="indicator" id="indicator-kind">${selectOptions(indicators.map(x => [x.id, x.name]), current.id)}</select></label>
    <div class="field-row">${dateInput('Início do período', 'start', item.start)}${dateInput('Fim do período', 'end', item.end)}</div>
    <div class="field-row"><label><span id="n-label">${current.numerator}</span><input type="number" name="numerator" min="0" max="1000000" value="${item.numerator ?? ''}" required></label>
    <label><span id="d-label">${current.denominator}</span><input type="number" name="denominator" min="1" max="1000000" value="${item.denominator ?? ''}" required></label></div>
    ${input('Fonte institucional', 'source', item.source, 180)}${alert}<div class="toolbar">${press('Salvar medição')}${item.id ? '<button type="button" id="cancel-record" class="secondary">Cancelar</button>' : ''}</div>
    </form></section><section class="card"><h3>Medições registradas</h3>
    ${dashboard.records.map(row => `<article class="item"><span class="pill">${phaseNames[row.phase]}</span>
      <h4>${indicators.find(x => x.id === row.indicator).name}</h4><p><strong>${pct(ratio(row.numerator, row.denominator))}</strong> · ${number(row.numerator)} / ${number(row.denominator)}</p>
      <p class="muted">${date(row.start)} a ${date(row.end)} · ${escaped(row.source)}</p>
      <button class="text-button" type="button" data-record="${row.id}">Editar medição</button></article>`).join('') || '<p class="muted">Nenhuma medição registrada.</p>'}
    </section></div>`;
}
function renderDashboard() {
  const views = { 'Visão geral': overview, 'Comentários': comments, 'IA e exportação': aiPanel, 'Plano de ação': actionPanel, 'Indicadores': indicatorPanel, 'Coleta': settings };
  app.innerHTML = `${config.demo ? '<p class="demo-banner"><span></span> Modo demonstração · dados fictícios</p>' : ''}
    <div class="panel-hero"><div><p class="eyebrow">Pesquisa com cooperados</p><h1>Painel da equipe</h1></div>
    <div class="panel-tools"><a class="secondary" href="/">Abrir pesquisa</a><button id="logout" class="secondary">Sair</button></div></div>
    <nav class="tabs" aria-label="Seções do painel">${tabs.map(name => `<button type="button" data-tab="${name}" ${name === tab ? 'aria-current="page"' : ''}>${name}</button>`).join('')}</nav>
    <div id="dashboard-content">${views[tab]()}</div>`;
  document.querySelectorAll('[data-tab]').forEach(button => {
    button.onclick = () => { tab = button.dataset.tab; renderDashboard(); document.querySelector('[aria-current="page"]').focus(); };
  });
  document.querySelector('#logout').onclick = async () => {
    try { await api('admin/logout', {}); login(); gotoHeading(); } catch { window.location.reload(); }
  };
  if (tab === 'Visão geral') {
    document.querySelector('#overview-phase').onchange = event => { phase = event.target.value; renderDashboard(); document.querySelector('#overview-phase').focus(); };
    document.querySelector('#result').onchange = event => { questionId = event.target.value; renderDashboard(); document.querySelector('#result').focus(); };
  }
  if (tab === 'Comentários') {
    document.querySelector('#comments-phase').onchange = event => { phase = event.target.value; loadComments(); };
    loadComments();
  }
  if (tab === 'Coleta') wireForm('settings-form', async data => {
    await api('admin/settings', { phase: data.phase, baseline: Number(data.baseline), followup: Number(data.followup) });
    await loadDashboard();
    document.querySelector('#settings-ok').textContent = 'Configuração salva.';
  });
  if (tab === 'IA e exportação') {
    bindExport('download-json', async () => {
      const data = await api('admin/export');
      download('rajacoop-analise.json', JSON.stringify(data, null, 2), 'application/json');
      return 'Relatório JSON preparado.';
    });
    bindExport('download-csv', async () => {
      const { report } = await api('admin/export');
      download('rajacoop-consolidado.csv', csvReport(report), 'text/csv;charset=utf-8');
      return 'Relatório CSV preparado.';
    });
    bindExport('run-ai', async () => {
      const result = await api('admin/ai', {});
      const output = document.querySelector('#analysis');
      if (output) { output.hidden = false; output.textContent = result.analysis; }
      return result.incomplete ? 'A IA retornou uma análise parcial.' : 'Análise gerada.';
    });
  }
  if (tab === 'Plano de ação') {
    wireForm('action-form', async data => { await api('admin/action', { ...data, id: editAction }); editAction = undefined; await loadDashboard(); });
    document.querySelector('#action-status').onchange = event => {
      const wrap = document.querySelector('#completion');
      wrap.hidden = event.target.value !== 'Concluída';
      wrap.querySelector('input').required = !wrap.hidden;
    };
    document.querySelectorAll('[data-action]').forEach(button => { button.onclick = () => { editAction = dashboard.actions.find(row => String(row.id) === button.dataset.action).id; renderDashboard(); document.querySelector('#action-form input').focus(); }; });
    const cancel = document.querySelector('#cancel-action');
    if (cancel) cancel.onclick = () => { editAction = undefined; renderDashboard(); };
  }
  if (tab === 'Indicadores') {
    wireForm('record-form', async data => {
      await api('admin/record', { ...data, id: editRecord, numerator: Number(data.numerator), denominator: Number(data.denominator) });
      editRecord = undefined; await loadDashboard();
    });
    document.querySelector('#indicator-kind').onchange = event => {
      const indicator = indicators.find(x => x.id === event.target.value);
      document.querySelector('#n-label').textContent = indicator.numerator;
      document.querySelector('#d-label').textContent = indicator.denominator;
    };
    document.querySelectorAll('[data-record]').forEach(button => { button.onclick = () => { editRecord = dashboard.records.find(row => String(row.id) === button.dataset.record).id; renderDashboard(); document.querySelector('#record-form select').focus(); }; });
    const cancel = document.querySelector('#cancel-record');
    if (cancel) cancel.onclick = () => { editRecord = undefined; renderDashboard(); };
  }
}

try {
  config = await api('config');
  if (config.privacyContact) document.querySelector('#privacy-contact').textContent = `Contato para dúvidas sobre a pesquisa e os dados: ${config.privacyContact}.`;
  if (location.pathname === '/painel') { document.title = 'Painel da equipe · Escuta Rajacoop'; await loadDashboard(); }
  else survey();
} catch {
  app.innerHTML = '<section class="card success"><h1>Pesquisa indisponível</h1><p>Tente novamente em instantes.</p><a class="press" href="/">Recarregar</a></section>';
}
