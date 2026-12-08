export type UserRole = 'attendee' | 'organizer' | 'admin' | 'dev';
export const DEVELOPER_EMAIL = 'rustieangelo.sumalbag@neu.edu.ph';
export const isAdminRole = (role: UserRole | null | undefined) =>
  role === 'admin' || role === 'dev';
export type AccountMode = 'attendee' | 'creator';
export type CreatorRequestStatus = 'pending' | 'approved' | 'rejected';
export type CreatorPlanStatus = 'coming_soon' | 'pending_payment' | 'active';
export type FreeElectiveVerificationStatus = 'not_submitted' | 'pending' | 'approved' | 'rejected';

export interface VeriTrackUser {
  uid: string;
  email: string;
  displayName: string;
  department?: string;
  year: string;
  section: string;
  course: string;
  role: UserRole | null;
  emailVerified?: boolean;
  accountMode?: AccountMode;
  requestedOrganizerAccess?: boolean;
  organizerRequestStatus?: 'none' | CreatorRequestStatus;
  adminAccessRequestStatus?: CreatorRequestStatus;
  adminAccessRequestCode?: string;
  creatorPlanStatus?: CreatorPlanStatus;
  creatorRequestedAt?: Date;
  freeElectiveVerificationStatus?: FreeElectiveVerificationStatus;
  freeElectiveSection?: string;
  freeElectiveYear?: string;
  freeElectiveMasterListMatchedAt?: Date;
  comPdfUrl?: string;
  comPdfFileName?: string;
  comSubmittedAt?: Date;
  comReviewedAt?: Date;
  comReviewedBy?: string;
  comReviewedByName?: string;
  fcmToken?: string;
  sessionDeviceId?: string;
  sessionDeviceLabel?: string;
  sessionBoundAt?: Date;
  lastSignInAt?: Date;
  adminTelegramContact?: string;
  adminOnboardingRequired?: boolean;
  adminOnboardingCompletedAt?: Date;
  termsAcceptedAt?: Date;
  termsVersion?: string;
  createdAt: Date;
  profilePhotoUrl?: string;
}

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export type CertificateTemplate = 'classic' | 'formal' | 'modern';
export type CertificateBackgroundDesign = 'soft-orbs' | 'diagonal-bands' | 'grid-lines';
export type CertificateFontFamily = 'sans' | 'serif' | 'mono';

export interface CertificateTemplateConfig {
  title: string;
  subtitle: string;
  awardLine: string;
  verificationLabel: string;
  issuedByLabel: string;
  issuedByName: string;
  fontFamily: CertificateFontFamily;
  recipientNameFontSize: number;
  eventInfoFontSize: number;
  signatureImageUrl?: string;
  backgroundImageUrl?: string;
  recipientNameX: number;
  recipientNameY: number;
  showEventTitle: boolean;
  eventTitleX: number;
  eventTitleY: number;
  showEventDate: boolean;
  eventDateX: number;
  eventDateY: number;
  showEventTime: boolean;
  eventTimeX: number;
  eventTimeY: number;
  showSignature: boolean;
  signatureX: number;
  signatureY: number;
  showVerificationQr: boolean;
  verificationQrX: number;
  verificationQrY: number;
  backgroundDesign: CertificateBackgroundDesign;
  accentColor: string;
  borderColor: string;
  backgroundStart: string;
  backgroundEnd: string;
}

export type RemoteFormQuestionType = 'text' | 'checkbox' | 'likert';
export type CertificateEvaluationTiming = 'perSpeaker' | 'afterEvent' | 'both';
export type EventCertificateEvaluationMode = 'speaker1' | 'speaker2' | 'speaker3' | 'speaker4' | 'afterEvent';

export interface RemoteFormQuestion {
  id: string;
  prompt: string;
  type: RemoteFormQuestionType;
  required: boolean;
  options?: string[];
}

export interface RemoteAttendanceFormConfig {
  enabled: boolean;
  instructions?: string;
  requirePhotoProof: boolean;
  questions: RemoteFormQuestion[];
}

export type EventEvaluationTargetType = 'checkpoint' | 'ending' | 'evaluation';

export interface EventCertificateEvaluation {
  id: string;
  title: string;
  requiredBeforeCertificate: boolean;
  questions: RemoteFormQuestion[];
  qrActiveAt?: Date | string;
  mode?: EventCertificateEvaluationMode;
}

