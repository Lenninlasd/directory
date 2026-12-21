import { describe, expect, it, vi } from 'vitest';
import { DatabaseError } from '../../src/db/database.ts';
import {
  setStoreName,
  type SetStoreNameDependencies,
  type StoreNameBusiness,
  type StoreNameDatabase,
} from '../../scripts/set-store-name.ts';

// business-catalog spec, "Store name" and "Store name command"; add-store-slugs design D-2 and D-4. Invented
// businesses only, a fake database per environment, and no call to AWS.

const PLACE_ID = 'EXAMPLE_PLACE_ID_1';
const BUSINESS_ID = '0b9f6c1e-6d0a-4c43-9f43-3a6c1d2e8a10';
const HOLDER_ID = '7c1d0f35-2b8e-4e57-a1a4-5f0e3b9c6d22';

/** Values the command must never print: it prints only business names and store names. */
const NEVER_PRINTED = [PLACE_ID, BUSINESS_ID, HOLDER_ID];

interface FakeOptions {
  business?: Partial<StoreNameBusiness> | null;
  holder?: { id: string; name: string } | null;
  writeResult?: boolean;
  writeError?: Error;
  answer?: string;
}

function setup(options: FakeOptions = {}) {
  const business: StoreNameBusiness | null =
    options.business === null
      ? null
      : { id: BUSINESS_ID, name: 'Panadería Ejemplo', storeName: null, hasCatalog: true, ...options.business };
  const database = {
    findBusiness: vi.fn<StoreNameDatabase['findBusiness']>(async (placeId) => (placeId === PLACE_ID ? business : null)),
    findHolder: vi.fn<StoreNameDatabase['findHolder']>(async () => options.holder ?? null),
    write: vi.fn<StoreNameDatabase['write']>(async () => {
      if (options.writeError) {
        throw options.writeError;
      }
      return options.writeResult ?? true;
    }),
    remove: vi.fn<StoreNameDatabase['remove']>(async () => options.writeResult ?? true),
  };
  const lines: string[] = [];
  const errors: string[] = [];
  const dependencies: SetStoreNameDependencies = {
    connect: vi.fn(async () => database),
    askConfirmation: vi.fn(async () => options.answer ?? 'prod'),
    log: (line) => lines.push(line),
    logError: (line) => errors.push(line),
  };
  const printed = () => [...lines, ...errors].join('\n');
  const run = async (...args: string[]) => {
    const code = await setStoreName(args, dependencies);
    for (const value of NEVER_PRINTED) {
      expect(printed()).not.toContain(value);
    }
    return code;
  };
  const wroteNothing = () => {
    expect(database.write).not.toHaveBeenCalled();
    expect(database.remove).not.toHaveBeenCalled();
  };
  return { database, dependencies, lines, errors, printed, run, wroteNothing };
}

describe('setStoreName, refused input (scenario "Refused input")', () => {
  it.each([
    ['no arguments', []],
    ['an environment other than dev or prod', ['staging', PLACE_ID, 'pan_ejemplo']],
    ['no place id', ['dev']],
    ['no name and no --remove', ['dev', PLACE_ID]],
    ['a name and --remove together', ['dev', PLACE_ID, 'pan_ejemplo', '--remove']],
    ['a value too many', ['dev', PLACE_ID, 'pan_ejemplo', 'otro']],
    ['an unknown option', ['dev', PLACE_ID, 'pan_ejemplo', '--force']],
    ['a blank place id', ['dev', '  ', 'pan_ejemplo']],
  ])('prints the usage for %s, reads nothing, and exits with 1', async (_case, args) => {
    const { run, errors, dependencies, wroteNothing } = setup();

    expect(await run(...args)).toBe(1);

    expect(errors.join('\n')).toContain('Usage: node backend/scripts/set-store-name.ts');
    expect(dependencies.connect).not.toHaveBeenCalled();
    wroteNothing();
  });

  it.each(['café', 'coffe-cake', '.coffe', 'coffe..cake', 'a'.repeat(31), 'coffe cake'])(
    'refuses the name %s with the rules, before reading the database',
    async (name) => {
      const { run, errors, dependencies, wroteNothing } = setup();

      expect(await run('dev', PLACE_ID, name)).toBe(1);

      expect(errors.join('\n')).toMatch(/not a valid store name.*1 to 30/s);
      expect(dependencies.connect).not.toHaveBeenCalled();
      wroteNothing();
    },
  );

  it('refuses a place id no active business of that environment has', async () => {
    const { run, errors, wroteNothing } = setup({ business: null });

    expect(await run('prod', PLACE_ID, 'pan_ejemplo', '--apply')).toBe(1);

    expect(errors.join('\n')).toContain('no active business of prod has that place id');
    wroteNothing();
  });
});

