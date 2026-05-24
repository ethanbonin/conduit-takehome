export type Cents = number & { readonly __brand: 'Cents' };

export const zeroCents: Cents = 0 as Cents;

export function toCents(usd: number): Cents {
  if (!Number.isFinite(usd)) {
    throw new RangeError(`toCents: expected finite number, got ${usd}`);
  }
  const cents = Math.round(usd * 100);
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`toCents: result ${cents} is not a safe integer`);
  }
  return (cents === 0 ? 0 : cents) as Cents;
}

export function fromCents(c: Cents): number {
  return (c as number) / 100;
}

export function addCents(a: Cents, b: Cents): Cents {
  const sum = (a as number) + (b as number);
  return (sum === 0 ? 0 : sum) as Cents;
}

export function subCents(a: Cents, b: Cents): Cents {
  const diff = (a as number) - (b as number);
  return (diff === 0 ? 0 : diff) as Cents;
}
