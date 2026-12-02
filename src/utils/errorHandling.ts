import { Alert } from 'react-native';

export const GENERIC_ERROR_TITLE = 'Something went wrong';
export const GENERIC_ERROR_MESSAGE = "We're looking into it. Try refreshing the app.";

type ErrorLike = {
  message?: string;
  stack?: string;
};

type GlobalErrorHandler = (error: ErrorLike, isFatal?: boolean) => void;
type ErrorUtilsLike = {
  getGlobalHandler?: () => GlobalErrorHandler;
  setGlobalHandler?: (handler: GlobalErrorHandler) => void;
};

let isShowingGlobalErrorAlert = false;

export const getErrorMessage = (error: unknown) => {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  if (typeof error === 'string' && error.trim()) {
    return error;
  }

  return 'Unknown error';
};

export const reportError = (error: unknown, context?: string) => {
  const message = getErrorMessage(error);

  if (context) {
    console.error(`[${context}]`, message, error);
    return;
  }

  console.error(message, error);
};

export const getReadableErrorMessage = (error: unknown, fallbackMessage = 'Please try again in a moment.') => {
  const message = getErrorMessage(error).trim();

  if (!message || message === 'Unknown error') {
    return fallbackMessage;
  }

  return message;
};

export const showGenericErrorAlert = () => {
  if (isShowingGlobalErrorAlert) {
    return;
  }

  isShowingGlobalErrorAlert = true;
  Alert.alert(GENERIC_ERROR_TITLE, GENERIC_ERROR_MESSAGE);
  setTimeout(() => {
    isShowingGlobalErrorAlert = false;
  }, 1500);
};

export const runSafely = async <T>(
  operation: () => Promise<T> | T,
  context: string,
  onError?: (error: unknown) => void
): Promise<T | undefined> => {
  try {
    return await operation();
  } catch (error) {
    reportError(error, context);
    onError?.(error);
    return undefined;
  }
};

export const runWithErrorAlert = async <T>(
  operation: () => Promise<T> | T,
  options: {
    context: string;
    title: string;
    fallbackMessage?: string;
    getMessage?: (error: unknown) => string;
    onError?: (error: unknown) => void;
  }
): Promise<T | undefined> => {
  try {
    return await operation();
  } catch (error) {
    reportError(error, options.context);
    options.onError?.(error);
    Alert.alert(
      options.title,
      options.getMessage?.(error) ?? getReadableErrorMessage(error, options.fallbackMessage)
    );
    return undefined;
  }
};

const installUnhandledPromiseRejectionHandling = () => {
  const rejectionHandler = (event: PromiseRejectionEvent) => {
    reportError(event.reason, 'unhandled-promise-rejection');
    showGenericErrorAlert();

    if (typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
  };

  const globalScope = globalThis as typeof globalThis & {
    addEventListener?: (name: string, listener: (event: PromiseRejectionEvent) => void) => void;
    removeEventListener?: (name: string, listener: (event: PromiseRejectionEvent) => void) => void;
    onunhandledrejection?: ((event: PromiseRejectionEvent) => void) | null;
  };

  if (typeof globalScope.addEventListener === 'function' && typeof globalScope.removeEventListener === 'function') {
    globalScope.addEventListener('unhandledrejection', rejectionHandler);
    return () => globalScope.removeEventListener?.('unhandledrejection', rejectionHandler);
  }

  const previousHandler = globalScope.onunhandledrejection;
  globalScope.onunhandledrejection = rejectionHandler;

  return () => {
    globalScope.onunhandledrejection = previousHandler ?? null;
  };
};

export const installGlobalErrorHandling = () => {
  const errorUtils = (globalThis as typeof globalThis & { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  const removeUnhandledPromiseHandling = installUnhandledPromiseRejectionHandling();

  if (!errorUtils?.setGlobalHandler || !errorUtils.getGlobalHandler) {
    return () => {
      removeUnhandledPromiseHandling();
    };
  }

  const previousHandler = errorUtils.getGlobalHandler();
  const shouldPreserveDefaultFatalCrash = typeof __DEV__ !== 'undefined' && __DEV__;

  errorUtils.setGlobalHandler((error: ErrorLike, isFatal?: boolean) => {
    reportError(error, isFatal ? 'fatal-js-error' : 'global-js-error');

    if (isFatal) {
      showGenericErrorAlert();
    }

    if (!isFatal || shouldPreserveDefaultFatalCrash) {
      previousHandler?.(error, isFatal);
    }
  });

  return () => {
    errorUtils.setGlobalHandler?.(previousHandler);
    removeUnhandledPromiseHandling();
  };
};
