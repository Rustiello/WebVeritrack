import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

import { db } from '../config/firebase';
import {
  FreeElectiveMasterListConfig,
  FreeElectiveMasterListEntry,
  VeriTrackUser,
} from '../models/types';

const FREE_ELECTIVE_MASTER_LIST_DOC = doc(db, 'appSettings', 'freeElectiveMasterList');

export const DEFAULT_FREE_ELECTIVE_MASTER_LIST: FreeElectiveMasterListConfig = {
  entries: [],
  sections: [],
  years: [],
};

export const FREE_ELECTIVE_CSV_SAMPLE = [
  'email,name,year,section',
  'juan.delacruz@neu.edu.ph,Juan Dela Cruz,3rd Year,FE-1',
  'maria.santos@neu.edu.ph,Maria Santos,2nd Year,FE-2',
  'carlos.reyes@neu.edu.ph,Carlos Reyes,4th Year,FE-3',
  'ana.garcia@neu.edu.ph,Ana Garcia,3rd Year,FE-4',
  'paolo.mendoza@neu.edu.ph,Paolo Mendoza,1st Year,FE-5',
].join('\n');

const normalizeEmail = (value?: string | null) => value?.trim().toLowerCase() ?? '';

export const normalizeFreeElectiveYear = (value?: string | null): string => {
  const raw = value?.trim() ?? '';
  if (!raw) {
    return '';
  }

  const lower = raw.toLowerCase();
  if (lower === '1' || lower === '1st' || lower === 'first' || lower === 'first year' || lower === '1st year') {
    return '1st Year';
  }
  if (lower === '2' || lower === '2nd' || lower === 'second' || lower === 'second year' || lower === '2nd year') {
    return '2nd Year';
  }
  if (lower === '3' || lower === '3rd' || lower === 'third' || lower === 'third year' || lower === '3rd year') {
    return '3rd Year';
  }
  if (lower === '4' || lower === '4th' || lower === 'fourth' || lower === 'fourth year' || lower === '4th year') {
    return '4th Year';
  }
  if (lower === '5' || lower === '5th' || lower === 'fifth' || lower === 'fifth year' || lower === '5th year') {
    return '5th Year';
  }

  return raw;
};

export const normalizeFreeElectiveSection = (value?: string | null): string =>
  (value?.trim() ?? '').replace(/\s+/g, ' ').toUpperCase();

const getUniqueSortedValues = (values: Array<string | null | undefined>) =>
  Array.from(new Set(values.map((value) => value?.trim() ?? '').filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

const convertDate = (value: any): Date | undefined =>
  value?.toDate?.() ?? (value ? new Date(value) : undefined);

export const normalizeFreeElectiveMasterList = (
  raw: Partial<FreeElectiveMasterListConfig> | undefined | null
): FreeElectiveMasterListConfig => {
  const dedupedByEmail = new Map<string, FreeElectiveMasterListEntry>();

  (Array.isArray(raw?.entries) ? raw.entries : []).forEach((item) => {
    const email = normalizeEmail(item?.email);
    if (!email || !email.includes('@')) {
      return;
    }

    const section = normalizeFreeElectiveSection(item?.section);
    const year = normalizeFreeElectiveYear(item?.year);
    const name = (item?.name ?? '').trim();

    dedupedByEmail.set(email, {
      email,
      name: name || email.split('@')[0] || 'Student',
      year,
      section,
    });
  });

  const entries = Array.from(dedupedByEmail.values()).sort((a, b) =>
    a.section.localeCompare(b.section, undefined, { numeric: true, sensitivity: 'base' })
    || a.year.localeCompare(b.year, undefined, { numeric: true, sensitivity: 'base' })
    || a.name.localeCompare(b.name)
    || a.email.localeCompare(b.email)
  );

  return {
    entries,
    sections: getUniqueSortedValues(entries.map((entry) => entry.section)),
    years: getUniqueSortedValues(entries.map((entry) => entry.year)),
    fileName: raw?.fileName?.trim() || undefined,
    uploadedAt: convertDate(raw?.uploadedAt),
    uploadedBy: raw?.uploadedBy?.trim() || undefined,
    uploadedByName: raw?.uploadedByName?.trim() || undefined,
  };
};

const parseCsvRows = (csvText: string): string[][] => {
  const cleanedText = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let index = 0; index < cleanedText.length; index += 1) {
    const char = cleanedText[index];
    const nextChar = cleanedText[index + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentField += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === ',' && !inQuotes) {
      currentRow.push(currentField.trim());
      currentField = '';
      continue;
    }

    if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') {
        index += 1;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
      continue;
    }

    currentField += char;
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
};

const normalizeHeaderName = (header: string) =>
  header.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');

const findColumnIndex = (headers: string[], aliases: string[]) =>
  headers.findIndex((header) => aliases.includes(header));

export type ParsedFreeElectiveCsvResult = {
  entries: FreeElectiveMasterListEntry[];
  sections: string[];
  years: string[];
  skippedRows: number;
  duplicateEmailsReplaced: number;
};

export const parseFreeElectiveMasterListCsv = (csvText: string): ParsedFreeElectiveCsvResult => {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('The CSV file must contain a header row and at least one student row.');
  }

  const normalizedHeaders = rows[0].map(normalizeHeaderName);
  const emailIdx = findColumnIndex(normalizedHeaders, ['email', 'emailaddress', 'studentemail', 'neuemail']);
  const nameIdx = findColumnIndex(normalizedHeaders, ['name', 'fullname', 'studentname', 'displayname']);
  const yearIdx = findColumnIndex(normalizedHeaders, ['year', 'yearlevel', 'level', 'yr']);
  const sectionIdx = findColumnIndex(normalizedHeaders, [
    'section',
    'freeelectivesection',
    'fesection',
    'block',
    'group',
    'classsection',
  ]);

  if (emailIdx < 0) {
    throw new Error('The CSV header must include an "email" column (for example: email,name,year,section).');
  }

  if (sectionIdx < 0) {
    throw new Error('The CSV header must include a "section" column (for example: email,name,year,section).');
  }

  const dedupedByEmail = new Map<string, FreeElectiveMasterListEntry>();
  let skippedRows = 0;
  let duplicateEmailsReplaced = 0;

  for (let rowIndex = 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    const email = normalizeEmail(row[emailIdx]);
    const section = normalizeFreeElectiveSection(row[sectionIdx]);
    const year = yearIdx >= 0 ? normalizeFreeElectiveYear(row[yearIdx]) : '';
    const name = nameIdx >= 0 ? (row[nameIdx] ?? '').trim() : '';

    if (!email || !email.includes('@') || !section) {
      skippedRows += 1;
      continue;
    }

    if (dedupedByEmail.has(email)) {
      duplicateEmailsReplaced += 1;
    }

    dedupedByEmail.set(email, {
      email,
      name: name || email.split('@')[0] || 'Student',
      year,
      section,
    });
  }

  if (dedupedByEmail.size === 0) {
    throw new Error('No valid student rows were found. Make sure each row has a valid email and Free Elective section.');
  }

  const normalized = normalizeFreeElectiveMasterList({
    entries: Array.from(dedupedByEmail.values()),
  });

  return {
    entries: normalized.entries,
    sections: normalized.sections,
    years: normalized.years,
    skippedRows,
    duplicateEmailsReplaced,
  };
};

