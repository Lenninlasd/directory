import { describe, expect, it } from 'vitest';
import { toPositionalSql } from '../../src/db/positionalSql.ts';

describe('toPositionalSql', () => {
  it('numbers the names in order of appearance, each as text', () => {
    expect(toPositionalSql('SELECT * FROM t WHERE a = :first AND b = :second', { second: '2', first: '1' })).toEqual({
      text: 'SELECT * FROM t WHERE a = $1::text AND b = $2::text',
      values: ['1', '2'],
    });
  });

  it('gives a repeated name the same number', () => {
    expect(toPositionalSql("SELECT :category = '' OR c = :category, :other", { category: 'x', other: 'y' })).toEqual({
      text: "SELECT $1::text = '' OR c = $1::text, $2::text",
      values: ['x', 'y'],
    });
  });

  it('tells apart two names when one starts with the other', () => {
    expect(toPositionalSql('SELECT :id, :idBusiness', { id: '1', idBusiness: '2' })).toEqual({
      text: 'SELECT $1::text, $2::text',
      values: ['1', '2'],
    });
  });

  it('leaves casts alone', () => {
    expect(toPositionalSql('SELECT id::text, CAST(:id AS uuid)', { id: '1' })).toEqual({
      text: 'SELECT id::text, CAST($1::text AS uuid)',
      values: ['1'],
    });
  });

  it('leaves string literals and quoted identifiers alone', () => {
    const sql = `SELECT to_char(at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "a:b", 'it''s :no', :yes`;

    expect(toPositionalSql(sql, { yes: '1' })).toEqual({ text: sql.replace(':yes', '$1::text'), values: ['1'] });
  });

  it('leaves comments alone', () => {
    const sql = "-- it's :no\nSELECT /* :no\n:no */ :yes -- :no";

    expect(toPositionalSql(sql, { yes: '1' })).toEqual({ text: sql.replace(':yes', '$1::text'), values: ['1'] });
  });

  it('returns a statement without parameters unchanged', () => {
    expect(toPositionalSql('SELECT name FROM schema_migrations', {})).toEqual({
      text: 'SELECT name FROM schema_migrations',
      values: [],
    });
  });

  it('keeps a value with special characters out of the statement', () => {
    expect(toPositionalSql('SELECT :text', { text: "$1 :text '; --" })).toEqual({
      text: 'SELECT $1::text',
      values: ["$1 :text '; --"],
    });
  });

  it('refuses a name without a value', () => {
    expect(() => toPositionalSql('SELECT :id, :missing', { id: '1' })).toThrow('SQL parameter :missing has no value');
    expect(() => toPositionalSql('SELECT :toString', {})).toThrow('SQL parameter :toString has no value');
  });

  it('refuses a value that the statement does not use, without quoting it', () => {
    const convert = () => toPositionalSql("SELECT ':unused'", { unused: 'private value' });

    expect(convert).toThrow('SQL parameter :unused is not in the statement');
    expect(convert).not.toThrow('private value');
  });
});
