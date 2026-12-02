type ListenerSubscriber<T> = {
  onUpdate: (value: T) => void;
  onError?: (error: Error) => void;
};

type SharedListener<T> = {
  subscribers: Set<ListenerSubscriber<T>>;
  unsubscribe?: () => void;
  hasValue: boolean;
  value?: T;
};

const activeListeners = new Map<string, SharedListener<unknown>>();

/**
 * Shares one Firestore listener among every mounted screen requesting the same
 * data. Without this, tab screens that remain mounted each open their own
 * billed listener for an identical query.
 */
export const subscribeToSharedFirestoreListener = <T>(
  key: string,
  start: (
    publish: (value: T) => void,
    fail: (error: Error) => void,
  ) => () => void,
  onUpdate: (value: T) => void,
  onError?: (error: Error) => void,
): (() => void) => {
  let shared = activeListeners.get(key) as SharedListener<T> | undefined;
  const subscriber: ListenerSubscriber<T> = { onUpdate, onError };

  if (!shared) {
    shared = { subscribers: new Set(), hasValue: false };
    activeListeners.set(key, shared as SharedListener<unknown>);
    const listener = shared;
    listener.unsubscribe = start(
      (value) => {
        listener.value = value;
        listener.hasValue = true;
        listener.subscribers.forEach((entry) => entry.onUpdate(value));
      },
      (error) => {
        // Firestore closes a listener after a terminal error. Remove this
        // entry so a later screen visit can establish a clean subscription.
        activeListeners.delete(key);
        listener.subscribers.forEach((entry) => entry.onError?.(error));
      },
    );
  }

  shared.subscribers.add(subscriber);
  if (shared.hasValue) onUpdate(shared.value as T);

  return () => {
    shared?.subscribers.delete(subscriber);
    if (shared && shared.subscribers.size === 0) {
      shared.unsubscribe?.();
      activeListeners.delete(key);
    }
  };
};
