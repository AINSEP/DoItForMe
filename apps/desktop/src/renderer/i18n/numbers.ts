const currencies = new Set(Intl.supportedValuesOf('currency'));

export function displayValue(value: number, locale: string, unit?: string) {
  if (unit && currencies.has(unit)) return new Intl.NumberFormat(locale, { style: 'currency', currency: unit }).format(value);
  const number = new Intl.NumberFormat(locale).format(value);
  return unit ? number + ' ' + unit : number;
}
