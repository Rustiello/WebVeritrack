import { format } from 'date-fns';

import { Attendance, Event, EventResponse, VeriTrackUser } from '../models/types';
import {
  doesAttendeeMatchEventAudience,
  FREE_ELECTIVE_AUDIENCE_TAG,
  getNormalizedSections,
} from './eventAudienceService';

export type AttendanceListFilterKey = 'all' | 'on-site' | 'remote' | 'excuse' | 'absent';

export type AttendanceListRow =
  | { id: string; kind: 'attendance'; attendance: Attendance }
  | {
      id: string;
      kind: 'excuse';
      response: EventResponse;
      attendeeName: string;
      attendeeEmail: string;
    }
  | {
      id: string;
      kind: 'absent';
      attendee: VeriTrackUser;
    };

export const UNASSIGNED_SECTION_KEY = '__unassigned__';

export const getAttendanceRowUserId = (item: AttendanceListRow) =>
  item.kind === 'attendance'
    ? item.attendance.userId
    : item.kind === 'excuse'
      ? item.response.userId
      : item.attendee.uid;

export const getAttendanceRowSections = (
  item: AttendanceListRow,
  attendeeProfiles: Record<string, VeriTrackUser>,
  isFreeElectiveEvent: boolean
) => {
  const profile = item.kind === 'absent' ? item.attendee : attendeeProfiles[getAttendanceRowUserId(item)];
  if (isFreeElectiveEvent && profile?.freeElectiveSection) {
    return getNormalizedSections([profile.freeElectiveSection]);
  }
  return getNormalizedSections([profile?.freeElectiveSection, profile?.section]);
};

export const buildCombinedAttendanceRows = ({
  event,
  attendance,
  excuseResponses,
  attendeeProfiles,
  allAttendees,
}: {
  event: Event | null;
  attendance: Attendance[];
  excuseResponses: EventResponse[];
  attendeeProfiles: Record<string, VeriTrackUser>;
  allAttendees: VeriTrackUser[];
}): AttendanceListRow[] => {
  const attendanceRows: AttendanceListRow[] = attendance.map((item) => ({
    id: item.id,
    kind: 'attendance',
    attendance: item,
  }));
  const excuseRows: AttendanceListRow[] = excuseResponses.map((item) => ({
    id: `excuse-${item.id}`,
    kind: 'excuse',
    response: item,
    attendeeName: attendeeProfiles[item.userId]?.displayName ?? 'Unknown attendee',
    attendeeEmail: attendeeProfiles[item.userId]?.email ?? 'No email on record',
  }));

  const recordedUserIds = new Set<string>([
    ...attendance.map((item) => item.userId),
    ...excuseResponses.map((item) => item.userId),
  ]);

  const absentRows: AttendanceListRow[] = event
    ? allAttendees
        .filter((attendee) => !recordedUserIds.has(attendee.uid) && doesAttendeeMatchEventAudience(event, attendee))
        .sort((a, b) => a.displayName.localeCompare(b.displayName) || a.email.localeCompare(b.email))
        .map((attendee) => ({
          id: `absent-${attendee.uid}`,
          kind: 'absent',
          attendee,
        }))
    : [];

  const activeRows: AttendanceListRow[] = [...attendanceRows, ...excuseRows].sort((a, b) => {
    const aTime = a.kind === 'attendance'
      ? a.attendance.scannedAt.getTime()
      : a.kind === 'excuse'
        ? (a.response.excuseSubmittedAt ?? a.response.updatedAt).getTime()
        : 0;
    const bTime = b.kind === 'attendance'
      ? b.attendance.scannedAt.getTime()
      : b.kind === 'excuse'
        ? (b.response.excuseSubmittedAt ?? b.response.updatedAt).getTime()
        : 0;
    return bTime - aTime;
  });

  return [...activeRows, ...absentRows];
};

