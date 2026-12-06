import { Router } from 'express';
import { validateRequest } from '../../middleware/validate.middleware.js';
import { handleExpenseReceiptUpload } from '../../services/media.service.js';
import * as expenseController from './expense.controller.js';
import {
  createExpenseValidation,
  listExpensesQueryValidation,
  listSettlementsQueryValidation,
  recordSettlementValidation,
  tripExpenseParamValidation,
  tripIdOnlyParamValidation,
  tripSettlementParamValidation,
  updateExpenseValidation,
  upsertBudgetValidation,
} from './expense.validation.js';

export function createExpenseRouter() {
  const router = Router({ mergeParams: true });

  // Financial summaries & CSV export (must precede /:expenseId)
  router.get(
    '/expenses/summary',
    validateRequest(tripIdOnlyParamValidation),
    expenseController.getFinancialSummary
  );
  router.get(
    '/expenses/category-breakdown',
    validateRequest(tripIdOnlyParamValidation),
    expenseController.getCategoryBreakdown
  );
  router.get(
    '/expenses/member-breakdown',
    validateRequest(tripIdOnlyParamValidation),
    expenseController.getMemberBreakdown
  );
  router.get(
    '/expenses/timeline',
    validateRequest(tripIdOnlyParamValidation),
    expenseController.getSpendingTimeline
  );
  router.get(
    '/expenses/export',
    validateRequest(tripIdOnlyParamValidation),
    expenseController.exportExpensesCsv
  );

  // Settlements (must precede /expenses/:expenseId)
  router.get(
    '/expenses/settlements/summary',
    validateRequest(tripIdOnlyParamValidation),
    expenseController.getSettlementSummary
  );
  router.get(
    '/expenses/settlements',
    validateRequest(listSettlementsQueryValidation),
    expenseController.listSettlements
  );
  router.post(
    '/expenses/settlements',
    validateRequest(recordSettlementValidation),
    expenseController.recordSettlement
  );
  router.get(
    '/expenses/settlements/:settlementId',
    validateRequest(tripSettlementParamValidation),
    expenseController.getSettlementById
  );
  router.post(
    '/expenses/settlements/:settlementId/void',
    validateRequest(tripSettlementParamValidation),
    expenseController.voidSettlement
  );

  // Expense CRUD & receipts
  router.post(
    '/expenses',
    validateRequest(createExpenseValidation),
    expenseController.createExpense
  );
  router.get(
    '/expenses',
    validateRequest(listExpensesQueryValidation),
    expenseController.listExpenses
  );
  router.get(
    '/expenses/:expenseId',
    validateRequest(tripExpenseParamValidation),
    expenseController.getExpenseById
  );
  router.patch(
    '/expenses/:expenseId',
    validateRequest(updateExpenseValidation),
    expenseController.updateExpense
  );
  router.delete(
    '/expenses/:expenseId',
    validateRequest(tripExpenseParamValidation),
    expenseController.voidExpense
  );
  router.post(
    '/expenses/:expenseId/receipt',
    validateRequest(tripExpenseParamValidation),
    handleExpenseReceiptUpload,
    expenseController.uploadExpenseReceipt
  );
  router.get(
    '/expenses/:expenseId/receipt',
    validateRequest(tripExpenseParamValidation),
    expenseController.getExpenseReceipt
  );
  router.delete(
    '/expenses/:expenseId/receipt',
    validateRequest(tripExpenseParamValidation),
    expenseController.deleteExpenseReceipt
  );

  // Authoritative TripBudget PUT endpoint (GET & PATCH remain compatible in trip.routes.js)
  router.put(
    '/budget',
    validateRequest(upsertBudgetValidation),
    expenseController.upsertAuthoritativeBudget
  );

  return router;
}
