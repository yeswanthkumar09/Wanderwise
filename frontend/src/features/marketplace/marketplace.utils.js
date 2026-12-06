/**
 * Extracts normalized numeric group capacity bounds when present without inventing missing values.
 */
export function getEffectiveGroupBounds(groupCapacity = null, packageGroupSize = null) {
  const rawMin = packageGroupSize?.min ?? groupCapacity?.min;
  const rawMax = packageGroupSize?.max ?? groupCapacity?.max;
  const min =
    typeof rawMin === 'number' && Number.isFinite(rawMin) && rawMin > 0 ? rawMin : null;
  const max =
    typeof rawMax === 'number' && Number.isFinite(rawMax) && rawMax > 0 ? rawMax : null;
  return { min, max };
}

/**
 * Formats package/listing capacity cleanly without displaying infinity symbols or fabricated ranges.
 */
export function formatGroupCapacity(
  groupCapacity = null,
  packageGroupSize = null,
  { fallbackText = null } = {}
) {
  const { min, max } = getEffectiveGroupBounds(groupCapacity, packageGroupSize);

  if (min !== null && max !== null) {
    if (min === max) {
      return `${min} ${min === 1 ? 'traveler' : 'travelers'}`;
    }
    return `${min}–${max} travelers`;
  }
  if (min !== null) {
    return `Minimum ${min} ${min === 1 ? 'traveler' : 'travelers'} (provider has not specified a maximum)`;
  }
  if (max !== null) {
    return `Up to ${max} ${max === 1 ? 'traveler' : 'travelers'}`;
  }
  return fallbackText;
}
