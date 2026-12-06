import { asyncHandler } from '../../utils/asyncHandler.js';
import * as expenseService from './expense.service.js';

export const createExpense = asyncHandler(async (req, res) => {
  const expense = await expenseService.createExpense({
    tripId: req.params.tripId,
    userId: req.user.id,
    userRole: req.user.role,
    payload: req.body,
    requestId: req.requestId,
  });
  res.status(201).json({
    success: true,
    message: 'Expense recorded successfully.',
    data: { expense },
  });
});

export const listExpenses = asyncHandler(async (req, res) => {
  const result = await expenseService.listExpenses({
    tripId: req.params.tripId,
    userId: req.user.id,
    query: req.query,
  });
  res.status(200).json({
    success: true,
    data: result,
  });
});

export const getExpenseById = asyncHandler(async (req, res) => {
  const expense = await expenseService.getExpenseById({
    tripId: req.params.tripId,
    expenseId: req.params.expenseId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: { expense },
  });
});

export const updateExpense = asyncHandler(async (req, res) => {
  const expense = await expenseService.updateExpense({
    tripId: req.params.tripId,
    expenseId: req.params.expenseId,
    userId: req.user.id,
    userRole: req.user.role,
    payload: req.body,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Expense updated successfully.',
    data: { expense },
  });
});

export const voidExpense = asyncHandler(async (req, res) => {
  const expense = await expenseService.voidExpense({
    tripId: req.params.tripId,
    expenseId: req.params.expenseId,
    userId: req.user.id,
    userRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Expense voided.',
    data: { expense },
  });
});

export const uploadExpenseReceipt = asyncHandler(async (req, res) => {
  const expense = await expenseService.uploadExpenseReceipt({
    tripId: req.params.tripId,
    expenseId: req.params.expenseId,
    userId: req.user.id,
    userRole: req.user.role,
    file: req.file,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Receipt uploaded securely.',
    data: { expense },
  });
});

export const getExpenseReceipt = asyncHandler(async (req, res) => {
  const access = await expenseService.getExpenseReceiptAccess({
    tripId: req.params.tripId,
    expenseId: req.params.expenseId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: access,
  });
});

export const deleteExpenseReceipt = asyncHandler(async (req, res) => {
  const expense = await expenseService.deleteExpenseReceipt({
    tripId: req.params.tripId,
    expenseId: req.params.expenseId,
    userId: req.user.id,
    userRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Receipt removed.',
    data: { expense },
  });
});

export const getAuthoritativeBudget = asyncHandler(async (req, res) => {
  const budget = await expenseService.getAuthoritativeBudget({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: { budget, budgetSummary: budget },
  });
});

export const upsertAuthoritativeBudget = asyncHandler(async (req, res) => {
  const budget = await expenseService.upsertAuthoritativeBudget({
    tripId: req.params.tripId,
    userId: req.user.id,
    userRole: req.user.role,
    payload: req.body,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Trip budget updated.',
    data: { budget, budgetSummary: budget },
  });
});

export const getFinancialSummary = asyncHandler(async (req, res) => {
  const summary = await expenseService.getFinancialSummary({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: summary,
  });
});

export const getCategoryBreakdown = asyncHandler(async (req, res) => {
  const summary = await expenseService.getFinancialSummary({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: { categories: summary.categoryBreakdown, budget: summary.budget },
  });
});

export const getMemberBreakdown = asyncHandler(async (req, res) => {
  const summary = await expenseService.getFinancialSummary({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: { balancesByCurrency: summary.balancesByCurrency },
  });
});

export const getSpendingTimeline = asyncHandler(async (req, res) => {
  const summary = await expenseService.getFinancialSummary({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: { dailySpending: summary.dailySpending, totalByCurrency: summary.totalByCurrency },
  });
});

export const getSettlementSummary = asyncHandler(async (req, res) => {
  const summary = await expenseService.getFinancialSummary({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: { balancesByCurrency: summary.balancesByCurrency },
  });
});

export const recordSettlement = asyncHandler(async (req, res) => {
  const settlement = await expenseService.recordSettlement({
    tripId: req.params.tripId,
    userId: req.user.id,
    userRole: req.user.role,
    payload: req.body,
    requestId: req.requestId,
  });
  res.status(201).json({
    success: true,
    message: 'Settlement recorded.',
    data: { settlement },
  });
});

export const listSettlements = asyncHandler(async (req, res) => {
  const settlements = await expenseService.listSettlements({
    tripId: req.params.tripId,
    userId: req.user.id,
    query: req.query,
  });
  res.status(200).json({
    success: true,
    data: { settlements },
  });
});

export const getSettlementById = asyncHandler(async (req, res) => {
  const settlement = await expenseService.getSettlementById({
    tripId: req.params.tripId,
    settlementId: req.params.settlementId,
    userId: req.user.id,
  });
  res.status(200).json({
    success: true,
    data: { settlement },
  });
});

export const voidSettlement = asyncHandler(async (req, res) => {
  const settlement = await expenseService.voidSettlement({
    tripId: req.params.tripId,
    settlementId: req.params.settlementId,
    userId: req.user.id,
    userRole: req.user.role,
    requestId: req.requestId,
  });
  res.status(200).json({
    success: true,
    message: 'Settlement voided.',
    data: { settlement },
  });
});

export const exportExpensesCsv = asyncHandler(async (req, res) => {
  const { filename, csv } = await expenseService.exportExpensesCsv({
    tripId: req.params.tripId,
    userId: req.user.id,
  });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(csv);
});
