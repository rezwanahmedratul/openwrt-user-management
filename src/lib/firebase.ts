const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

let firebaseInitialized = false;

async function loadFirebaseAuth() {
  firebaseInitialized = true;
  const [{ getApp, getApps, initializeApp }, authMod] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
  ]);
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  const auth = authMod.getAuth(app);
  return { auth, authMod };
}

export async function signInWithGoogle(): Promise<{
  idToken: string;
  email: string | null;
  displayName: string | null;
}> {
  const { auth, authMod } = await loadFirebaseAuth();
  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const credential = await authMod.signInWithPopup(auth, provider);
  const idToken = await credential.user.getIdToken(true);
  return {
    idToken,
    email: credential.user.email,
    displayName: credential.user.displayName,
  };
}

export async function signInWithGoogleRedirect(): Promise<void> {
  const { auth, authMod } = await loadFirebaseAuth();
  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await authMod.signInWithRedirect(auth, provider);
}

export async function consumeGoogleRedirectResult(): Promise<{
  idToken: string;
  email: string | null;
  displayName: string | null;
} | null> {
  const { auth, authMod } = await loadFirebaseAuth();
  const credential = await authMod.getRedirectResult(auth);
  if (!credential?.user) return null;
  const idToken = await credential.user.getIdToken(true);
  return {
    idToken,
    email: credential.user.email,
    displayName: credential.user.displayName,
  };
}

export async function signOutFirebase(): Promise<void> {
  if (!firebaseInitialized) return;
  try {
    const { auth, authMod } = await loadFirebaseAuth();
    await authMod.signOut(auth);
  } catch {
    // Ignore if already signed out
  }
}
