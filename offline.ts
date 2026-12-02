const DB_NAME = 'naks-sales-offline';
const DB_VERSION = 3;
const CACHE_STORE = 'cache';
const QUEUE_STORE = 'pending_ops';

function createOperationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40; bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
  }
  throw new Error('A secure random generator is required to create offline transaction IDs. Open NAKS over HTTPS or localhost.');
}

export type PendingOperation = {
  id: string;
  actorId: string;
  type: 'receive_device' | 'allocate_device' | 'finalize_sale' | 'request_transfer' | 'respond_transfer' | 'return_device' | 'set_device_condition';
  createdAt: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'blocked';
  attempts: number;
  lastError?: string;
};

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('Offline storage is not available in this browser.'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CACHE_STORE)) db.createObjectStore(CACHE_STORE);
      if (!db.objectStoreNames.contains(QUEUE_STORE)) db.createObjectStore(QUEUE_STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open offline storage.'));
  });
}

export async function cacheSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CACHE_STORE, 'readwrite');
    tx.objectStore(CACHE_STORE).put(value, key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { const error = tx.error; db.close(); reject(error); };
    tx.onabort = () => { const error = tx.error; db.close(); reject(error); };
  });
}

export async function cacheGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CACHE_STORE, 'readonly');
    const req = tx.objectStore(CACHE_STORE).get(key);
    req.onsuccess = () => { const value = req.result as T | undefined; db.close(); resolve(value); };
    req.onerror = () => { const error = req.error; db.close(); reject(error); };
  });
}

export async function cacheDelete(key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CACHE_STORE, 'readwrite');
    tx.objectStore(CACHE_STORE).delete(key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { const error = tx.error; db.close(); reject(error); };
  });
}

export async function queueOperation(
  actorId: string,
  type: PendingOperation['type'],
  payload: Record<string, unknown>,
): Promise<PendingOperation> {
  const operation: PendingOperation = {
    id: createOperationId(), actorId, type, createdAt: new Date().toISOString(),
    payload, status: 'pending', attempts: 0,
  };
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    tx.objectStore(QUEUE_STORE).add(operation);
    tx.oncomplete = () => { db.close(); resolve(operation); };
    tx.onerror = () => { const error = tx.error; db.close(); reject(error); };
    tx.onabort = () => { const error = tx.error; db.close(); reject(error ?? new Error('Offline queue transaction was aborted.')); };
  });
}

export async function getPendingOperations(): Promise<PendingOperation[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readonly');
    const req = tx.objectStore(QUEUE_STORE).getAll();
    req.onsuccess = () => {
      const operations = (req.result as PendingOperation[]).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      db.close(); resolve(operations);
    };
    req.onerror = () => { const error = req.error; db.close(); reject(error); };
  });
}

export async function markOperationBlocked(id: string, message: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const store = tx.objectStore(QUEUE_STORE);
    const req = store.get(id);
    req.onsuccess = () => {
      if (req.result) store.put({ ...req.result, status: 'blocked', lastError: message });
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { const error = tx.error; db.close(); reject(error); };
  });
}

export async function markOperationAttempt(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const store = tx.objectStore(QUEUE_STORE);
    const req = store.get(id);
    req.onsuccess = () => {
      if (req.result) store.put({ ...req.result, attempts: (req.result.attempts ?? 0) + 1, status: 'pending' });
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { const error = tx.error; db.close(); reject(error); };
  });
}

export async function removePendingOperation(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    tx.objectStore(QUEUE_STORE).delete(id);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { const error = tx.error; db.close(); reject(error); };
  });
}


// Encrypted per-device offline workspace. No raw password or plaintext workspace is stored.
const OFFLINE_VAULT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const OFFLINE_KDF_ITERATIONS = 310_000;
type OfflineVaultIndex = { profileId: string; salt: string; savedAt: number };
type OfflineVaultRecord = { iv: string; ciphertext: string; savedAt: number };
export type OfflineVaultPayload = { profile: { id: string; contact_email: string; account_status: string }; workspace: unknown; savedAt: number };

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}
async function deriveOfflineKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle || !globalThis.crypto?.getRandomValues) throw new Error('Secure offline unlock requires HTTPS or the installed app secure context.');
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: OFFLINE_KDF_ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function saveOfflineVault(
  email: string,
  password: string,
  profile: OfflineVaultPayload['profile'],
  workspace: unknown,
): Promise<void> {
  if (!email.trim() || !password || profile.account_status !== 'active') throw new Error('An active profile and valid login are required to prepare offline access.');
  if (!globalThis.crypto?.subtle || !globalThis.crypto?.getRandomValues) throw new Error('Secure offline unlock requires HTTPS or the installed app secure context.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveOfflineKey(password, salt);
  const savedAt = Date.now();
  const payload: OfflineVaultPayload = { profile, workspace, savedAt };
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  const normalizedEmail = email.trim().toLowerCase();
  await cacheSet<OfflineVaultRecord>(`offline_vault:${profile.id}`, { iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)), savedAt });
  await cacheSet<OfflineVaultIndex>(`offline_vault_index:${normalizedEmail}`, { profileId: profile.id, salt: toBase64(salt), savedAt });
}

export async function unlockOfflineVault(email: string, password: string): Promise<OfflineVaultPayload> {
  const normalizedEmail = email.trim().toLowerCase();
  const index = await cacheGet<OfflineVaultIndex>(`offline_vault_index:${normalizedEmail}`);
  if (!index) throw new Error('No offline workspace is registered for this email on this device. Sign in while connected first.');
  if (Date.now() - index.savedAt > OFFLINE_VAULT_MAX_AGE_MS) throw new Error('Offline access has expired after 7 days. Connect to the internet and sign in again to refresh it.');
  const record = await cacheGet<OfflineVaultRecord>(`offline_vault:${index.profileId}`);
  if (!record || record.savedAt !== index.savedAt) throw new Error('The encrypted offline workspace is incomplete. Reconnect and sign in to refresh it.');
  try {
    const key = await deriveOfflineKey(password, fromBase64(index.salt));
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(record.iv) }, key, fromBase64(record.ciphertext));
    const payload = JSON.parse(new TextDecoder().decode(plaintext)) as OfflineVaultPayload;
    if (payload.profile.contact_email.trim().toLowerCase() !== normalizedEmail || payload.profile.id !== index.profileId || payload.profile.account_status !== 'active') {
      throw new Error('Offline account details do not match this device.');
    }
    return payload;
  } catch {
    throw new Error('Offline unlock failed. Check your email and password.');
  }
}
