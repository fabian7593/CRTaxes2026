/**
 * ISR (Income Tax) calculation utilities for Costa Rica.
 * 
 * Costa Rica uses a progressive tax system where income is taxed in brackets.
 * Each bracket has a rate, and only the income within that bracket is taxed at that rate.
 * 
 * Two calculation modes:
 * 1. Standard (solo regime): All income goes through the brackets normally
 * 2. Mixed regime: the salary uses the exempt bracket first; independent
 *    income keeps only the unused exempt part and then starts at 10%
 */

import type { ISRTramo, ISRResult, ISRTramoDetalle } from '@/types/fiscal.types';

/**
 * Calculates ISR (Income Tax) using progressive tax brackets.
 * This is the standard calculation for independent workers (persona física independiente).
 * 
 * The algorithm:
 * 1. Start with the first bracket (usually exempt)
 * 2. For each bracket, calculate how much income falls within it
 * 3. Apply the bracket's rate to that portion
 * 4. Continue until all income is allocated or we reach the last bracket
 * 
 * @param netIncome - Annual net income after deductions (in CRC)
 * @param brackets - ISR tax brackets from fiscal config
 * @returns ISR result with total tax and detailed breakdown by bracket
 */
export function calculateIncomeTax(
  netIncome: number,
  brackets: ISRTramo[]
): ISRResult {
  // If income is zero or negative, no tax is owed
  if (netIncome <= 0) {
    return {
      total: 0,
      detalles: brackets.map((bracket) => ({
        tramo: bracket,
        base: 0,
        impuesto: 0,
      })),
    };
  }

  let remainingIncome = netIncome;
  const details: ISRTramoDetalle[] = [];
  let totalTax = 0;

  // Process each bracket in order
  for (const bracket of brackets) {
    // Calculate the size of this bracket
    const bracketStart = bracket.desde;
    const bracketEnd = bracket.hasta ?? Infinity;
    const bracketSize = bracketEnd - bracketStart;

    // How much income falls into this bracket?
    // It's the minimum of: remaining income, or the bracket size
    const incomeInThisBracket = Math.min(remainingIncome, bracketSize);

    // Calculate tax for this bracket
    const taxForThisBracket = incomeInThisBracket * bracket.tasa;

    // Record the details for this bracket
    details.push({
      tramo: bracket,
      base: incomeInThisBracket,
      impuesto: taxForThisBracket,
    });

    // Accumulate total tax
    totalTax += taxForThisBracket;

    // Reduce remaining income
    remainingIncome -= incomeInThisBracket;

    // If no income remains, we're done (but still need to add empty brackets)
    if (remainingIncome <= 0) {
      // Add remaining brackets with zero values
      const currentIndex = brackets.indexOf(bracket);
      for (let i = currentIndex + 1; i < brackets.length; i++) {
        details.push({
          tramo: brackets[i],
          base: 0,
          impuesto: 0,
        });
      }
      break;
    }
  }

  return {
    total: totalTax,
    detalles: details,
  };
}

/**
 * Calculates ISR for mixed regime (persona física mixta).
 *
 * Ley 7092 art. 15 inciso c): a person can only have ONE exempt minimum.
 * When you earn a salary and also have independent income (D-101):
 * - The salary uses the exempt bracket first (through the monthly salary tax).
 * - The independent income keeps only the part of the exempt bracket the salary
 *   did not use. Everything else is taxed from the first colón at the first
 *   taxable rate (10%).
 * - The 15%, 20% and 25% brackets keep their normal thresholds. The salary is
 *   NOT stacked on top of the independent income.
 *
 * This matches the worked examples published by PwC and Grant Thornton
 * (El Financiero, Jan 2025). Ley 10.667 reformed art. 15 inciso c) for 2026,
 * so confirm the rule with an accountant before relying on it.
 *
 * Example (2026 brackets):
 * - Exempt bracket: ₡0 - ₡6,244,000
 * - Salary: ₡9,600,000/year (uses the whole exempt bracket)
 * - Independent income: ₡5,000,000
 * - Result: ₡5,000,000 × 10% = ₡500,000
 *
 * @param netIncome - Annual net income from independent work after deductions (in CRC)
 * @param annualSalary - Annual salary from employment (in CRC)
 * @param brackets - ISR tax brackets from fiscal config
 * @returns ISR result with total tax and detailed breakdown by bracket
 */
export function calculateMixedRegimeIncomeTax(
  netIncome: number,
  annualSalary: number,
  brackets: ISRTramo[]
): ISRResult {
  const [exemptBracket, firstTaxedBracket, ...higherBrackets] = brackets;

  // Without an exempt bracket followed by a taxed one there is nothing to adjust
  if (
    !exemptBracket ||
    !firstTaxedBracket ||
    exemptBracket.tasa !== 0 ||
    exemptBracket.hasta === null
  ) {
    return calculateIncomeTax(netIncome, brackets);
  }

  // Exempt amount the salary did not use (0 when the salary covers it all)
  const remainingExempt = Math.max(0, exemptBracket.hasta - Math.max(0, annualSalary));

  // Same brackets, but the first taxed rate starts where the unused exempt ends
  const adjustedBrackets: ISRTramo[] = [
    { ...exemptBracket, hasta: remainingExempt },
    { ...firstTaxedBracket, desde: remainingExempt },
    ...higherBrackets,
  ];

  return calculateIncomeTax(netIncome, adjustedBrackets);
}
