// SECTION: IndexedDB configuration
// A single object store holds named slices of app state for the local browser origin.
const databaseName = "studyvault-local-database";
const databaseVersion = 1;
const storeName = "app-state";

type StoredValueMap = Record<string, unknown>;

// SECTION: Public persistence API
// App code uses these functions without caring whether IndexedDB or localStorage is active.
export async function loadStoredValues(keys: Record<string, string>) {
  const values: StoredValueMap = {};
  const database = await openDatabase().catch(() => undefined);

  if (!database) {
    Object.entries(keys).forEach(([name, key]) => {
      const value = readLegacyLocalStorageValue(key);
      if (value !== undefined) values[name] = value;
    });
    return values;
  }

  await Promise.all(
    Object.entries(keys).map(async ([name, key]) => {
      const databaseValue = await getValue(database, key);
      if (databaseValue !== undefined) {
        values[name] = databaseValue;
        return;
      }

      const migratedValue = readLegacyLocalStorageValue(key);
      if (migratedValue !== undefined) {
        values[name] = migratedValue;
        await setValue(database, key, migratedValue);
      }
    }),
  );

  database.close();
  return values;
}

export async function saveStoredValue<T>(key: string, value: T) {
  const database = await openDatabase().catch(() => undefined);
  if (!database) {
    writeLegacyLocalStorageValue(key, value);
    return;
  }

  await setValue(database, key, value);
  database.close();
}

// SECTION: IndexedDB helpers
// These small wrappers open the database and read/write individual persisted values.
function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this browser."));
      return;
    }

    const request = indexedDB.open(databaseName, databaseVersion);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(storeName)) {
        database.createObjectStore(storeName);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function getValue(database: IDBDatabase, key: string) {
  return new Promise<unknown>((resolve, reject) => {
    const transaction = database.transaction(storeName, "readonly");
    const store = transaction.objectStore(storeName);
    const request = store.get(key);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function setValue<T>(database: IDBDatabase, key: string, value: T) {
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    const request = store.put(value, key);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// SECTION: localStorage fallback
// Keeps the app usable in browsers where IndexedDB is unavailable or blocked.
function readLegacyLocalStorageValue(key: string) {
  if (typeof window === "undefined") return undefined;

  try {
    const stored = window.localStorage.getItem(key);
    return stored ? JSON.parse(stored) : undefined;
  } catch {
    return undefined;
  }
}

function writeLegacyLocalStorageValue<T>(key: string, value: T) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Persistence is best-effort; UI state still works for the current session.
  }
}