export const getFreeElectiveMasterList = async (): Promise<FreeElectiveMasterListConfig> => {
  const snapshot = await getDoc(FREE_ELECTIVE_MASTER_LIST_DOC);
  if (!snapshot.exists()) {
    return DEFAULT_FREE_ELECTIVE_MASTER_LIST;
  }

  return normalizeFreeElectiveMasterList(snapshot.data() as Partial<FreeElectiveMasterListConfig>);
};

export const subscribeToFreeElectiveMasterList = (
  callback: (config: FreeElectiveMasterListConfig) => void,
  onError?: (error: Error) => void
) =>
  onSnapshot(
    FREE_ELECTIVE_MASTER_LIST_DOC,
    (snapshot) => {
      if (!snapshot.exists()) {
        callback(DEFAULT_FREE_ELECTIVE_MASTER_LIST);
        return;
      }

      callback(normalizeFreeElectiveMasterList(snapshot.data() as Partial<FreeElectiveMasterListConfig>));
    },
    (error) => {
      onError?.(error instanceof Error ? error : new Error('Unable to load Free Elective master list.'));
    }
  );

export const findFreeElectiveEntryByEmail = (
  masterList: FreeElectiveMasterListConfig,
  email?: string | null
): FreeElectiveMasterListEntry | null => {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return null;
  }

  return masterList.entries.find((entry) => normalizeEmail(entry.email) === normalized) ?? null;
};

export const findFreeElectiveMasterListMatchForEmail = async (
  email?: string | null
): Promise<FreeElectiveMasterListEntry | null> => {
  const masterList = await getFreeElectiveMasterList();
  return findFreeElectiveEntryByEmail(masterList, email);
};

export type MasterListSyncSummary = {
  matchedUsersUpdated: number;
  unmatchedUsersCleared: number;
};