export interface EventEvaluationConfig {
  certificateEvaluationTiming?: CertificateEvaluationTiming;
  requireSpeakerEvaluations: boolean;
  speakerQuestions: RemoteFormQuestion[];
  endingEvaluationEnabled: boolean;
  endingEvaluationRequired: boolean;
  endingQuestions: RemoteFormQuestion[];
  evaluationForms?: EventCertificateEvaluation[];
}

export type EventCategory = 'seminar';

export interface Event {
  id: string;
  title: string;
  description: string;
  organizerId: string;
  organizerName: string;
  creatorId?: string;
  creatorName?: string;
  professorId?: string;
  professorName?: string;
  professorEmail?: string;
  organizerCourse?: string;
  visibleToCourses: string[];
  visibleToDepartments: string[];
  visibleToAudienceTags?: string[];
  visibleToYears?: string[];
  visibleToSections?: string[];
  certificateMode?: 'app' | 'external';
  certificateTemplate?: CertificateTemplate;
  certificateTemplateConfig?: CertificateTemplateConfig;
  autoGenerateCertificates?: boolean;
  evaluationConfig?: EventEvaluationConfig;
  remoteAttendanceForm?: RemoteAttendanceFormConfig;
  venueName: string;
  venueAddress?: string;
  startDate: Date;
  endDate: Date;
  location: GeoPoint;
  allowedRadius: number;
  qrCodeData: string;
  status: 'upcoming' | 'live' | 'completed';
  coverImageUrl?: string;
  attendeeCount?: number;
  maxAttendees?: number;
  createdAt: Date;
  eventType?: EventCategory;
}

export type EventResponseStatus = 'going' | 'declined';

