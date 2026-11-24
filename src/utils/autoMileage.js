export function hasMileageValue(value) {
  return value !== null && value !== undefined && String(value).trim() !== ''
}

export function isValidStartingMileage(value) {
  return hasMileageValue(value) && Number.isFinite(Number(value)) && Number(value) >= 0
}