describe('setStoreName, dry run (scenario "Dry run")', () => {
  it.each(['dev', 'prod'])('in %s prints the business, the names, and the catalog, and writes nothing', async (environment) => {
    const { run, lines, dependencies, wroteNothing } = setup();

    expect(await run(environment, PLACE_ID, 'Pan_Ejemplo')).toBe(0);

    expect(dependencies.connect).toHaveBeenCalledWith(environment);
    expect(lines).toEqual([
      'Business: Panadería Ejemplo',
      'Current store name: none',
      'New store name: pan_ejemplo',
      'Published catalog: yes',
      'Dry run: nothing was written. Run again with --apply to write it.',
    ]);
    expect(dependencies.askConfirmation).not.toHaveBeenCalled();
    wroteNothing();
  });
});

describe('setStoreName, setting a name (scenario "Setting a name")', () => {
  it('writes the name in small letters in dev without asking', async () => {
    const { run, lines, database, dependencies } = setup();

    expect(await run('dev', PLACE_ID, 'Pan_Ejemplo', '--apply')).toBe(0);

    expect(database.write).toHaveBeenCalledWith(BUSINESS_ID, 'pan_ejemplo');
    expect(dependencies.askConfirmation).not.toHaveBeenCalled();
    expect(lines.at(-1)).toBe('Done: the store name of Panadería Ejemplo is pan_ejemplo, so its store page is at /store/pan_ejemplo.');
  });

  it("asks to type 'prod' before writing in prod", async () => {
    const { run, database, dependencies } = setup({ answer: ' prod ' });

    expect(await run('prod', PLACE_ID, 'pan_ejemplo', '--apply')).toBe(0);

    expect(dependencies.askConfirmation).toHaveBeenCalledWith(
      "Setting the store name in prod. Type 'prod' to continue: ",
    );
    expect(database.write).toHaveBeenCalledWith(BUSINESS_ID, 'pan_ejemplo');
  });
});

describe('setStoreName, changing a name (scenario "Changing a name")', () => {
  it('says in the dry run that the old address will stop working', async () => {
    const { run, lines, wroteNothing } = setup({ business: { storeName: 'pan_viejo' } });

    expect(await run('dev', PLACE_ID, 'pan_nuevo')).toBe(0);

    expect(lines).toContain('Current store name: pan_viejo');
    expect(lines).toContain('Warning: the address /store/pan_viejo will stop working.');
    wroteNothing();
  });

  it('says it again when it writes the new name', async () => {
    const { run, lines, database } = setup({ business: { storeName: 'pan_viejo' } });

    expect(await run('dev', PLACE_ID, 'pan_nuevo', '--apply')).toBe(0);

    expect(database.write).toHaveBeenCalledWith(BUSINESS_ID, 'pan_nuevo');
    expect(lines.filter((line) => line.includes('/store/pan_viejo will stop working'))).toHaveLength(1);
    expect(lines.at(-1)).toContain('/store/pan_nuevo');
  });
});

describe('setStoreName, removing a name (scenario "Removing a name")', () => {
  it('removes the name and says the address with the id is the store address again', async () => {
    const { run, lines, database } = setup({ business: { storeName: 'pan_viejo' } });

    expect(await run('dev', PLACE_ID, '--remove', '--apply')).toBe(0);

    expect(database.remove).toHaveBeenCalledWith(BUSINESS_ID);
    expect(database.write).not.toHaveBeenCalled();
    expect(lines).toContain('New store name: none');
    expect(lines).toContain('Warning: the address /store/pan_viejo will stop working.');
    expect(lines.at(-1)).toBe(
      'Done: Panadería Ejemplo has no store name, so its store page is at the address with its id again.',
    );
  });

  it('writes nothing when the business has no name to remove', async () => {
    const { run, lines, wroteNothing } = setup();

    expect(await run('dev', PLACE_ID, '--remove', '--apply')).toBe(0);

    expect(lines.at(-1)).toBe('Panadería Ejemplo has no store name already. Nothing was written.');
    wroteNothing();
  });
});