export const syncAttendeeAccountsWithMasterList = async (
  entries: FreeElectiveMasterListEntry[]
): Promise<MasterListSyncSummary> => {
  const entryByEmail = new Map<string, FreeElectiveMasterListEntry>(
    entries.map((entry) => [normalizeEmail(entry.email), entry])
  );
  const usersSnapshot = await getDocs(collection(db, 'users'));

  let batch = writeBatch(db);
  let pendingOperations = 0;
  let matchedUsersUpdated = 0;
  let unmatchedUsersCleared = 0;

  const commitBatchIfNeeded = async (force = false) => {
    if (pendingOperations === 0) {
      return;
    }

    if (force || pendingOperations >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      pendingOperations = 0;
    }
  };

  for (const userDoc of usersSnapshot.docs) {
    const data = userDoc.data() as Partial<VeriTrackUser>;
    if (data.role && data.role !== 'attendee') {
      continue;
    }

    const email = normalizeEmail(data.email);
    const match = entryByEmail.get(email);

    if (match) {
      const needsUpdate =
        data.freeElectiveVerificationStatus !== 'approved'
        || (data.freeElectiveSection ?? '') !== match.section
        || (data.freeElectiveYear ?? '') !== match.year;

      if (needsUpdate) {
        batch.update(userDoc.ref, {
          freeElectiveVerificationStatus: 'approved',
          freeElectiveSection: match.section || deleteField(),
          freeElectiveYear: match.year || deleteField(),
          freeElectiveMasterListMatchedAt: serverTimestamp(),
          comPdfUrl: deleteField(),
          comPdfFileName: deleteField(),
          comSubmittedAt: deleteField(),
          comReviewedAt: deleteField(),
          comReviewedBy: deleteField(),
          comReviewedByName: deleteField(),
        });
        pendingOperations += 1;
        matchedUsersUpdated += 1;
        await commitBatchIfNeeded();
      }
      continue;
    }

    const hasLegacyOrStaleStatus =
      (data.freeElectiveVerificationStatus && data.freeElectiveVerificationStatus !== 'not_submitted')
      || Boolean(data.freeElectiveSection)
      || Boolean(data.freeElectiveYear)
      || Boolean(data.comPdfUrl);

    if (hasLegacyOrStaleStatus) {
      batch.update(userDoc.ref, {
        freeElectiveVerificationStatus: 'not_submitted',
        freeElectiveSection: deleteField(),
        freeElectiveYear: deleteField(),
        freeElectiveMasterListMatchedAt: deleteField(),
        comPdfUrl: deleteField(),
        comPdfFileName: deleteField(),
        comSubmittedAt: deleteField(),
        comReviewedAt: deleteField(),
        comReviewedBy: deleteField(),
        comReviewedByName: deleteField(),
      });
      pendingOperations += 1;
      unmatchedUsersCleared += 1;
      await commitBatchIfNeeded();
    }
  }

  await commitBatchIfNeeded(true);

  return {
    matchedUsersUpdated,
    unmatchedUsersCleared,
  };
};

export const saveFreeElectiveMasterList = async ({
  entries,
  fileName,
  uploadedBy,
  uploadedByName,
}: {
  entries: FreeElectiveMasterListEntry[];
  fileName?: string;
  uploadedBy: string;
  uploadedByName: string;
}): Promise<{ config: FreeElectiveMasterListConfig; syncSummary: MasterListSyncSummary }> => {
  const normalized = normalizeFreeElectiveMasterList({
    entries,
    fileName,
    uploadedBy,
    uploadedByName,
  });

  await setDoc(FREE_ELECTIVE_MASTER_LIST_DOC, {
    entries: normalized.entries,
    approvedEmails: normalized.entries.map((entry) => normalizeEmail(entry.email)).filter(Boolean),
    sections: normalized.sections,
    years: normalized.years,
    fileName: normalized.fileName ?? 'free-elective-master-list.csv',
    uploadedAt: serverTimestamp(),
    uploadedBy,
    uploadedByName,
  });

  const syncSummary = await syncAttendeeAccountsWithMasterList(normalized.entries);
  return {
    config: {
      ...normalized,
      uploadedAt: new Date(),
    },
    syncSummary,
  };
};

/**
 * Removes an attendee's Free Elective status and deletes their entry from the
 * uploaded CSV master list so they are not re-approved on next sign-in/sync.
 */
export const removeAttendeeFromFreeElective = async ({
  uid,
  email,
  updatedBy,
  updatedByName,
}: {
  uid: string;
  email?: string | null;
  updatedBy: string;
  updatedByName: string;
}): Promise<void> => {
  await updateDoc(doc(db, 'users', uid), {
    freeElectiveVerificationStatus: 'not_submitted',
    freeElectiveSection: deleteField(),
    freeElectiveYear: deleteField(),
    freeElectiveMasterListMatchedAt: deleteField(),
    comPdfUrl: deleteField(),
    comPdfFileName: deleteField(),
    comSubmittedAt: deleteField(),
    comReviewedAt: deleteField(),
    comReviewedBy: deleteField(),
    comReviewedByName: deleteField(),
  });

  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) {
    return;
  }

  const masterList = await getFreeElectiveMasterList();
  const remainingEntries = masterList.entries.filter(
    (entry) => normalizeEmail(entry.email) !== normalizedEmail
  );

  if (remainingEntries.length !== masterList.entries.length) {
    const normalized = normalizeFreeElectiveMasterList({
      entries: remainingEntries,
      fileName: masterList.fileName,
      uploadedBy: updatedBy,
      uploadedByName: updatedByName,
    });

    await setDoc(FREE_ELECTIVE_MASTER_LIST_DOC, {
      entries: normalized.entries,
      approvedEmails: normalized.entries.map((entry) => normalizeEmail(entry.email)).filter(Boolean),
      sections: normalized.sections,
      years: normalized.years,
      fileName: normalized.fileName ?? 'free-elective-master-list.csv',
      uploadedAt: serverTimestamp(),
      uploadedBy: updatedBy,
      uploadedByName: updatedByName,
    });
  }
};
