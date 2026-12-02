import {
  collection,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  where,
  Timestamp,
  doc,
  updateDoc,
  getDoc,
  increment,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { Attendance, AttendanceReviewStatus } from '../models/types';
import { subscribeToSharedFirestoreListener } from './sharedFirestoreListener';

export const DEFAULT_CHECKPOINT_ID = 'event-root';

const convertDate = (value: any) =>
  value?.toDate?.() ?? (value ? new Date(value) : undefined);

const convertAttendance = (id: string, data: any): Attendance => ({
  ...data,
  id,
  scannedAt: convertDate(data.scannedAt) ?? new Date(),
  reviewedAt: convertDate(data.reviewedAt),
  deviceTimestamp: convertDate(data.deviceTimestamp),
  serverSyncedAt: convertDate(data.serverSyncedAt),
  reviewStatus: data.reviewStatus ?? (data.type === 'remote' ? 'pending' : 'approved'),
});

const sortAttendanceByScannedAt = (records: Attendance[], direction: 'asc' | 'desc') =>
  [...records].sort((a, b) =>
    direction === 'asc'
      ? a.scannedAt.getTime() - b.scannedAt.getTime()
      : b.scannedAt.getTime() - a.scannedAt.getTime()
  );

export const isAttendanceCounted = (attendance: Attendance) =>
  attendance.type === 'on-site'
  || (attendance.type === 'remote' && (attendance.reviewStatus ?? 'pending') === 'approved');

export const getAttendanceRecordId = (
  userId: string,
  eventId: string,
  checkpointId: string = DEFAULT_CHECKPOINT_ID
) => `${eventId}_${checkpointId}_${userId}`;

export const addAttendance = async (attendanceData: Omit<Attendance, 'id'>): Promise<string> => {
  const recordId = getAttendanceRecordId(
    attendanceData.userId,
    attendanceData.eventId,
    attendanceData.checkpointId ?? DEFAULT_CHECKPOINT_ID
  );
  const checkpointId = attendanceData.checkpointId ?? DEFAULT_CHECKPOINT_ID;
  const shouldIncrementAttendeeCount =
    checkpointId === DEFAULT_CHECKPOINT_ID
    && attendanceData.type !== 'remote';
  const attendanceRef = doc(db, 'attendance', recordId);
  const eventRef = doc(db, 'events', attendanceData.eventId);
  const batch = writeBatch(db);

  const attendancePayload = Object.fromEntries(
    Object.entries({
      ...attendanceData,
      checkpointId,
      checkpointName:
        attendanceData.checkpointName
        ?? (checkpointId === DEFAULT_CHECKPOINT_ID ? 'Event Check-In' : null),
      scannedAt: Timestamp.fromDate(attendanceData.scannedAt),
      reviewedAt: attendanceData.reviewedAt ? Timestamp.fromDate(attendanceData.reviewedAt) : null,
      deviceTimestamp: attendanceData.deviceTimestamp
        ? Timestamp.fromDate(attendanceData.deviceTimestamp)
        : Timestamp.fromDate(attendanceData.scannedAt),
      serverSyncedAt: Timestamp.fromDate(new Date()),
    }).filter(([, value]) => value !== undefined)
  );

  batch.set(attendanceRef, attendancePayload);

  if (shouldIncrementAttendeeCount) {
    batch.update(eventRef, { attendeeCount: increment(1) });
  }

  await batch.commit();

  return recordId;
};

export const hasAttended = async (
  userId: string,
  eventId: string,
  checkpointId?: string
): Promise<boolean> => {
  const q = checkpointId
    ? query(
        collection(db, 'attendance'),
        where('userId', '==', userId),
        where('eventId', '==', eventId),
        where('checkpointId', '==', checkpointId)
      )
    : query(
        collection(db, 'attendance'),
        where('userId', '==', userId),
        where('eventId', '==', eventId)
      );
  const snapshot = await getDocs(q);
  return !snapshot.empty;
};

export const getEventAttendance = async (eventId: string): Promise<Attendance[]> => {
  const q = query(collection(db, 'attendance'), where('eventId', '==', eventId));
  const snapshot = await getDocs(q);
  return sortAttendanceByScannedAt(snapshot.docs.map((d) => convertAttendance(d.id, d.data())), 'asc');
};

export const getUniqueCountedAttendeeCount = (records: Attendance[]): number =>
  new Set(records.filter(isAttendanceCounted).map((record) => record.userId)).size;

export const getEventAttendeeCount = async (eventId: string): Promise<number> =>
  getUniqueCountedAttendeeCount(await getEventAttendance(eventId));

export const subscribeToEventAttendance = (
  eventId: string,
  onUpdate: (records: Attendance[]) => void,
  onError?: (error: Error) => void
): (() => void) => {
  const q = query(collection(db, 'attendance'), where('eventId', '==', eventId));

  return subscribeToSharedFirestoreListener(
    `attendance:event:${eventId}`,
    (publish, fail) => onSnapshot(
      q,
      (snapshot) => publish(sortAttendanceByScannedAt(snapshot.docs.map((d) => convertAttendance(d.id, d.data())), 'asc')),
      fail,
    ),
    onUpdate,
    onError,
  );
};

export const getUserAttendance = async (userId: string): Promise<Attendance[]> => {
  const q = query(collection(db, 'attendance'), where('userId', '==', userId));
  const snapshot = await getDocsFromServer(q).catch(() => getDocs(q));
  return sortAttendanceByScannedAt(snapshot.docs.map((d) => convertAttendance(d.id, d.data())), 'desc');
};

export const subscribeToUserAttendance = (
  userId: string,
  onUpdate: (records: Attendance[]) => void
): (() => void) => {
  const q = query(collection(db, 'attendance'), where('userId', '==', userId));

  return subscribeToSharedFirestoreListener(
    `attendance:user:${userId}`,
    (publish, fail) => onSnapshot(
      q,
      (snapshot) => publish(sortAttendanceByScannedAt(snapshot.docs.map((d) => convertAttendance(d.id, d.data())), 'desc')),
      fail,
    ),
    onUpdate,
  );
};

export const getUserEventAttendance = async (userId: string, eventId: string): Promise<Attendance | null> => {
  const records = await getUserEventAttendanceRecords(userId, eventId);
  return records[0] ?? null;
};

export const getUserEventAttendanceRecords = async (
  userId: string,
  eventId: string
): Promise<Attendance[]> => {
  const q = query(
    collection(db, 'attendance'),
    where('userId', '==', userId),
    where('eventId', '==', eventId)
  );
  const snapshot = await getDocsFromServer(q).catch(() => getDocs(q));
  return sortAttendanceByScannedAt(snapshot.docs.map((d) => convertAttendance(d.id, d.data())), 'desc');
};

export const subscribeToUserEventAttendance = (
  userId: string,
  eventId: string,
  onUpdate: (record: Attendance | null) => void
): (() => void) => {
  const q = query(
    collection(db, 'attendance'),
    where('userId', '==', userId),
    where('eventId', '==', eventId)
  );

  return subscribeToSharedFirestoreListener<Attendance[]>(
    `attendance:user-event:${userId}:${eventId}`,
    (publish, fail) => onSnapshot(
      q,
      (snapshot) => publish(sortAttendanceByScannedAt(snapshot.docs.map((d) => convertAttendance(d.id, d.data())), 'desc')),
      fail,
    ),
    (records) => onUpdate(records[0] ?? null),
  );
};

export const subscribeToUserEventAttendanceRecords = (
  userId: string,
  eventId: string,
  onUpdate: (records: Attendance[]) => void
): (() => void) => {
  const q = query(
    collection(db, 'attendance'),
    where('userId', '==', userId),
    where('eventId', '==', eventId)
  );

  return subscribeToSharedFirestoreListener(
    `attendance:user-event:${userId}:${eventId}`,
    (publish, fail) => onSnapshot(
      q,
      (snapshot) => publish(sortAttendanceByScannedAt(snapshot.docs.map((d) => convertAttendance(d.id, d.data())), 'desc')),
      fail,
    ),
    onUpdate,
  );
};

export const deleteAttendanceRecord = async (attendance: Attendance): Promise<void> => {
  const attendanceRef = doc(db, 'attendance', attendance.id);
  const checkpointId = attendance.checkpointId ?? DEFAULT_CHECKPOINT_ID;
  const shouldDecrementAttendeeCount =
    checkpointId === DEFAULT_CHECKPOINT_ID
    && isAttendanceCounted(attendance);

  const batch = writeBatch(db);
  batch.delete(attendanceRef);

  if (shouldDecrementAttendeeCount) {
    batch.update(doc(db, 'events', attendance.eventId), {
      attendeeCount: increment(-1),
    });
  }

  await batch.commit();
};

export const updateAttendanceReviewStatus = async (
  attendanceId: string,
  reviewStatus: AttendanceReviewStatus,
  reviewedBy: string,
  reviewedByName: string
): Promise<void> => {
  const attendanceRef = doc(db, 'attendance', attendanceId);
  const snapshot = await getDoc(attendanceRef);

  await updateDoc(attendanceRef, {
    reviewStatus,
    reviewedBy,
    reviewedByName,
    reviewedAt: Timestamp.fromDate(new Date()),
  });

  if (!snapshot.exists()) {
    return;
  }

  const previous = convertAttendance(snapshot.id, snapshot.data());
  const isApprovedRemoteRootRecord =
    previous.type === 'remote'
    && (previous.reviewStatus ?? 'pending') !== 'approved'
    && reviewStatus === 'approved'
    && (previous.checkpointId ?? DEFAULT_CHECKPOINT_ID) === DEFAULT_CHECKPOINT_ID;

  if (isApprovedRemoteRootRecord) {
    await updateDoc(doc(db, 'events', previous.eventId), {
      attendeeCount: increment(1),
    });
  }
};
