import { createHash } from 'node:crypto';
import { createFirestoreStore } from './firestore.mjs';
import { readRoster } from './roster.mjs';

const [project, file] = process.argv.slice(2);
if (!project || !file) {
  console.error('Uso: node import-roster.mjs ID_DO_PROJETO caminho-do-cadastro.json');
  process.exitCode = 1;
} else {
  try {
    const roster = readRoster(file);
    const records = [...roster].sort(([a], [b]) => a.localeCompare(b));
    const revision = createHash('sha256').update(JSON.stringify(records)).digest('hex');
    const store = createFirestoreStore(project, process.env.FIRESTORE_DATABASE_ID);
    await store.saveRoster(revision, records);
    console.log(`Cadastro ativo no Firestore: ${roster.size} cooperados.`);
  } catch (error) {
    console.error(error.code ? `Falha na importação. Código Firestore: ${error.code}.` :
      error instanceof SyntaxError ? 'O arquivo do cadastro não é um JSON válido.' : error.message);
    process.exitCode = 1;
  }
}
