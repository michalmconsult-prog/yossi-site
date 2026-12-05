// חיבור ל-Firebase: התחברות עם גוגל ושמירת התמונות ב-Firestore.
// את הפרטים כאן מעתיקים מ-Firebase (Project settings → Your apps → Config).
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

if (!firebaseConfig.apiKey || firebaseConfig.apiKey === 'PASTE_HERE') {
  ready(null);
} else {
  try {
    const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
    const A = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`);
    const F = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`);

    const app = initializeApp(firebaseConfig);
    const auth = A.getAuth(app);
    const db = F.getFirestore(app);
    const provider = new A.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    A.getRedirectResult(auth).catch((e) => { window.__authError = e; if (window.reportAuthError) window.reportAuthError(e); });
    ready({
      onPhotos(cb, onErr) {
        const q = F.query(F.collection(db, 'photos'), F.orderBy('order', 'desc'));
        return F.onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr);
      },
      async getThumb(id) { const s = await F.getDoc(F.doc(db, 'thumbs', id)); return s.exists() ? s.data().data : null; },
      async getFull(id) { const s = await F.getDoc(F.doc(db, 'full', id)); return s.exists() ? s.data().data : null; },
      onAuth(cb) { A.onAuthStateChanged(auth, cb); },
      async signIn() {
        try { return await A.signInWithPopup(auth, provider); }
        catch (e) {
          if (e && e.code === 'auth/popup-blocked') return A.signInWithRedirect(auth, provider);
          throw e;
        }
      },
      signInWithIdToken(token) { return A.signInWithCredential(auth, A.GoogleAuthProvider.credential(token)); },
      signOut() { return A.signOut(auth); },
      async addPhoto(p) {
        const ref = F.doc(F.collection(db, 'photos'));
        const b = F.writeBatch(db);
        b.set(F.doc(db, 'full', ref.id), { data: p.full });
        b.set(F.doc(db, 'thumbs', ref.id), { data: p.thumb });
        b.set(ref, { caption: p.caption || '', cats: p.cats, w: p.w, h: p.h, tw: p.tw, th: p.th, order: p.order, created: F.serverTimestamp() });
        await b.commit();
        return ref.id;
      },
      updatePhoto(id, patch) { return F.updateDoc(F.doc(db, 'photos', id), patch); },
      async deletePhoto(id) {
        const b = F.writeBatch(db);
        b.delete(F.doc(db, 'photos', id));
        b.delete(F.doc(db, 'thumbs', id));
        b.delete(F.doc(db, 'full', id));
        await b.commit();
      }
    });
  } catch (e) {
    console.error(e);
    ready(null);
  }
}
