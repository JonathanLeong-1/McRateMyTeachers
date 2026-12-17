import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, query, where } from 'firebase/firestore/lite';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';

export async function connectPilot(mode) {
  const emulated = mode === 'emulator';
  const config = emulated
    ? { projectId: 'demo-mcratemyteachers', apiKey: 'local-emulator-key', authDomain: 'demo-mcratemyteachers.firebaseapp.com' }
    : await fetch('/__/firebase/init.json').then(response => {
      if (!response.ok) throw new Error('Firebase configuration is unavailable.');
      return response.json();
    });
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const functions = getFunctions(app, 'us-central1');
  if (emulated) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  }
  const signIn = () => signInWithPopup(auth, new GoogleAuthProvider());
  const write = httpsCallable(functions, 'pilotWrite');

  async function list(reference) {
    const snapshot = await getDocs(reference);
    return snapshot.docs.map(record => ({ ...record.data(), id: record.id }));
  }
  async function load(user) {
    const { data: { role, account, firstLogin } } = await write({ action: 'access' });
    const [teachers, courses, assignments, reviews, ownReviews] = await Promise.all([
      ...['teachers', 'courses', 'assignments', 'publishedReviews'].map(name => list(collection(db, name))),
      list(collection(db, 'privateReviews', user.uid, 'entries')),
    ]);
    let [reports, requests] = [[], []];
    if (role === 'moderator') {
      [reports, requests] = await Promise.all([
        list(query(collection(db, 'reports'), where('status', '==', 'open'))),
        list(query(collection(db, 'catalogueRequests'), where('status', '==', 'open'))),
      ]);
    }
    const authorIds = [...new Set(reviews.map(review => review.authorId).filter(Boolean))];
    const authors = new Map(await Promise.all(authorIds.map(async id => {
      const author = await getDoc(doc(db, 'reviewAuthors', id));
      return [id, author.data()];
    })));
    return { role, account, firstLogin, authors, teachers, courses, assignments, reviews, ownReviews, reports, requests };
  }
  return { signIn, signOut: () => signOut(auth), write, load, subscribe: callback => onAuthStateChanged(auth, callback) };
}
