/// <reference types="vite/client" />
import { initializeApp } from 'firebase/app';
import { getFirestore, doc, getDocFromServer, Firestore } from 'firebase/firestore';
import { getAuth, GoogleAuthProvider, Auth } from 'firebase/auth';

interface FirebaseAppletConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
}

// Use import.meta.glob so builds on GitHub/Vercel succeed even when
// firebase-applet-config.json is excluded by .gitignore.
const appletConfigModules = import.meta.glob<FirebaseAppletConfig>(
  '../../firebase-applet-config.json',
  { eager: true, import: 'default' }
);
const firebaseAppletConfig = Object.values(appletConfigModules)[0];

const cleanEnv = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const envApiKey = cleanEnv(import.meta.env.VITE_FIREBASE_API_KEY);
const envProjectId = cleanEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID);
const envAppId = cleanEnv(import.meta.env.VITE_FIREBASE_APP_ID);
const envAuthDomain = cleanEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN)
  ?.replace(/^https?:\/\//, '')
  .replace(/\/+$/, '');

const hasCustomEnvConfig = Boolean(envApiKey && envProjectId && envAppId);

const firebaseConfig: FirebaseAppletConfig | null = hasCustomEnvConfig
  ? {
      apiKey: envApiKey,
      authDomain: envAuthDomain,
      projectId: envProjectId,
      storageBucket: cleanEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
      messagingSenderId: cleanEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
      appId: envAppId,
      firestoreDatabaseId: cleanEnv(import.meta.env.VITE_FIREBASE_DATABASE_ID),
    }
  : firebaseAppletConfig?.apiKey
    ? firebaseAppletConfig
    : null;

const app = firebaseConfig ? initializeApp(firebaseConfig) : null;

export const db: Firestore | null = app
  ? firebaseConfig?.firestoreDatabaseId
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app)
  : null;

export const auth: Auth | null = app ? getAuth(app) : null;
export const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();
