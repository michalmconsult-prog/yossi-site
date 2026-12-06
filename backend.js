// חיבור ל-Firebase: התחברות עם גוגל ושמירת התמונות והאלבומים ב-Firestore.
const firebaseConfig = {
  apiKey: "AIzaSyDfBmrrwc3MpgtOVgV7A5vP8QKbPrlYepo",
  authDomain: "yossi-hanagar.firebaseapp.com",
  projectId: "yossi-hanagar",
  storageBucket: "yossi-hanagar.firebasestorage.app",
  messagingSenderId: "581203547696",
  appId: "1:581203547696:web:176e5058bf0773afbfbff5"
};

const V = '10.12.2';
const ready = (b) => { window.__backend = b; if (window.startApp) window.startApp(b); };

try {
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
  const A = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`);
  const F = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`);

  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  const provider = new A.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  A.getRedirectResult(auth).catch((e) => { if (window.reportAuthError) window.reportAuthError(e); });

  const listen = (col, cb, onErr) =>
    F.onSnapshot(F.collection(db, col), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr);

  ready({
    onPhotos(cb, onErr) { return listen('photos', cb, onErr); },
    onAlbums(cb, onErr) { return listen('albums', cb, onErr); },
    async getThumb(id) { const s = await F.getDoc(F.doc(db, 'thumbs', id)); return s.exists() ? s.data().data : null; },
    async getFull(id) { const s = await F.getDoc(F.doc(db, 'full', id)); return s.exists() ? s.data().data : null; },
    onAuth(cb) { A.onAuthStateChanged(auth, cb); },
    async signIn() {
      try { return await A.signInWithPopup(auth, provider); }
      catch (e) { if (e && e.code === 'auth/popup-blocked') return A.signInWithRedirect(auth, provider); throw e; }
    },
    signInWithIdToken(token) { return A.signInWithCredential(auth, A.GoogleAuthProvider.credential(token)); },
    signOut() { return A.signOut(auth); },
    newId(col) { return F.doc(F.collection(db, col)).id; },
    // ops: [{op:'set'|'update'|'delete', col, id, data}]
    async commit(ops) {
      for (let i = 0; i < ops.length; i += 400) {
        const b = F.writeBatch(db);
        ops.slice(i, i + 400).forEach((o) => {
          const ref = F.doc(db, o.col, o.id);
          if (o.op === 'set') b.set(ref, o.data);
          else if (o.op === 'update') b.update(ref, o.data);
          else if (o.op === 'delete') b.delete(ref);
        });
        await b.commit();
      }
    }
  });
} catch (e) {
  console.error(e);
  ready(null);
}
