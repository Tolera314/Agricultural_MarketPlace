/**
 * Cargo Weight Estimation Utility
 *
 * Maps common Ethiopian agricultural trading units to realistic metric weights (kg)
 * for accurate checkout capacity checks, dispatch filtering, and intercity quotations.
 */
const UNIT_WEIGHT_KG = {
    kg: 1,
    kilogram: 1,
    kilograms: 1,
    kilo: 1,
    kilos: 1,
    g: 0.001,
    gram: 0.001,
    grams: 0.001,
    quintal: 100,
    quintals: 100,
    qtl: 100,
    ton: 1000,
    tons: 1000,
    tonne: 1000,
    tonnes: 1000,
    mt: 1000,
    sack: 50,
    sacks: 50,
    bag: 50,
    bags: 50,
    crate: 20,
    crates: 20,
    basket: 20,
    baskets: 20,
    box: 15,
    boxes: 15,
    carton: 15,
    cartons: 15,
    bunch: 2,
    bunches: 2,
    bundle: 2,
    bundles: 2,
    liter: 1,
    liters: 1,
    litre: 1,
    litres: 1,
    l: 1,
    piece: 0.5,
    pieces: 0.5,
    pcs: 0.5,
};
/**
 * Estimates the weight of a single selling unit in kilograms.
 * Falls back to volume-based density approximation (550 kg/m^3) if a unit string is unmapped.
 */
export function estimateUnitWeightKg(unit, cargoVolumePerUnitM3) {
    const normalized = (unit || '').trim().toLowerCase();
    if (normalized && UNIT_WEIGHT_KG[normalized] !== undefined) {
        return UNIT_WEIGHT_KG[normalized];
    }
    if (typeof cargoVolumePerUnitM3 === 'number' && Number.isFinite(cargoVolumePerUnitM3) && cargoVolumePerUnitM3 > 0) {
        return Math.max(0.5, Number((cargoVolumePerUnitM3 * 550).toFixed(2)));
    }
    return 1;
}
/**
 * Estimates total line-item cargo weight in kilograms.
 */
export function estimateItemWeightKg(quantity, unit, cargoVolumePerUnitM3) {
    const safeQty = Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
    return Number((safeQty * estimateUnitWeightKg(unit, cargoVolumePerUnitM3)).toFixed(2));
}
//# sourceMappingURL=cargoWeight.js.map