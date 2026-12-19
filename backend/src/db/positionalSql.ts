export interface PositionalSql {
  text: string;
  values: string[];
}

/**
 * What can hold a colon that is not a parameter (string literals, quoted identifiers, comments, and `::` casts),
 * and last, a `:name` parameter.
 */
const SKIPPED_OR_NAME = /'(?:[^']|'')*'|"[^"]*"|--[^\n]*|\/\*[\s\S]*?\*\/|::|:([A-Za-z_]\w*)/g;

/**
 * Turns the named parameters (`:name`) of a statement into the numbered ones of PostgreSQL. Each one is cast to
 * text, so its type never depends on what PostgreSQL infers (move-database-to-neon design D-3). It throws when a
 * name has no value or a value has no name. The error names the parameter, never its value.
 */
export function toPositionalSql(sql: string, parameters: Record<string, string>): PositionalSql {
  const names: string[] = [];
  const values: string[] = [];

  const text = sql.replace(SKIPPED_OR_NAME, (match: string, name: string | undefined) => {
    if (name === undefined) {
      return match;
    }
    if (!names.includes(name)) {
      const value = Object.hasOwn(parameters, name) ? parameters[name] : undefined;
      if (value === undefined) {
        throw new Error(`SQL parameter :${name} has no value`);
      }
      names.push(name);
      values.push(value);
    }
    return `$${names.indexOf(name) + 1}::text`;
  });

  const unused = Object.keys(parameters).find((name) => !names.includes(name));
  if (unused !== undefined) {
    throw new Error(`SQL parameter :${unused} is not in the statement`);
  }
  return { text, values };
}
