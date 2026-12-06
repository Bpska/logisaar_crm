import { AutomationTrigger } from '@prisma/client';
import { ACTION_TYPES, validateActions } from './actions';
import { ACTION_TYPE_CATALOGUE, listActionTypeCatalogue, listTriggerCatalogue, TRIGGER_FIELD_SCHEMAS } from './catalogue';

describe('listTriggerCatalogue', () => {
  it('lists every trigger the engine accepts, exactly once', () => {
    const entries = listTriggerCatalogue();
    const triggers = entries.map((e) => e.trigger).sort();
    expect(triggers).toEqual([...Object.values(AutomationTrigger)].sort());
    expect(new Set(triggers).size).toBe(triggers.length);
  });

  it('every entry has a human label and a field schema array (possibly empty)', () => {
    for (const entry of listTriggerCatalogue()) {
      expect(entry.label.length).toBeGreaterThan(0);
      expect(Array.isArray(entry.fields)).toBe(true);
      for (const field of entry.fields) {
        expect(field.field.length).toBeGreaterThan(0);
        expect(field.ops.length).toBeGreaterThan(0);
      }
    }
  });

  it('has no schema entries for a trigger outside the enum', () => {
    expect(Object.keys(TRIGGER_FIELD_SCHEMAS).sort()).toEqual([...Object.values(AutomationTrigger)].sort());
  });
});

describe('listActionTypeCatalogue', () => {
  it('lists exactly the action types the engine validates against', () => {
    expect(listActionTypeCatalogue().map((a) => a.type).sort()).toEqual([...ACTION_TYPES].sort());
  });

  it('marks a param required only when validateActions actually requires it', () => {
    // create_task.title and notify.title are hard-required by validateActions; everything else here is optional.
    expect(ACTION_TYPE_CATALOGUE.create_task.params.find((p) => p.name === 'title')?.required).toBe(true);
    expect(ACTION_TYPE_CATALOGUE.notify.params.find((p) => p.name === 'title')?.required).toBe(true);
    expect(validateActions([{ type: 'create_task', params: {} }])).toEqual(expect.arrayContaining([expect.stringContaining('title is required')]));
    expect(validateActions([{ type: 'notify', params: {} }])).toEqual(expect.arrayContaining([expect.stringContaining('title is required')]));
    // assign_owner and send_email/send_whatsapp are "one of several" requirements, so no single param is marked required.
    expect(ACTION_TYPE_CATALOGUE.assign_owner.params.every((p) => !p.required)).toBe(true);
    expect(ACTION_TYPE_CATALOGUE.send_email.params.every((p) => !p.required)).toBe(true);
  });
});
