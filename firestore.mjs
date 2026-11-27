import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { randomUUID } from 'node:crypto';

const defaults = { phase: 'closed', baseline: 0, followup: 0 };

export function createFirestoreStore(projectId, databaseId) {
  const app = initializeApp({ projectId, credential: applicationDefault() });
  const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  const namespace = db.collection('escuta_rajacoop').doc('v1');
  const settings = namespace.collection('configuration').doc('survey');
  const roster = namespace.collection('configuration').doc('roster');
  const memberRef = (revision, crm) => namespace.collection('rosters').doc(revision).collection('members').doc(crm);
  const responses = namespace.collection('responses');

  return {
    async settings() {
      return (await settings.get()).data() || defaults;
    },
    async saveSettings(payload) {
      await settings.set(payload);
    },
    async participant(crm) {
      const revision = (await roster.get()).data()?.revision;
      if (!revision) return { required: false, profile: null };
      const data = (await memberRef(revision, crm).get()).data();
      return { required: true, profile: data ? { name: data.name, specialty: data.specialty } : null };
    },
    async saveRoster(revision, records) {
      if ((await roster.get()).data()?.revision === revision) return;
      for (let start = 0; start < records.length; start += 400) {
        const batch = db.batch();
        for (const [crm, profile] of records.slice(start, start + 400)) batch.set(memberRef(revision, crm), profile);
        await batch.commit();
      }
      await roster.set({ revision, count: records.length });
    },
    async hasResponse(fingerprint) {
      return (await responses.doc(fingerprint).get()).exists;
    },
    async submit(phase, fingerprint, version, answers, crm) {
      const ref = responses.doc(fingerprint);
      return db.runTransaction(async transaction => {
        const [config, existing, activeRoster] = await transaction.getAll(settings, ref, roster);
        if (config.data()?.phase !== phase) return 'phase_changed';
        const revision = activeRoster.data()?.revision;
        if (revision && !(await transaction.get(memberRef(revision, crm))).exists) return 'not_eligible';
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
