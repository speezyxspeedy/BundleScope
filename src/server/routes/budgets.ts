import { Router, type NextFunction, type Request, type Response } from 'express';
import { evaluateBudgets } from '../../core/budgets/evaluateBudgets.ts';
import type { BuildAnalysisReport } from '../../core/types/index.ts';
import { evaluateBudgetRequestSchema } from '../middleware/validation.ts';

const router = Router();

router.post('/budgets/evaluate', (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = evaluateBudgetRequestSchema.parse(req.body);
    const evaluation = evaluateBudgets(
      parsed.report as BuildAnalysisReport,
      parsed.budget,
    );
    res.json(evaluation);
  } catch (err) {
    next(err);
  }
});

export default router;
