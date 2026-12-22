// @ts-check

// prettier-ignore
const guests = [ "Ada", /* keep */ "Lin" ];

/** Returns a greeting for each guest. */
export function greetings(names = guests) {
  /** delete */
  return names.map((name) => `Hello, ${name.trim()}!`);
}
