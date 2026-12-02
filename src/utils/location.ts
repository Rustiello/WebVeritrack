import * as Location from 'expo-location';

type CurrentPositionOptions = Parameters<typeof Location.getCurrentPositionAsync>[0];

export const LOCATION_TIMEOUT_ERROR = 'LOCATION_TIMEOUT';
export const LOCATION_SERVICES_DISABLED_ERROR = 'LOCATION_SERVICES_DISABLED';

const getBrowserGeolocation = (timeoutMs: number): Promise<Location.LocationObject> =>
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
        enableHighAccuracy: false,
        timeout: timeoutMs,
        maximumAge: 30_000,
      }
    );
  });

export const getCurrentPositionWithFallback = async (
  options: CurrentPositionOptions = {
    accuracy: Location.Accuracy.Balanced,
  },
  timeoutMs = 12_000
): Promise<Location.LocationObject> => {
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      return await getBrowserGeolocation(timeoutMs);
    } catch (error) {
      if (typeof Location.getCurrentPositionAsync !== 'function') {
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
