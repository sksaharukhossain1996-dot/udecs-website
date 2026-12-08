import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { initializeFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getAnalytics } from 'firebase/analytics';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

/* CRITICAL: The app will break without this line */
// Auto-detect long polling: some networks, WebViews and proxies block Firestore's streaming channel,
// which made lists stay on "Loading..." or fail with "unavailable". Long polling is the fallback.
export const db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true }, (firebaseConfig as any).firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Google Analytics (GA4): activates only when measurementId is set in the config.
// Wrapped so an ad-blocker or unsupported browser can never break the store.
export let analytics: ReturnType<typeof getAnalytics> | null = null;
try {
  if (typeof window !== 'undefined' && (firebaseConfig as any).measurementId) {
    analytics = getAnalytics(app);
  }
} catch (e) {
  console.warn('Analytics not initialised:', e);
}

export const GMAIL_SCOPES = [
  // Modify supports the existing inbox, compose, send and trash functions.
  'https://www.googleapis.com/auth/gmail.modify',
];

// Staff/admin identity never requests mailbox access.
// Mailbox tools request their separate provider only when explicitly connected.
export const gmailProvider = new GoogleAuthProvider();
GMAIL_SCOPES.forEach((scope) => {
  gmailProvider.addScope(scope);
});

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    console.log('Firebase Firestore connection established successfully.');
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    } else {
      console.log('Firebase test connection response received:', error);
    }
    return false;
  }
}

// Initial boot check
testConnection();
