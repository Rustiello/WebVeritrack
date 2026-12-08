import {
  collection,
  doc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';

import { db } from '../config/firebase';
import {
  EvaluationResponse,
  Event,
  EventEvaluationSubmission,
  EventEvaluationTargetType,
} from '../models/types';
import { sanitizePlainText } from '../utils/inputSecurity';

const convertDate = (value: any) =>
  value?.toDate?.() ?? (value ? new Date(value) : new Date());

const convertSubmission = (id: string, data: any): EventEvaluationSubmission => ({
  ...data,
  id,
  responses: Array.isArray(data.responses) ? data.responses : [],
  submittedAt: convertDate(data.submittedAt),
  updatedAt: convertDate(data.updatedAt),
});

const deduplicateSubmissions = (submissions: EventEvaluationSubmission[]) =>
  Array.from(
    submissions.reduce((unique, submission) => unique.set(submission.id, submission), new Map<string, EventEvaluationSubmission>()).values()
  );

export const LIKERT_AGREEMENT_OPTIONS = [
  '1 - Strongly Disagree',
  '2 - Disagree',
  '3 - Neutral',
  '4 - Agree',
  '5 - Strongly Agree',
] as const;

export const LIKERT_QUALITY_OPTIONS = [
  '1 - Poor',
  '2 - Fair',
  '3 - Satisfactory',
  '4 - Very Good',
  '5 - Excellent',
] as const;

export const DEFAULT_LIKERT_OPTIONS: string[] = [...LIKERT_AGREEMENT_OPTIONS];

export const SPEAKER_LIKERT_TEMPLATE_PROMPTS = [
  'The guest speaker demonstrated strong mastery and expertise in the topic.',
  'The guest speaker explained the concepts clearly and effectively.',
  'The guest speaker kept the audience engaged and addressed questions well.',
  'The session provided valuable and relevant takeaways.',
] as const;

export const getNormalizedLikertOptions = (options?: string[]): string[] => {
  const cleaned = Array.from(
    new Set((options ?? []).map((item) => item.trim()).filter(Boolean))
  );
  return cleaned.length >= 2 ? cleaned : [...DEFAULT_LIKERT_OPTIONS];
};

export const parseLikertScore = (answer: string): number | null => {
  const match = answer.trim().match(/^(\d+)(?:\s*[-–:.]|\s|$)/);
  if (!match) {
    return null;
  }

  const score = Number(match[1]);
  return Number.isFinite(score) && score >= 1 && score <= 10 ? score : null;
};

export const getEventEvaluationSubmissionId = (
  eventId: string,
  userId: string,
  targetType: EventEvaluationTargetType,
  targetId: string
) => `${eventId}_${userId}_${targetType}_${targetId}`;

export const saveEventEvaluationSubmission = async ({
  eventId,
  userId,
  userName,
  userEmail,
  targetType,
  targetId,
  targetName,
  responses,
}: Omit<EventEvaluationSubmission, 'id' | 'submittedAt' | 'updatedAt'>): Promise<string> => {
  const submissionId = getEventEvaluationSubmissionId(eventId, userId, targetType, targetId);
  const now = new Date();
  const sanitizedResponses: EvaluationResponse[] = responses.map((response) => ({
    question: sanitizePlainText(response.question, {
      fieldName: 'Evaluation question',
      minLength: 1,
      maxLength: 200,
      allowMultiline: true,
    }),
    answer: sanitizePlainText(response.answer || 'No response', {
      fieldName: 'Evaluation answer',
      minLength: 1,
      maxLength: 1000,
      allowMultiline: true,
    }),
  }));

  await setDoc(
    doc(db, 'eventEvaluations', submissionId),
    {
      eventId,
      userId,
      userName: sanitizePlainText(userName, { fieldName: 'Attendee name', minLength: 1, maxLength: 80 }),
      userEmail: sanitizePlainText(userEmail, { fieldName: 'Attendee email', minLength: 3, maxLength: 254 }),
      targetType,
      targetId: sanitizePlainText(targetId, { fieldName: 'Evaluation target ID', minLength: 1, maxLength: 120 }),
      targetName: sanitizePlainText(targetName, { fieldName: 'Evaluation target name', minLength: 1, maxLength: 120 }),
      responses: sanitizedResponses,
      submittedAt: Timestamp.fromDate(now),
      updatedAt: Timestamp.fromDate(now),
    },
    { merge: true }
  );

  return submissionId;
};

export const getEventEvaluationSubmissions = async (eventId: string): Promise<EventEvaluationSubmission[]> => {
  const q = query(collection(db, 'eventEvaluations'), where('eventId', '==', eventId));
  const snapshot = await getDocsFromServer(q).catch(() => getDocs(q));
  return deduplicateSubmissions(snapshot.docs.map((item) => convertSubmission(item.id, item.data())));
};

export const getUserEventEvaluationSubmissions = async (
  userId: string,
  eventId: string
): Promise<EventEvaluationSubmission[]> => {
  const q = query(
    collection(db, 'eventEvaluations'),
    where('userId', '==', userId),
    where('eventId', '==', eventId)
  );
  const snapshot = await getDocsFromServer(q).catch(() => getDocs(q));
  return deduplicateSubmissions(snapshot.docs.map((item) => convertSubmission(item.id, item.data())));
};

export type LikertDistributionBucket = {
  score: number;
  count: number;
  percentage: number;
};

export type EvaluationQuestionStatistic = {
  targetId: string;
  targetName: string;
  question: string;
  questionType: 'likert' | 'choice_or_text';
  responseCount: number;
  likertCount: number;
  mean: number | null;
  meanFormatted: string;
  stdDev: number | null;
  stdDevFormatted: string;
  min: number | null;
  max: number | null;
  interpretation: string;
  distribution: LikertDistributionBucket[];
  topAnswerSummary: string;
};

export type EvaluationFormStatistic = {
  targetId: string;
  targetName: string;
  submissionCount: number;
  likertCount: number;
  meanFormatted: string;
  interpretation: string;
};

export type EvaluationStatisticsReport = {
  totalSubmissions: number;
  uniqueRespondents: number;
  uniqueAttendeeCount: number;
  responseRatePercent: number | null;
  totalLikertRatings: number;
  overallLikertMean: number | null;
  overallLikertMeanFormatted: string;
  overallInterpretation: string;
  formSummaries: EvaluationFormStatistic[];
  questionStats: EvaluationQuestionStatistic[];
};

const getLikertVerbalInterpretation = (mean: number): string => {
  if (mean >= 4.5) return 'Very High (Strongly Agree / Excellent)';
  if (mean >= 3.5) return 'High (Agree / Very Good)';
  if (mean >= 2.5) return 'Moderate (Neutral / Satisfactory)';
  if (mean >= 1.5) return 'Low (Disagree / Fair)';
  return 'Very Low (Strongly Disagree / Poor)';
};

const formatCsvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;

/**
 * Computes descriptive evaluation statistics (means, standard deviations,
 * rating distributions, response rate, and per-speaker summaries).
 */
export const buildEvaluationStatisticsReport = ({
  event,
  evaluationSubmissions,
  uniqueAttendeeCount = 0,
}: {
  event: Pick<Event, 'evaluationConfig'> | null;
  evaluationSubmissions: EventEvaluationSubmission[];
  uniqueAttendeeCount?: number;
}): EvaluationStatisticsReport => {
  const uniqueRespondents = new Set(
    evaluationSubmissions.map((submission) => submission.userId).filter(Boolean)
  ).size;
  const responseRatePercent =
    uniqueAttendeeCount > 0
      ? Math.min(100, Math.round((uniqueRespondents / uniqueAttendeeCount) * 100))
      : null;

  const configuredQuestionTypes = new Map<string, 'text' | 'checkbox' | 'likert'>();
  (event?.evaluationConfig?.evaluationForms ?? []).forEach((form) => {
    form.questions.forEach((question) => {
      configuredQuestionTypes.set(`${form.id}__${question.prompt.trim().toLowerCase()}`, question.type);
    });
  });

  type QuestionAccumulator = {
    targetId: string;
    targetName: string;
    question: string;
    scores: number[];
    nonEmptyAnswers: string[];
    answerCounts: Map<string, number>;
  };

  type FormAccumulator = {
    targetId: string;
    targetName: string;
    submissionIds: Set<string>;
    scores: number[];
  };

  const questionMap = new Map<string, QuestionAccumulator>();
  const formMap = new Map<string, FormAccumulator>();
  const allLikertScores: number[] = [];

  evaluationSubmissions.forEach((submission) => {
    const formKey = submission.targetId || submission.targetName || 'evaluation';
    const formGroup = formMap.get(formKey) ?? {
      targetId: submission.targetId || formKey,
      targetName: submission.targetName || 'Evaluation',
      submissionIds: new Set<string>(),
      scores: [],
    };
    formGroup.submissionIds.add(submission.id);

    submission.responses.forEach((response) => {
      const prompt = (response.question || '').trim();
      if (!prompt) {
        return;
      }

      const qKey = `${formKey}__${prompt}`;
      const qGroup = questionMap.get(qKey) ?? {
        targetId: submission.targetId || formKey,
        targetName: submission.targetName || 'Evaluation',
        question: prompt,
        scores: [],
        nonEmptyAnswers: [],
        answerCounts: new Map<string, number>(),
      };

      const rawAnswer = (response.answer || '').trim();
      if (rawAnswer && rawAnswer.toLowerCase() !== 'no response') {
        qGroup.nonEmptyAnswers.push(rawAnswer);
        qGroup.answerCounts.set(rawAnswer, (qGroup.answerCounts.get(rawAnswer) ?? 0) + 1);
      }

      const score = parseLikertScore(rawAnswer);
      if (score !== null) {
        qGroup.scores.push(score);
        formGroup.scores.push(score);
        allLikertScores.push(score);
      }

      questionMap.set(qKey, qGroup);
    });

    formMap.set(formKey, formGroup);
  });

  const formSummaries: EvaluationFormStatistic[] = Array.from(formMap.values()).map((form) => {
    const mean = form.scores.length > 0
      ? form.scores.reduce((sum, val) => sum + val, 0) / form.scores.length
      : null;

    return {
      targetId: form.targetId,
      targetName: form.targetName,
      submissionCount: form.submissionIds.size,
      likertCount: form.scores.length,
      meanFormatted: mean !== null ? mean.toFixed(2) : 'N/A',
      interpretation: mean !== null ? getLikertVerbalInterpretation(mean) : 'Qualitative / Text',
    };
  });

  const questionStats: EvaluationQuestionStatistic[] = Array.from(questionMap.values()).map((group) => {
    const configuredType = configuredQuestionTypes.get(
      `${group.targetId}__${group.question.toLowerCase()}`
    );
    const isLikert = configuredType === 'likert' || group.scores.length > 0;
    const responseCount = group.nonEmptyAnswers.length;

    if (isLikert && group.scores.length > 0) {
      const count = group.scores.length;
      const mean = group.scores.reduce((sum, val) => sum + val, 0) / count;
      const variance = group.scores.reduce((sum, val) => sum + (val - mean) ** 2, 0) / count;
      const stdDev = Math.sqrt(variance);
      const min = Math.min(...group.scores);
      const max = Math.max(...group.scores);
      const distribution: LikertDistributionBucket[] = [5, 4, 3, 2, 1].map((score) => {
        const bucketCount = group.scores.filter((item) => item === score).length;
        return {
          score,
          count: bucketCount,
          percentage: Math.round((bucketCount / count) * 100),
        };
      });

      return {
        targetId: group.targetId,
        targetName: group.targetName,
        question: group.question,
        questionType: 'likert',
        responseCount,
        likertCount: count,
        mean,
        meanFormatted: mean.toFixed(2),
        stdDev,
        stdDevFormatted: stdDev.toFixed(2),
        min,
        max,
        interpretation: getLikertVerbalInterpretation(mean),
        distribution,
        topAnswerSummary: distribution
          .filter((bucket) => bucket.count > 0)
          .map((bucket) => `${bucket.score}: ${bucket.count} (${bucket.percentage}%)`)
          .join(' | '),
      };
    }

    const topChoices = Array.from(group.answerCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([answer, count]) => `${answer} (${count})`)
      .join(' | ');

    return {
      targetId: group.targetId,
      targetName: group.targetName,
      question: group.question,
      questionType: 'choice_or_text',
      responseCount,
      likertCount: 0,
      mean: null,
      meanFormatted: 'N/A',
      stdDev: null,
      stdDevFormatted: 'N/A',
      min: null,
      max: null,
      interpretation: 'Qualitative / Choice',
      distribution: [],
      topAnswerSummary: topChoices || 'No responses yet',
    };
  });

  const overallLikertMean =
    allLikertScores.length > 0
      ? allLikertScores.reduce((sum, val) => sum + val, 0) / allLikertScores.length
      : null;

  return {
    totalSubmissions: evaluationSubmissions.length,
    uniqueRespondents,
    uniqueAttendeeCount,
    responseRatePercent,
    totalLikertRatings: allLikertScores.length,
    overallLikertMean,
    overallLikertMeanFormatted: overallLikertMean !== null ? overallLikertMean.toFixed(2) : 'N/A',
    overallInterpretation:
      overallLikertMean !== null
        ? getLikertVerbalInterpretation(overallLikertMean)
        : 'No Likert ratings submitted yet',
    formSummaries,
    questionStats,
  };
};

/**
 * Generates an Excel-friendly CSV statistical summary report (overview,
 * per-speaker/form averages, and per-question Likert distributions).
 */
export const buildEvaluationStatisticsCsv = ({
  event,
  evaluationSubmissions,
  uniqueAttendeeCount = 0,
}: {
  event: Pick<Event, 'id' | 'title' | 'evaluationConfig'>;
  evaluationSubmissions: EventEvaluationSubmission[];
  uniqueAttendeeCount?: number;
}) => {
  const report = buildEvaluationStatisticsReport({
    event,
    evaluationSubmissions,
    uniqueAttendeeCount,
  });

  const lines: string[] = [];
  lines.push(['Section', 'Metric / Question', 'Details / Type', 'Count / Responses', 'Mean Score', 'Std Dev', 'Min', 'Max', 'Verbal Interpretation', 'Rating 5', 'Rating 4', 'Rating 3', 'Rating 2', 'Rating 1', 'Distribution / Top Responses'].map(formatCsvCell).join(','));

  lines.push(['Event Summary', 'Event Title', event.title, '', '', '', '', '', '', '', '', '', '', '', ''].map(formatCsvCell).join(','));
  lines.push(['Event Summary', 'Total Evaluation Submissions', 'All forms combined', report.totalSubmissions, '', '', '', '', '', '', '', '', '', '', ''].map(formatCsvCell).join(','));
  lines.push(['Event Summary', 'Unique Respondents', 'Distinct attendees', report.uniqueRespondents, '', '', '', '', '', '', '', '', '', '', ''].map(formatCsvCell).join(','));
  lines.push([
    'Event Summary',
    'Attendance Response Rate',
    report.uniqueAttendeeCount > 0 ? `${report.uniqueRespondents} / ${report.uniqueAttendeeCount} attendees` : 'Attendance count unavailable',
    report.responseRatePercent !== null ? `${report.responseRatePercent}%` : 'N/A',
    '', '', '', '', '', '', '', '', '', '', '',
  ].map(formatCsvCell).join(','));
  lines.push([
    'Event Summary',
    'Overall Likert Rating',
    `${report.totalLikertRatings} total ratings`,
    report.totalLikertRatings,
    report.overallLikertMeanFormatted,
    '',
    '',
    '',
    report.overallInterpretation,
    '', '', '', '', '', '',
  ].map(formatCsvCell).join(','));

  report.formSummaries.forEach((form) => {
    lines.push([
      'Evaluation Form Summary',
      form.targetName,
      'Form / Speaker Average',
      form.submissionCount,
      form.meanFormatted,
      '',
      '',
      '',
      form.interpretation,
      '', '', '', '', '', '',
    ].map(formatCsvCell).join(','));
  });

  report.questionStats.forEach((stat) => {
    const bucketText = (score: number) => {
      const bucket = stat.distribution.find((item) => item.score === score);
      return bucket ? `${bucket.count} (${bucket.percentage}%)` : '';
    };

    lines.push([
      stat.targetName,
      stat.question,
      stat.questionType === 'likert' ? 'Likert Scale' : 'Text / Choice',
      stat.responseCount,
      stat.meanFormatted,
      stat.stdDevFormatted,
      stat.min ?? '',
      stat.max ?? '',
      stat.interpretation,
      stat.questionType === 'likert' ? bucketText(5) : '',
      stat.questionType === 'likert' ? bucketText(4) : '',
      stat.questionType === 'likert' ? bucketText(3) : '',
      stat.questionType === 'likert' ? bucketText(2) : '',
      stat.questionType === 'likert' ? bucketText(1) : '',
      stat.topAnswerSummary,
    ].map(formatCsvCell).join(','));
  });

  const summaryLines = [
    `Total Submissions: ${report.totalSubmissions} (${report.uniqueRespondents} unique respondents)`,
    ...(report.responseRatePercent !== null
      ? [`Evaluation Response Rate: ${report.responseRatePercent}% (${report.uniqueRespondents}/${report.uniqueAttendeeCount} attendees)`]
      : []),
    ...(report.overallLikertMean !== null
      ? [`Overall Mean Rating: ${report.overallLikertMeanFormatted} / 5.00 - ${report.overallInterpretation}`]
      : []),
    ...report.formSummaries
      .filter((form) => form.meanFormatted !== 'N/A')
      .map((form) => `${form.targetName}: ${form.meanFormatted} / 5.00 (${form.submissionCount} responses)`),
  ];

  return {
    fileName: `veritrack-evaluation-statistics-${event.id}.csv`,
    csv: '\ufeff' + lines.join('\n'),
    report,
    summaryLines,
  };
};

export const subscribeToUserEventEvaluationSubmissions = (
  userId: string,
  eventId: string,
  onUpdate: (submissions: EventEvaluationSubmission[]) => void
): (() => void) => {
  const q = query(
    collection(db, 'eventEvaluations'),
    where('userId', '==', userId),
    where('eventId', '==', eventId)
  );

  return onSnapshot(q, (snapshot) => {
    onUpdate(deduplicateSubmissions(snapshot.docs.map((item) => convertSubmission(item.id, item.data()))));
  });
};
