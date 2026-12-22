/** Displays a visitor's name. */
export function Greeting({ name }) {
  // prettier-ignore
  const guest = <em  title="Guest">{/* keep */}Anonymous</em>;

  return (
    <p>
      {/* delete */}
      Hello, {name || guest}!
    </p>
  );
}
