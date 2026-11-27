import { readFileSync } from 'node:fs';
import { normalizeCrm } from './public/survey.js';

export function readRoster(file) {
  const rows = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (!Array.isArray(rows) || !rows.length) throw Error('O cadastro de cooperados deve conter pelo menos um registro.');
  const roster = new Map();
  for (const [index, row] of rows.entries()) {
    const rawCrm = typeof row?.crm === 'string' ? row.crm.trim().replace(/\s*\/\s*MG$/i, '') : '';
    const crm = normalizeCrm(rawCrm);
    const name = typeof row?.name === 'string' ? row.name.trim().replace(/\s+/g, ' ') : '';
    const specialty = typeof row?.specialty === 'string' ? row.specialty.trim().replace(/\s+/g, ' ') : '';
    if (!crm || !name || name.length > 250 || !specialty || specialty.length > 250) {
      throw Error(`Dados inválidos no registro ${index + 1} do cadastro.`);
    }
    if (roster.has(crm)) throw Error(`CRM repetido no registro ${index + 1} do cadastro.`);
    roster.set(crm, { name, specialty });
  }
  return roster;
}