export interface EventResponse {
  id: string;
  eventId: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  status: EventResponseStatus;
  excuseNote?: string;
  excusePhotoUrl?: string;
  excuseSubmittedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface EvaluationResponse {
  question: string;
  answer: string;
}

export interface EventEvaluationSubmission {
  id: string;
  eventId: string;
  userId: string;
  userName: string;
  userEmail: string;
  targetType: EventEvaluationTargetType;
  targetId: string;
  targetName: string;
  responses: EvaluationResponse[];
  submittedAt: Date;
  updatedAt: Date;
}

export type AttendanceReviewStatus = 'pending' | 'approved' | 'rejected';
export type AttendanceType = 'on-site' | 'remote';
export type AttendanceSyncStatus = 'synced' | 'queued';

export interface Attendance {
  id: string;
  eventId: string;
  userId: string;
  userName: string;
  userEmail: string;
  type: AttendanceType;
  scannedAt: Date;
  userLocation?: GeoPoint;
  evaluationResponses?: EvaluationResponse[];
  photoProofUrl?: string;
  reviewStatus?: AttendanceReviewStatus;
  reviewedAt?: Date;
  reviewedBy?: string;
  reviewedByName?: string;
  isAnomaly: boolean;
  anomalyReason?: string;
  checkpointId?: string;
  checkpointName?: string;
  recordedByUid?: string;
  recordedByName?: string;
  attendanceSource?: 'self-scan';
  syncStatus?: AttendanceSyncStatus;
  deviceTimestamp?: Date;
  serverSyncedAt?: Date;
}

export interface Certificate {
  id: string;
  userId: string;
  userName: string;
  eventId: string;
  eventTitle: string;
  eventDate: Date;
  issuedAt: Date;
  pdfUrl: string;
  verificationCode: string;
  organizerName: string;
  issuedBy?: string;
}

export interface AnomalyReport {
  userId: string;
  userName: string;
  eventId: string;
  eventTitle: string;
  type: 'impossible_travel' | 'location_cluster' | 'historical_deviation';
  description: string;
  detectedAt: Date;
  severity: 'low' | 'medium' | 'high';
}

export interface FreeElectiveMasterListEntry {
  email: string;
  name: string;
  year: string;
  section: string;
}

export interface FreeElectiveMasterListConfig {
  entries: FreeElectiveMasterListEntry[];
  sections: string[];
  years: string[];
  fileName?: string;
  uploadedAt?: Date;
  uploadedBy?: string;
  uploadedByName?: string;
}

export interface CreatorRequest {
  requestCode: string;
  applicantUid?: string;
  fullName: string;
  email: string;
  organizationName: string;
  contactNumber: string;
  useCase: string;
  isProfessor?: boolean;
  requestStatus: CreatorRequestStatus;
  paymentStatus: CreatorPlanStatus;
  createdAt: Date;
  updatedAt: Date;
  reviewedAt?: Date;
  reviewedBy?: string;
  reviewedByName?: string;
  adminNotes?: string;
}

export type SupportMessageStatus = 'open' | 'resolved';

export interface SupportMessage {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  role?: UserRole | null;
  message: string;
  imageUrl?: string | null;
  appVersion?: string;
  platform?: string;
  status: SupportMessageStatus;
  createdAt: Date;
  updatedAt: Date;
  resolvedAt?: Date;
  resolvedBy?: string;
  resolvedByName?: string;
  adminNotes?: string;
}

export type AuthStackParamList = {
  UseMode: undefined;
  Login: undefined;
  SignUp: undefined;
  VerifyEmail: undefined;
  CreatorRequest: undefined;
  CreatorRequestStatus: undefined;
};

export type AttendeeTabParamList = {
  Dashboard: undefined;
  Events: undefined;
  Scan: undefined;
  RemoteSubmissions: undefined;
  Certificates: undefined;
  Profile: undefined;
};

export type AttendeeStackParamList = {
  AttendeeTabs: NavigatorScreenParams<AttendeeTabParamList> | undefined;
  EventDetails: { eventId: string };
  EventEvaluation: {
    eventId: string;
    targetType: EventEvaluationTargetType;
    targetId: string;
    targetName: string;
    scanVerified?: boolean;
  };
  QRScanner: {
    eventId: string;
    checkpointId?: string;
    scanPurpose?: 'attendance' | 'speakerEvaluation';
    evaluationTargetId?: string;
  };
  RemoteAttendance: { eventId: string; qrValue: string; checkpointId?: string };
  ProfileSettings: undefined;
  ProfileAccountDetails: undefined;
  ProfileAbout: undefined;
  ContactSupport: undefined;
};

export type OrganizerStackParamList = {
  OrganizerTabs: undefined;
  OrganizerDashboard: undefined;
  OrganizerEvents: undefined;
  CreateEvent: { eventId?: string } | undefined;
  OrganizerEventDetails: { eventId: string; redirectToDashboardOnBack?: boolean; returnToEventCenter?: boolean };
  CertificateTemplateEditor: { eventId: string };
  CertificateTemplateLandscapeEditor: { eventId: string };
  EventQr: { eventId: string; checkpointId?: string };
  AttendanceList: { eventId: string };
  Analytics: undefined;
  Admin: undefined;
  FreeElectiveStudents: undefined;
  ProfileSettings: undefined;
  ProfileAccountDetails: undefined;
  ProfileAbout: undefined;
  ContactSupport: undefined;
  SupportInbox: undefined;
};

export type OrganizerTabParamList = {
  Events: undefined;
  CreateEventTab: undefined;
  AnalyticsTab: undefined;
  PendingReviews: undefined;
  FreeElectiveStudents: undefined;
  Profile: undefined;
};

export type AdminStackParamList = {
  AdminOnboarding: undefined;
  AdminDashboard: undefined;
  AdminUsers: undefined;
  AdminCreatorRequests: undefined;
  AdminPasswordPolicy: undefined;
  AdminEventCenter: undefined;
  CertificateEditor: undefined;
  CreateEvent: { eventId?: string } | undefined;
  OrganizerEventDetails: { eventId: string; redirectToDashboardOnBack?: boolean; returnToEventCenter?: boolean };
  CertificateTemplateEditor: { eventId: string };
  CertificateTemplateLandscapeEditor: { eventId: string };
  EventQr: { eventId: string; checkpointId?: string };
  AttendanceList: { eventId: string };
  Analytics: undefined;
  FreeElectiveStudents: undefined;
  ProfileSettings: undefined;
  ProfileAccountDetails: undefined;
  ProfileAbout: undefined;
  ContactSupport: undefined;
  SupportInbox: undefined;
};
import type { NavigatorScreenParams } from '@react-navigation/native';
