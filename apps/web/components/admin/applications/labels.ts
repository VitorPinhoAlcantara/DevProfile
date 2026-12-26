import type { CvApplicationStatus } from '@devprofile/shared';

export const statusLabels: Record<CvApplicationStatus, string> = {
  DRAFT: 'Rascunho',
  SENT: 'Enviado',
  INTERVIEW: 'Entrevista',
  REJECTED: 'Recusado',
  APPROVED: 'Aprovado',
};
