/**
 * Cargo Weight Estimation Utility
 *
 * Maps common Ethiopian agricultural trading units to realistic metric weights (kg)
 * for accurate checkout capacity checks, dispatch filtering, and intercity quotations.
 */
/**
 * Estimates the weight of a single selling unit in kilograms.
 * Falls back to volume-based density approximation (550 kg/m^3) if a unit string is unmapped.
 */
export declare function estimateUnitWeightKg(unit?: string | null, cargoVolumePerUnitM3?: number | null): number;
/**
 * Estimates total line-item cargo weight in kilograms.
 */
export declare function estimateItemWeightKg(quantity: number, unit?: string | null, cargoVolumePerUnitM3?: number | null): number;
//# sourceMappingURL=cargoWeight.d.ts.map