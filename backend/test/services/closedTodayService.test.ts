import { describe, expect, it, vi } from 'vitest';
import { saveBusinessClosedToday, type UpdateClosedOn } from '../../src/services/closedTodayService.ts';

const BUSINESS_ID = '0b9d6f3e-6a2c-4c8e-9a51-3f0e2d7c1b4a';
// Sunday 2026-12-06 at 21:30 in Colombia, already Monday 2026-12-07 in UTC.
const NOW = new Date('2026-12-07T02:30:00Z');

/** A repository that stores what it is given for an active business, or finds none. */
function fakeUpdate(found = true) {
  return vi.fn<UpdateClosedOn>(async (_id, closedOn) => (found ? { closedOn } : null));
}

// business-editing spec, "Closed today update".
describe('saveBusinessClosedToday', () => {
  it("closes the business on today's date in the directory's time zone, not in UTC", async () => {
    const updateClosedOn = fakeUpdate();

    const outcome = await saveBusinessClosedToday(
      { id: BUSINESS_ID, body: { closedToday: true } },
      { updateClosedOn, now: () => NOW },
    );

    expect(updateClosedOn).toHaveBeenCalledExactlyOnceWith(BUSINESS_ID, '2026-12-06');
    expect(outcome).toEqual({ status: 'saved', closedOn: '2026-12-06' });
  });

  it('clears the mark to reopen', async () => {
    const updateClosedOn = fakeUpdate();

    const outcome = await saveBusinessClosedToday(
      { id: BUSINESS_ID, body: { closedToday: false } },
      { updateClosedOn, now: () => NOW },
    );

    expect(updateClosedOn).toHaveBeenCalledExactlyOnceWith(BUSINESS_ID, null);
    expect(outcome).toEqual({ status: 'saved', closedOn: null });
  });

  it('answers not_found for an unknown or inactive business, which the repository did not write', async () => {
    const updateClosedOn = fakeUpdate(false);

    const outcome = await saveBusinessClosedToday(
      { id: BUSINESS_ID, body: { closedToday: true } },
      { updateClosedOn, now: () => NOW },
    );

    expect(outcome).toEqual({ status: 'not_found' });
  });

  it('answers not_found for an id that is not a UUID, and writes nothing', async () => {
    const updateClosedOn = fakeUpdate();

    const outcome = await saveBusinessClosedToday(
      { id: 'not-a-uuid', body: { closedToday: true } },
      { updateClosedOn, now: () => NOW },
    );

    expect(outcome).toEqual({ status: 'not_found' });
    expect(updateClosedOn).not.toHaveBeenCalled();
  });

  it.each<[string, Record<string, unknown> | undefined]>([
    ['no body', undefined],
    ['no closedToday', {}],
    ['the string "true"', { closedToday: 'true' }],
    ['the number 1', { closedToday: 1 }],
    ['null', { closedToday: null }],
    ['another field', { closedToday: true, until: '2026-12-08' }],
  ])('answers invalid_closed_today for %s, and writes nothing', async (_case, body) => {
    const updateClosedOn = fakeUpdate();

    const outcome = await saveBusinessClosedToday({ id: BUSINESS_ID, body }, { updateClosedOn, now: () => NOW });

    expect(outcome).toEqual({ status: 'invalid_closed_today' });
    expect(updateClosedOn).not.toHaveBeenCalled();
  });

  it('reads the clock only when it closes the business', async () => {
    const now = vi.fn(() => NOW);

    await saveBusinessClosedToday({ id: BUSINESS_ID, body: { closedToday: false } }, { updateClosedOn: fakeUpdate(), now });

    expect(now).not.toHaveBeenCalled();
  });
});
