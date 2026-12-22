// 直近の1セッションを IndexedDB に保存する（SPEC.md「3.4 中断からの復帰」）。
// 写真は Blob のままではなく ArrayBuffer にして入れる（WebKit で Blob が読めなくなる事例を避ける）。
import type { Photo, Session, SessionRepository } from '../types/app';

const DB_NAME = 'mitehikaku-camera';
const STORE_NAME = 'session';
const KEY = 'current';
/** iOS の IndexedDB は応答が返らないことがあるので、1操作の上限を決める */
const DB_TIMEOUT_MS = 5000;

type StoredPhoto = Omit<Photo, 'blob'> & { bytes: ArrayBuffer; mime: string };

interface StoredSession {
  screen: Exclude<Session['screen'], 'before-capture'>;
  before: StoredPhoto;
  after?: StoredPhoto;
}

async function pack({ blob, ...rest }: Photo): Promise<StoredPhoto> {
  return { ...rest, bytes: await blob.arrayBuffer(), mime: blob.type };
}

const isPositiveInteger = (value: unknown) => Number.isInteger(value) && (value as number) > 0;

function isStoredPhoto(value: unknown): value is StoredPhoto {
  if (typeof value !== 'object' || value === null) return false;
  const { id, bytes, mime, width, height, origin, facing, takenOn, framing } =
    value as Partial<StoredPhoto>;
  return (
    typeof id === 'string' &&
    bytes instanceof ArrayBuffer &&
    bytes.byteLength > 0 &&
    typeof mime === 'string' &&
    isPositiveInteger(width) &&
    isPositiveInteger(height) &&
    (origin === 'camera' || origin === 'library' || origin === 'sample') &&
    (facing === null || facing === 'user' || facing === 'environment') &&
    (takenOn === null || (typeof takenOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(takenOn))) &&
    typeof framing === 'object' &&
    framing !== null &&
    Number.isFinite(framing.scale) &&
    Number.isFinite(framing.offsetX) &&
    Number.isFinite(framing.offsetY) &&
    typeof framing.flipX === 'boolean'
  );
}

function unpack({ bytes, mime, ...rest }: StoredPhoto): Photo {
  return { ...rest, blob: new Blob([bytes], { type: mime }) };
}

/** 壊れた内容や古い形式は復元しない（null） */
function restore(stored: unknown): Session | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { screen, before, after } = stored as Partial<StoredSession>;
  if (!isStoredPhoto(before)) return null;
  if (screen === 'before-review' || screen === 'after-capture') {
    return { screen, before: unpack(before) };
  }
  if (screen !== 'compare' || !isStoredPhoto(after)) return null;
  return { screen, before: unpack(before), after: unpack(after) };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(new Error('端末内の保存領域が応答しません'));
    }, DB_TIMEOUT_MS);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      // 打ち切ったあとで開いた接続は、すぐに閉じる
      if (expired) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error);
    };
  });
}

/** 1回の操作ごとに接続を開いて閉じる。書き込みは完了（commit）まで待つ */
async function transact<T>(
  mode: IDBTransactionMode,
  operate: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      const request = operate(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
      timer = setTimeout(() => {
        reject(new Error('端末内の保存が終わりません'));
        // 後から古い内容が書き込まれないように中断する
        try {
          transaction.abort();
        } catch {
          // すでに終了していれば何もしない
        }
      }, DB_TIMEOUT_MS);
    });
  } finally {
    clearTimeout(timer);
    database.close();
  }
}

// 呼んだ順に実行する。写真の変換中に clear が先に終わって、古い内容が復活するのを防ぐ
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => undefined);
  return result;
}

const remove = async (): Promise<void> => {
  await transact('readwrite', (store) => store.delete(KEY));
};

export const sessionRepository: SessionRepository = {
  load() {
    return enqueue(async () =>
      restore(await transact('readonly', (store) => store.get(KEY))),
    );
  },

  save(session) {
    return enqueue(async () => {
      // 復元するものがないので削除する
      if (session.screen === 'before-capture') return remove();
      const stored: StoredSession = {
        screen: session.screen,
        before: await pack(session.before),
      };
      if (session.screen === 'compare') stored.after = await pack(session.after);
      await transact('readwrite', (store) => store.put(stored, KEY));
    });
  },

  clear() {
    return enqueue(remove);
  },
};
