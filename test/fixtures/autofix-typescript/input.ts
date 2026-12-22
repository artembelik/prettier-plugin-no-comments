type Row = { id: number; selected: boolean };

// prettier-ignore
const defaultIds: number[] = [ 1, /* keep */ 2 ];

/**
 * Marks rows selected by ID.
 *
 * @example
 * ```ts
 * selectRows(rows, [1, 3]);
 * ```
 */
export function selectRows(rows: Row[], ids = defaultIds): Row[] {
  // delete
  return rows.map((row) => ({ ...row, selected: ids.includes(row.id) }));
}
