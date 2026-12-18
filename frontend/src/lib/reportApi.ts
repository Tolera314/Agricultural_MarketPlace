'use client';

import { requestApi } from './apiClient';

export type ReportTargetType = 'FARMER' | 'DELIVERY_WORKER' | 'POST' | 'COMMENT';

export type ReportReasonCategory =
  | 'FRAUD_OR_SUSPICIOUS'
  | 'MISLEADING_INFO'
  | 'UNPROFESSIONAL_BEHAVIOR'
  | 'HARASSMENT_OR_ABUSE'
  | 'FAKE_PRODUCE'
  | 'DELIVERY_MISCONDUCT'
  | 'INAPPROPRIATE_CONTENT'
  | 'OTHER';

export const REPORT_REASON_OPTIONS: Array<{
  value: ReportReasonCategory;
  label: string;
  description: string;
}> = [
  {
    value: 'FRAUD_OR_SUSPICIOUS',
    label: 'Fraud or suspicious activity',
    description: 'Payment scams, impersonation, or deceptive marketplace activity.',
  },
  {
    value: 'FAKE_PRODUCE',
    label: 'Fake or misleading agricultural products',
    description: 'Misrepresented crops, spoilt goods passed off as fresh, or false quantities.',
  },
  {
    value: 'DELIVERY_MISCONDUCT',
    label: 'Delivery misconduct',
    description: 'Damaged handling, route tampering, non-delivery, or unverified handoff.',
  },
  {
    value: 'MISLEADING_INFO',
    label: 'Misleading information',
    description: 'False location, pricing claims, or inaccurate farm/listing details.',
  },
  {
    value: 'UNPROFESSIONAL_BEHAVIOR',
    label: 'Unprofessional behavior',
    description: 'Rude, uncooperative, or unsafe conduct during pickup or delivery.',
  },
  {
    value: 'HARASSMENT_OR_ABUSE',
    label: 'Harassment or abusive communication',
    description: 'Threats, hate speech, or abusive messages.',
  },
  {
    value: 'INAPPROPRIATE_CONTENT',
    label: 'Inappropriate content',
    description: 'Spam, off-topic content, or unsafe imagery in posts or comments.',
  },
  {
    value: 'OTHER',
    label: 'Other',
    description: 'Another safety or policy concern requiring administrator review.',
  },
];

export const reportApi = {
  submitReport(payload: {
    targetType: ReportTargetType;
    targetId?: string;
    reportedUserId?: string;
    reportedPostId?: string;
    reportedCommentId?: string;
    relatedOrderId?: string;
    reasonCategory: ReportReasonCategory;
    description?: string | null;
  }): Promise<any> {
    return requestApi('/api/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getMyReports(): Promise<any[]> {
    return requestApi('/api/reports/my');
  },
};
