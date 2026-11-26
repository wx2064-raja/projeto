import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { randomUUID } from 'node:crypto';

const defaults = { phase: 'closed', baseline: 0, followup: 0 };

export function createFirestoreStore(projectId, databaseId) {
  const app = initializeApp({ projectId, credential: applicationDefault() });
  const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  const namespace = db.collection('escuta_rajacoop').doc('v1');
  const settings = namespace.collection('configuration').doc('survey');
  const responses = namespace.collection('responses');

  return {
    async settings() {
      return (await settings.get()).data() || defaults;
    },
    async saveSettings(payload) {
      await settings.set(payload);
    },
    async submit(phase, fingerprint, version, answers) {
      const ref = responses.doc(fingerprint);
      return db.runTransaction(async transaction => {
        const [config, existing] = await transaction.getAll(settings, ref);
        if (config.data()?.phase !== phase) return 'phase_changed';
        if (existing.exists) return 'duplicate';
        transaction.create(ref, {
          phase, version, answers, id: randomUUID(), tags: [], receivedAt: new Date().toISOString()
        });
        return 'saved';
      });
    },
    async responses(phase) {
      const snapshot = await responses.where('phase', '==', phase).get();
      return snapshot.docs.map(doc => doc.data())
        .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
    },
    async tags(id, tags) {
      const snapshot = await responses.where('id', '==', id).limit(1).get();
      if (snapshot.empty) return false;
      await snapshot.docs[0].ref.update({ tags });
      return true;
    },
    async list(table) {
      const snapshot = await namespace.collection(table).orderBy('createdAt', 'desc').get();
      return snapshot.docs.map(doc => {
        const { createdAt, ...payload } = doc.data();
        return { ...payload, id: doc.id };
      });
    },
    async saveItem(table, id, payload) {
      const ref = namespace.collection(table);
      if (id == null) return (await ref.add({ ...payload, createdAt: new Date().toISOString() })).id;
      try {
        await ref.doc(id).update(payload);
        return id;
      } catch (error) {
        if (error.code === 5) return null;
        throw error;
      }
    }
  };
}
