type PriceProps = { amount: number; currency: string };

/** Displays a price in the requested currency. */
export function Price({ amount, currency }: PriceProps) {
  // prettier-ignore
  const unit = <small  title="Currency">{/* keep */}{currency}</small>;

  return (
    <span>
      {amount.toFixed(2)} {unit}
    </span>
  );
}
