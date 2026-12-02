const QR_REFRESH_INTERVAL_MS = 30_000;
const QR_ALLOWED_DRIFT_STEPS = 1;

const hashQrPayload = (value: string): string => {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(36).toUpperCase();
};

const getTimeStep = (timestamp: number) => Math.floor(timestamp / QR_REFRESH_INTERVAL_MS);

export const getQrRefreshIntervalMs = () => QR_REFRESH_INTERVAL_MS;

export const getSecondsUntilNextQrRotation = (timestamp: number = Date.now()) =>
  Math.ceil((QR_REFRESH_INTERVAL_MS - (timestamp % QR_REFRESH_INTERVAL_MS)) / 1000);

export const generateDynamicQrValue = ({
  eventId,
  checkpointId,
  makeUp = false,
  seed,
  timestamp = Date.now(),
}: {
  eventId: string;
  checkpointId?: string;
  makeUp?: boolean;
  seed: string;
  timestamp?: number;
}) => {
  const step = getTimeStep(timestamp);
  const scopeBase = checkpointId ?? 'event-root';
  const scope = makeUp ? `${scopeBase}:makeup` : scopeBase;
  const signature = hashQrPayload(`${seed}:${eventId}:${scope}:${step}`);
  return `veritrack|${eventId}|${scope}|${step}|${signature}`;
};

export const parseDynamicQrValue = (scannedValue: string) => {
  const parts = scannedValue.split('|');
  if (parts.length === 5 && parts[0] === 'veritrack') {
    const rawScope = parts[2];
    const makeUp = rawScope.endsWith(':makeup');
    const scope = makeUp ? rawScope.slice(0, -':makeup'.length) : rawScope;
    return {
      eventId: parts[1],
      checkpointId: scope === 'event-root' ? undefined : scope,
      makeUp,
      step: Number(parts[3]),
      signature: parts[4],
    };
  }

  if (parts.length === 4 && parts[0] === 'veritrack') {
    return {
      eventId: parts[1],
      checkpointId: undefined,
      makeUp: false,
      step: Number(parts[2]),
      signature: parts[3],
    };
  }

  return null;
};

export const isDynamicQrValueValid = ({
  eventId,
  checkpointId,
  makeUp = false,
  seed,
  scannedValue,
  timestamp = Date.now(),
}: {
  eventId: string;
  checkpointId?: string;
  makeUp?: boolean;
  seed: string;
  scannedValue: string;
  timestamp?: number;
}) => {
  const parsed = parseDynamicQrValue(scannedValue);
  if (!parsed || parsed.eventId !== eventId) {
    return false;
  }

  if ((parsed.checkpointId ?? undefined) !== (checkpointId ?? undefined)) {
    return false;
  }

  if (Boolean(parsed.makeUp) !== Boolean(makeUp)) {
    return false;
  }

  const currentStep = getTimeStep(timestamp);

  for (let stepOffset = -QR_ALLOWED_DRIFT_STEPS; stepOffset <= QR_ALLOWED_DRIFT_STEPS; stepOffset += 1) {
    const candidateTimestamp = (currentStep + stepOffset) * QR_REFRESH_INTERVAL_MS;
    if (
      generateDynamicQrValue({
        eventId,
        checkpointId,
        makeUp,
        seed,
        timestamp: candidateTimestamp,
      }) === scannedValue
    ) {
      return true;
    }
  }

  return false;
};