export const buildAttendanceCsvFromRows = ({
  eventId,
  rows,
  attendeeProfiles,
  selectedSection = 'all',
}: {
  eventId: string;
  rows: AttendanceListRow[];
  attendeeProfiles: Record<string, VeriTrackUser>;
  selectedSection?: string;
}) => {
  const header = 'Name,Email,Year Level,Section,Free Elective Section,Department,Attendance Status,Record Type,Attendance Type,Checkpoint,Recorded At,Sync Status,Photo URL,Excuse Reason';
  let presentCount = 0;
  let excusedCount = 0;
  let absentCount = 0;

  const csvRows = rows.map((item) => {
    const profile = item.kind === 'absent' ? item.attendee : attendeeProfiles[getAttendanceRowUserId(item)];
    const yearLevel = profile?.freeElectiveYear || profile?.year || '';
    const regularSection = profile?.section || '';
    const freeElectiveSection = profile?.freeElectiveSection || '';
    const department = profile?.department || '';

    const attendanceStatus = item.kind === 'absent'
      ? 'Absent'
      : item.kind === 'excuse'
        ? 'Excused'
        : item.attendance.type === 'remote' && (item.attendance.reviewStatus ?? 'pending') === 'rejected'
          ? 'Absent (Remote Rejected)'
          : item.attendance.type === 'remote' && (item.attendance.reviewStatus ?? 'pending') === 'pending'
            ? 'Pending Review'
            : 'Present';

    if (attendanceStatus === 'Present') presentCount += 1;
    else if (attendanceStatus === 'Excused') excusedCount += 1;
    else if (attendanceStatus.startsWith('Absent')) absentCount += 1;

    const values = item.kind === 'attendance'
      ? [
          item.attendance.userName,
          item.attendance.userEmail,
          yearLevel,
          regularSection,
          freeElectiveSection,
          department,
          attendanceStatus,
          'attendance',
          item.attendance.type,
          item.attendance.checkpointName ?? 'General',
          format(item.attendance.scannedAt, 'yyyy-MM-dd HH:mm:ss'),
          item.attendance.syncStatus ?? 'synced',
          item.attendance.photoProofUrl ?? '',
          '',
        ]
      : item.kind === 'excuse'
        ? [
            item.attendeeName,
            item.attendeeEmail,
            yearLevel,
            regularSection,
            freeElectiveSection,
            department,
            attendanceStatus,
            'excuse-form',
            'declined',
            'N/A',
            format(item.response.excuseSubmittedAt ?? item.response.updatedAt, 'yyyy-MM-dd HH:mm:ss'),
            'n/a',
            item.response.excusePhotoUrl ?? '',
            item.response.excuseNote ?? '',
          ]
        : [
            item.attendee.displayName || 'Unknown attendee',
            item.attendee.email || '',
            yearLevel,
            regularSection,
            freeElectiveSection,
            department,
            attendanceStatus,
            'absent',
            'absent',
            'N/A',
            '',
            'n/a',
            '',
            '',
          ];

    return values.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',');
  });

  const sectionSlug = selectedSection === 'all'
    ? ''
    : selectedSection === UNASSIGNED_SECTION_KEY
      ? '-unassigned'
      : `-${selectedSection.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
  const csv = ['\ufeff' + header, ...csvRows].join('\n');
  const fileName = `veritrack-attendance-${eventId}${sectionSlug}.csv`;

  return {
    fileName,
    csv,
    summaryLines: [
      `Section Filter: ${selectedSection === 'all' ? 'All Sections' : selectedSection === UNASSIGNED_SECTION_KEY ? 'No Section' : selectedSection}`,
      `Total Rows Exported: ${rows.length}`,
      `Present: ${presentCount} | Excused: ${excusedCount} | Absent: ${absentCount}`,
    ],
  };
};

export const isEventFreeElectiveTargeted = (event: Event | null) =>
  (event?.visibleToAudienceTags ?? []).includes(FREE_ELECTIVE_AUDIENCE_TAG);
