import * as Location from 'expo-location';

type CurrentPositionOptions = Parameters<typeof Location.getCurrentPositionAsync>[0];

export const LOCATION_TIMEOUT_ERROR = 'LOCATION_TIMEOUT';
export const LOCATION_SERVICES_DISABLED_ERROR = 'LOCATION_SERVICES_DISABLED';

const requestBrowserPosition = (
  enableHighAccuracy: boolean,
  timeoutMs: number
): Promise<Location.LocationObject> =>
  new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error(LOCATION_SERVICES_DISABLED_ERROR));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          coords: {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            altitude: position.coords.altitude,
            accuracy: position.coords.accuracy,
            altitudeAccuracy: position.coords.altitudeAccuracy,
            heading: position.coords.heading,
            speed: position.coords.speed,
          },
          timestamp: position.timestamp,
        });
      },
      (error) => {
        if (error.code === error.TIMEOUT) {
          reject(new Error(LOCATION_TIMEOUT_ERROR));
          return;
        }
        if (error.code === error.POSITION_UNAVAILABLE) {
          reject(new Error(LOCATION_SERVICES_DISABLED_ERROR));
          return;
        }
        reject(new Error(error.message || 'Location permission denied.'));
      },
      {
        enableHighAccuracy,
        timeout: timeoutMs,
        maximumAge: 0,
      }
    );
  });

const getBrowserGeolocation = async (timeoutMs: number): Promise<Location.LocationObject> => {
  const highAccuracyTimeoutMs = Math.min(timeoutMs, 8_000);
  try {
    return await requestBrowserPosition(true, highAccuracyTimeoutMs);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const isPermissionError = message !== LOCATION_TIMEOUT_ERROR && message !== LOCATION_SERVICES_DISABLED_ERROR;
    if (isPermissionError) {
      throw error;
    }

    // Laptops without GPS hardware can time out on high-accuracy probes; fall back
    // to a fresh standard-accuracy reading (still maximumAge: 0 so we never use stale cache).
    const fallbackTimeoutMs = Math.max(5_000, timeoutMs - highAccuracyTimeoutMs);
    return await requestBrowserPosition(false, fallbackTimeoutMs);
  }
};

export const getCurrentPositionWithFallback = async (
  options: CurrentPositionOptions = {
    accuracy: Location.Accuracy.High,
  },
  timeoutMs = 12_000
): Promise<Location.LocationObject> => {
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      return await getBrowserGeolocation(timeoutMs);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const isPermissionError = message !== LOCATION_TIMEOUT_ERROR && message !== LOCATION_SERVICES_DISABLED_ERROR;
      if (isPermissionError || typeof Location.getCurrentPositionAsync !== 'function') {
        throw error;
      }
    }
  }

  const livePositionPromise = Location.getCurrentPositionAsync(options);
  const timeoutPromise = new Promise<never>((_, reject) => {
    const timeoutId = setTimeout(() => reject(new Error(LOCATION_TIMEOUT_ERROR)), timeoutMs);
    livePositionPromise.finally(() => clearTimeout(timeoutId)).catch(() => clearTimeout(timeoutId));
  });

  return await Promise.race([livePositionPromise, timeoutPromise]);
};