describe('setStoreName, a name already in use (scenario "A name already in use")', () => {
  it.each([[[]], [['--apply']]])('refuses before writing anything, naming that business %#', async (extra) => {
    const { run, errors, database, dependencies, wroteNothing } = setup({
      holder: { id: HOLDER_ID, name: 'Otra Panadería' },
    });

    expect(await run('prod', PLACE_ID, 'pan_ejemplo', ...extra)).toBe(1);

    expect(database.findHolder).toHaveBeenCalledWith('pan_ejemplo');
    expect(errors.join('\n')).toBe(
      'Refused: the store name pan_ejemplo belongs to Otra Panadería. Nothing was written.',
    );
    expect(dependencies.askConfirmation).not.toHaveBeenCalled();
    wroteNothing();
  });

  it('refuses when another business takes the name between the check and the write', async () => {
    const taken = new DatabaseError(Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' }));
    const { run, errors } = setup({ writeError: taken });

    expect(await run('dev', PLACE_ID, 'pan_ejemplo', '--apply')).toBe(1);

    expect(errors.join('\n')).toBe(
      'Refused: another business took the store name pan_ejemplo just now. Nothing was written.',
    );
  });
});

describe('setStoreName, setting the name it already has (scenario "Setting the name it already has")', () => {
  it('says so and writes nothing, also when written with capital letters', async () => {
    const { run, lines, dependencies, wroteNothing } = setup({ business: { storeName: 'pan_ejemplo' } });

    expect(await run('prod', PLACE_ID, 'Pan_Ejemplo', '--apply')).toBe(0);

    expect(lines.at(-1)).toBe('Panadería Ejemplo already has the store name pan_ejemplo. Nothing was written.');
    expect(dependencies.askConfirmation).not.toHaveBeenCalled();
    wroteNothing();
  });
});

describe('setStoreName, a business without a catalog (scenario "A business without a catalog")', () => {
  it('still sets the name, and says the store page appears once a catalog is published', async () => {
    const { run, lines, database } = setup({ business: { hasCatalog: false } });

    expect(await run('dev', PLACE_ID, 'pan_ejemplo', '--apply')).toBe(0);

    expect(lines).toContain('Published catalog: no');
    expect(lines).toContain(
      'Panadería Ejemplo has no published catalog: its store page appears once a catalog is published.',
    );
    expect(database.write).toHaveBeenCalledWith(BUSINESS_ID, 'pan_ejemplo');
  });
});

describe('setStoreName, confirmation not given (scenario "Confirmation not given")', () => {
  it.each(['', 'no', 'Prod', 'dev'])('stops when the person types "%s", and prod does not change', async (answer) => {
    const { run, lines, wroteNothing } = setup({ answer });

    expect(await run('prod', PLACE_ID, 'pan_ejemplo', '--apply')).toBe(1);

    expect(lines.at(-1)).toBe('Stopped. prod was not changed.');
    wroteNothing();
  });
});

describe('setStoreName, failures', () => {
  it('reports a business deactivated before the write', async () => {
    const { run, errors } = setup({ writeResult: false });

    expect(await run('dev', PLACE_ID, 'pan_ejemplo', '--apply')).toBe(1);

    expect(errors.join('\n')).toBe('Refused: the business is no longer active in dev. Nothing was written.');
  });

  it('prints only the code of another database error, whose message can quote a row', async () => {
    const failure = new DatabaseError(Object.assign(new Error('failing row contains (Secreto inventado)'), { code: '23514' }));
    const { run, printed } = setup({ writeError: failure });

    expect(await run('dev', PLACE_ID, 'pan_ejemplo', '--apply')).toBe(1);

    expect(printed()).toContain('The store name could not be written. (DatabaseError 23514)');
    expect(printed()).not.toContain('Secreto inventado');
  });
});
