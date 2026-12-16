/**
 * CCSS (Costa Rican Social Security) calculation utilities.
 * 
 * CCSS has two main components:
 * - SEM (Seguro de Enfermedad y Maternidad): Health insurance
 * - IVM (Invalidez, Vejez y Muerte): Pension/retirement insurance
 * 
 * Workers are classified into 5 contributive categories based on their income.
 * Each category has different rates for SEM and IVM.
 * 
 * All functions are pure (no side effects) and receive configuration as parameters
 * to make them testable and maintainable.
 */

import type { CcssConfig, CcssCategory, CcssResult, CcssTablesData, CcssTableRow } from '@/types/fiscal.types';

/**
 * Calculates the CCSS contribution category and amounts for a monthly reference income.
 *
 * The reference income is the average monthly income of the year (annual income / 12),
 * because the CCSS quota is paid every month even if you bill fewer months.
 *
 * Since 2026 the CCSS uses two minimum contribution bases (BMC):
 * - SEM (health) is charged on at least `baseMinimaContribucion`.
 * - IVM (pension) is charged on at least `baseMinimaIVM`.
 * Category 1 goes up to the SEM minimum base, so the category is chosen with that base.
 *
 * @param monthlyIncomeInColones - Monthly reference income in colones
 * @param ccssConfig - CCSS configuration from fiscal.config.json
 * @returns Complete CCSS calculation result with category, rates, and amounts
 *
 * @example
 * const result = getCat(1500000, fiscalConfig.ccss);
 * // Returns category 4 (₡1.492.370 – ₡2.238.554) with SEM and IVM amounts
 */
export function getCat(monthlyIncomeInColones: number, ccssConfig: CcssConfig): CcssResult {
  const referenceIncome = Math.max(0, monthlyIncomeInColones);

  // Each insurance has its own minimum base
  const semBase = Math.max(ccssConfig.baseMinimaContribucion, referenceIncome);
  const ivmBase = Math.max(ccssConfig.baseMinimaIVM ?? ccssConfig.baseMinimaContribucion, referenceIncome);

  // Category by income, never below the SEM minimum base (the top of category 1)
  const matchingCategory = ccssConfig.categorias.find(
    (category) => semBase <= (category.max ?? Infinity)
  );
  const contributionCategory = matchingCategory ?? ccssConfig.categorias[ccssConfig.categorias.length - 1];

  const semMonthlyAmount = contributionCategory.sem * semBase;
  const ivmMonthlyAmount = contributionCategory.ivm26 * ivmBase;

  return {
    category: contributionCategory,
    referenceIncome,
    effectiveIncome: semBase,
    ivmBase,
    totalRate: contributionCategory.ivm26 + contributionCategory.sem,
    semAmount: semMonthlyAmount,
    ivmAmount: ivmMonthlyAmount,
    totalAmount: semMonthlyAmount + ivmMonthlyAmount,
  };
}

/**
 * Builds the data structure for the CCSS tables modal.
 * 
 * The modal shows three tables:
 * 1. SEM table: Health insurance rates and amounts for all 5 categories
 * 2. IVM table: Pension rates and amounts for all 5 categories
 * 3. Summary table: Combined rates and total amounts for all 5 categories
 * 
 * Each table highlights the user's current category with "vos" (you) indicator.
 * 
 * @param ccssBase - The effective income used for CCSS calculation (at least BMC)
 * @param currentCategoryInfo - The user's current CCSS calculation result
 * @param ccssConfig - CCSS configuration from fiscal.config.json
 * @returns Data structure ready for rendering in the CCSS tables modal
 * 
 * @example
 * const tablesData = buildCcssTablesData(1500000, ccssResult, fiscalConfig.ccss);
 * // Returns { semRows, ivmRows, summaryRows, userCategory }
 */
