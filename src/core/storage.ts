// 直近の1セッションを IndexedDB に保存する（SPEC.md「3.4 中断からの復帰」）。
// 写真は Blob のままではなく ArrayBuffer にして入れる（WebKit で Blob が読めなくなる事例を避ける）。
import type { Photo, Session, SessionRepository } from '../types/app';

const DB_NAME = 'mitehikaku-camera';
const STORE_NAME = 'session';
const KEY = 'current';

type StoredPhoto = Omit<Photo, 'blob'> & { bytes: ArrayBuffer; mime: string };

interface StoredSession {
  screen: Exclude<Session['screen'], 'before-capture'>;
  before: StoredPhoto;
  after?: StoredPhoto;
}

async function pack({ blob, ...rest }: Photo): Promise<StoredPhoto> {
  return { ...rest, bytes: await blob.arrayBuffer(), mime: blob.type };
}

function unpack({ bytes, mime, ...rest }: StoredPhoto): Photo {
  return { ...rest, blob: new Blob([bytes], { type: mime }) };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** 1回の操作ごとに接続を開いて閉じる。書き込みは完了（commit）まで待つ */
async function transact<T>(
  mode: IDBTransactionMode,
  operate: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      const request = operate(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
    });
  } finally {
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
    return enqueue(async (): Promise<Session | null> => {
      const stored = (await transact('readonly', (store) => store.get(KEY))) as
        | StoredSession
        | undefined;
      if (!stored?.before) return null;
      const before = unpack(stored.before);
      if (stored.screen !== 'compare') return { screen: stored.screen, before };
      return stored.after ? { screen: 'compare', before, after: unpack(stored.after) } : null;
    });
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
