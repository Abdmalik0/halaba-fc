export type FirebaseAppModule = typeof import('../firebase');
export type FirestoreSdkModule = typeof import('firebase/firestore');
export type FirebaseAuthSdkModule = typeof import('firebase/auth');

let firebaseModulePromise: Promise<FirebaseAppModule> | null = null;
let firestoreModulePromise: Promise<FirestoreSdkModule> | null = null;
let authModulePromise: Promise<FirebaseAuthSdkModule> | null = null;

function isTransientImportError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : String(error || '');
  return (
    message.includes('Failed to fetch dynamically imported module') ||
    message.includes('Importing a module script failed') ||
    message.includes('error loading dynamically imported module') ||
    message.includes('Loading chunk') ||
    message.includes('NetworkError')
  );
}

async function retryDynamicImport<T>(
  loader: () => Promise<T>,
  attempts = 3
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await loader();
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1 && isTransientImportError(error)) {
        await new Promise((resolve) =>
          setTimeout(resolve, 150 * Math.pow(2, attempt))
        );
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

export function loadFirebaseModule(): Promise<FirebaseAppModule> {
  if (!firebaseModulePromise) {
    firebaseModulePromise = retryDynamicImport(() => import('../firebase')).catch(
      (error) => {
        firebaseModulePromise = null;
        throw error;
      }
    );
  }
  return firebaseModulePromise;
}

export function loadFirestoreModule(): Promise<FirestoreSdkModule> {
  if (!firestoreModulePromise) {
    firestoreModulePromise = retryDynamicImport(
      () => import('firebase/firestore')
    ).catch((error) => {
      firestoreModulePromise = null;
      throw error;
    });
  }
  return firestoreModulePromise;
}

export function loadAuthModule(): Promise<FirebaseAuthSdkModule> {
  if (!authModulePromise) {
    authModulePromise = retryDynamicImport(() => import('firebase/auth')).catch(
      (error) => {
        authModulePromise = null;
        throw error;
      }
    );
  }
  return authModulePromise;
}

export async function safeHandleFirestoreError(
  error: unknown,
  operationType: 'create' | 'update' | 'delete' | 'list' | 'get' | 'write',
  path: string | null
): Promise<void> {
  try {
    const { handleFirestoreError, OperationType } = await loadFirebaseModule();
    const opMap = {
      create: OperationType.CREATE,
      update: OperationType.UPDATE,
      delete: OperationType.DELETE,
      list: OperationType.LIST,
      get: OperationType.GET,
      write: OperationType.WRITE,
    } as const;
    handleFirestoreError(error, opMap[operationType], path);
  } catch (loaderErr) {
    const reason =
      error instanceof Error ? error.message : String(error || 'Unknown error');
    const loaderReason =
      loaderErr instanceof Error ? loaderErr.message : String(loaderErr || '');
    console.warn(
      `Firestore fallback (${operationType} ${path || ''}): ${reason}${
        loaderReason ? ` [loader: ${loaderReason}]` : ''
      }`
    );
  }
}