export function buildCcssTablesData(
  ccssBase: number,
  currentCategoryInfo: CcssResult,
  ccssConfig: CcssConfig
): CcssTablesData {
  const userCategoryNumber = currentCategoryInfo.category.cat;

  // Build SEM (health insurance) table rows with affiliate/state/joint rates
  const semRows: CcssTableRow[] = ccssConfig.categorias.map((category) => {
    // Calculate the amount for this category using the user's effective income
    // This shows "what if you were in this category" for comparison
    const amount = category.sem * Math.max(ccssBase, ccssConfig.baseMinimaContribucion);
    
    return {
      category: `Cat ${category.cat}`,
      range: getCategoryRangeLabel(category, ccssConfig),
      rate: category.sem,
      stateRate: category.sem_est,
      jointRate: category.sem + category.sem_est,
      amount,
      isCurrentUser: category.cat === userCategoryNumber,
    };
  });

  // Build IVM (pension) table rows with affiliate/state/joint rates
  const ivmRows: CcssTableRow[] = ccssConfig.categorias.map((category) => {
    const amount = category.ivm26 * Math.max(ccssBase, ccssConfig.baseMinimaIVM ?? ccssConfig.baseMinimaContribucion);
    const stateRate = category.ivm_est + category.ivm_lpt;
    
    return {
      category: `Cat ${category.cat}`,
      range: getCategoryRangeLabel(category, ccssConfig),
      rate: category.ivm26,
      stateRate,
      jointRate: category.ivm26 + stateRate,
      amount,
      isCurrentUser: category.cat === userCategoryNumber,
    };
  });

  // Build summary table rows (combined SEM + IVM affiliate rates only)
  const summaryRows: CcssTableRow[] = ccssConfig.categorias.map((category) => {
    const combinedRate = category.sem + category.ivm26;
    const amount =
      category.sem * Math.max(ccssBase, ccssConfig.baseMinimaContribucion) +
      category.ivm26 * Math.max(ccssBase, ccssConfig.baseMinimaIVM ?? ccssConfig.baseMinimaContribucion);
    
    return {
      category: `Cat ${category.cat}`,
      range: getCategoryRangeLabel(category, ccssConfig),
      rate: combinedRate,
      amount,
      isCurrentUser: category.cat === userCategoryNumber,
    };
  });

  return {
    semRows,
    ivmRows,
    summaryRows,
    userCategory: userCategoryNumber,
    currentUserTotal: currentCategoryInfo.totalAmount,
    currentUserSem: currentCategoryInfo.semAmount,
    currentUserIvm: currentCategoryInfo.ivmAmount,
  };
}

/**
 * Gets the display label for a CCSS category's income range.
 * 
 * @param category - The CCSS category
 * @param ccssConfig - CCSS configuration (needed for BMC and formatting)
 * @returns Formatted range label like "₡346.790 – ₡746.185" or "más de ₡2.238.554"
 */
function getCategoryRangeLabel(category: CcssCategory, ccssConfig: CcssConfig): string {
  // Category 1: "hasta ₡346.789" (up to the max)
  if (category.cat === 1) {
    return `hasta ₡${formatCurrency(category.max ?? 0)}`;
  }
  
  // Category 5: "más de ₡2.238.554" (no upper limit)
  if (category.cat === 5 || category.max === null) {
    // Get the max of category 4 to show "more than X"
    const previousCategory = ccssConfig.categorias[category.cat - 2];
    return `más de ₡${formatCurrency(previousCategory.max ?? 0)}`;
  }
  
  // Categories 2-4: "₡X – ₡Y" (range)
  const previousCategory = ccssConfig.categorias[category.cat - 2];
  const rangeStart = (previousCategory.max ?? 0) + 1;
  const rangeEnd = category.max ?? 0;
  
  return `₡${formatCurrency(rangeStart)} – ₡${formatCurrency(rangeEnd)}`;
}

/**
 * Formats a number as currency with thousands separators (Costa Rican format).
 * Uses dots as thousands separators (e.g., 1.500.000).
 * 
 * @param amount - The amount to format
 * @returns Formatted string like "1.500.000"
 */
function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('es-CR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}
