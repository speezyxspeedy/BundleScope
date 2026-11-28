import { Router, type NextFunction, type Request, type Response } from 'express';
import { compareBuilds } from '../../core/comparison/compareBuilds.ts';
import { generateMarkdownReport } from '../../core/reports/markdownReport.ts';
import type { BuildAnalysisReport, BuildComparisonReport } from '../../core/types/index.ts';
import {
  compareRequestSchema,
  markdownReportRequestSchema,
} from '../middleware/validation.ts';

const router = Router();

router.post('/compare', (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = compareRequestSchema.parse(req.body);
    const comparison = compareBuilds(
      parsed.baseline as BuildAnalysisReport,
      parsed.current as BuildAnalysisReport,
    );
    res.json(comparison);
  } catch (err) {
    next(err);
  }
});

router.post('/reports/markdown', (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = markdownReportRequestSchema.parse(req.body);
    const markdown = generateMarkdownReport(
      parsed.report as BuildAnalysisReport,
      parsed.comparison as BuildComparisonReport | undefined,
    );
    res.json({ markdown });
  } catch (err) {
    next(err);
  }
});

export default router;
