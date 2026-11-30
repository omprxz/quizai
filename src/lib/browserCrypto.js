'use client';

const STORAGE_KEY = 'quizai_user_api_keys_v1';
const DB_NAME = 'quizai_keystore';
const STORE_NAME = 'keys';
const CRYPTO_KEY_ID = 'byok_aes_gcm_key';

function openKeyDb() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getOrCreateAesKey() {
  const db = await openKeyDb();
  const existing = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const getReq = tx.objectStore(STORE_NAME).get(CRYPTO_KEY_ID);
    getReq.onsuccess = () => resolve(getReq.result || null);
    getReq.onerror = () => reject(getReq.error);
  });

  if (existing) {
    db.close();
    return existing;
  }

  // Non-extractable AES-GCM 256-bit key stored in IndexedDB
  const key = await window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const putReq = tx.objectStore(STORE_NAME).put(key, CRYPTO_KEY_ID);
    putReq.onsuccess = () => resolve();
    putReq.onerror = () => reject(putReq.error);
  });
  db.close();
  return key;
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encrypt and store user API keys in the browser using Web Crypto AES-GCM.
 */
export async function saveUserApiKeys({ openrouter = '', gemini = '' }) {
  if (typeof window === 'undefined') return;

  const cleanOr = String(openrouter || '').trim();
  const cleanGem = String(gemini || '').trim();

  if (!cleanOr && !cleanGem) {
    clearUserApiKeys();
    return;
  }

  const payload = JSON.stringify({ openrouter: cleanOr, gemini: cleanGem });

  if (window.crypto?.subtle && window.indexedDB) {
    const aesKey = await getOrCreateAesKey();
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(payload);
    const cipherBuf = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      encoded
    );
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        v: 1,
        iv: bytesToBase64(iv),
        ct: bytesToBase64(new Uint8Array(cipherBuf)),
      })
    );
    return;
  }

  throw new Error('Web Crypto AES-GCM storage is unavailable in this browser context.');
}

export async function loadUserApiKeys() {
  if (typeof window === 'undefined') {
    return { openrouter: '', gemini: '' };
  }

  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return { openrouter: '', gemini: '' };

  try {
    const parsed = JSON.parse(raw);
    if (!parsed?.iv || !parsed?.ct || !window.crypto?.subtle || !window.indexedDB) {
      return { openrouter: '', gemini: '' };
    }

    const aesKey = await getOrCreateAesKey();
    const plainBuf = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(parsed.iv) },
      aesKey,
      base64ToBytes(parsed.ct)
    );
    const data = JSON.parse(new TextDecoder().decode(plainBuf));
    return {
      openrouter: String(data?.openrouter || ''),
      gemini: String(data?.gemini || ''),
    };
  } catch {
    return { openrouter: '', gemini: '' };
  }
}

export function clearUserApiKeys() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(STORAGE_KEY);
}

export async function getUserAiRequestHeaders() {
  const { openrouter, gemini } = await loadUserApiKeys();
  const headers = {};
  if (openrouter) headers['x-openrouter-api-key'] = openrouter;
  if (gemini) headers['x-gemini-api-key'] = gemini;
  return headers;
}
