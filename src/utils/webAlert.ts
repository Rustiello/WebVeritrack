import { Alert, AlertButton, AlertOptions } from 'react-native';

export interface WebAlertRequest {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: AlertOptions;
}

type Listener = (request: WebAlertRequest | null) => void;

let nextAlertId = 1;
const queue: WebAlertRequest[] = [];
const listeners = new Set<Listener>();
let installed = false;

const emitCurrent = () => {
  const current = queue[0] ?? null;
  listeners.forEach((listener) => listener(current));
};

export const subscribeToWebAlert = (listener: Listener): (() => void) => {
  listeners.add(listener);
  listener(queue[0] ?? null);
  return () => {
    listeners.delete(listener);
  };
};

export const dismissCurrentWebAlert = (button?: AlertButton) => {
  queue.shift();
  emitCurrent();
  if (button?.onPress) {
    try {
      button.onPress();
    } catch (error) {
      console.error('Alert button handler failed:', error);
    }
  }
};

export const showWebAlert = (
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: AlertOptions
) => {
  const normalizedButtons: AlertButton[] =
    buttons && buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' }];

  queue.push({
    id: nextAlertId++,
    title: title || 'Notice',
    message,
    buttons: normalizedButtons,
    options,
  });

  if (queue.length === 1) {
    emitCurrent();
  }
};

export const installWebAlertPolyfill = () => {
  if (installed) {
    return;
  }
  installed = true;
  Alert.alert = (title, message, buttons, options) => {
    showWebAlert(title, message, buttons, options);
  };
};
