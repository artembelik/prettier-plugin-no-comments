type PriceProps = { amount: number; currency: string };

/** Displays a price in the requested currency. */
export function Price({ amount, currency }: PriceProps) {
  // prettier-ignore
  const unit = <small  title="Currency">{/* keep */}{currency}</small>;

  // delete
  return (
    <span>
      {amount.toFixed(2)} {/* delete */}
      {unit}
    </span>
  );
}
