import type { Response } from 'express';
import type { CvFormat } from './cv.service.js';

const MIME: Record<CvFormat, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export function sendCvFile(
  res: Response,
  file: Uint8Array,
  format: CvFormat,
  name: string,
  inline: boolean,
) {
  res.setHeader('Content-Type', MIME[format]);
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${name}"`,
  );
  res.send(Buffer.from(file));
}
