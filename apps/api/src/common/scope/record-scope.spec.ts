import { canEditPermissions } from '../../modules/roles/roles.service';
import { isOwnOnly, leadScope, projectScope, taskScope, withScope } from './record-scope';

const user = (roleName: string, permissions: string[] = []) => ({ id: 'u1', roleName, permissions: permissions as never[] });

describe('record-level scope', () => {
  it('limits sales to own leads unless they hold leads:manage', () => {
    expect(leadScope(user('sales', ['leads:read']))).toEqual({ ownerId: 'u1' });
    expect(leadScope(user('sales', ['leads:read', 'leads:manage']))).toBeUndefined();
    expect(leadScope(user('admin', ['leads:read']))).toBeUndefined();
  });

  it('limits developers to assigned / member projects and tasks', () => {
    expect(isOwnOnly(user('developer'), 'projects')).toBe(true);
    expect(projectScope(user('developer'))).toEqual({ OR: expect.arrayContaining([{ managerId: 'u1' }]) });
    expect(taskScope(user('developer'))).toEqual({ OR: expect.arrayContaining([{ assigneeId: 'u1' }]) });
    expect(taskScope(user('developer', ['tasks:manage']))).toBeUndefined();
    expect(leadScope(user('developer'))).toBeUndefined();
  });

  it('withScope leaves unrestricted filters untouched', () => {
    expect(withScope({}, undefined)).toEqual({});
    expect(withScope({}, { ownerId: 'u1' })).toEqual({ ownerId: 'u1' });
    expect(withScope({ status: 'new' }, { ownerId: 'u1' })).toEqual({ AND: [{ status: 'new' }, { ownerId: 'u1' }] });
  });
});

describe('permission matrix edit rights', () => {
  it('lets roles:manage edit custom roles, only the owner edit system roles, nobody edit owner', () => {
    expect(canEditPermissions(user('admin', ['roles:manage']), { isSystem: false, name: 'sales' })).toBe(true);
    expect(canEditPermissions(user('admin', ['roles:manage']), { isSystem: true, name: 'member' })).toBe(false);
    expect(canEditPermissions(user('owner', ['roles:manage']), { isSystem: true, name: 'member' })).toBe(true);
    expect(canEditPermissions(user('owner', ['roles:manage']), { isSystem: true, name: 'owner' })).toBe(false);
    expect(canEditPermissions(user('manager', ['roles:read']), { isSystem: false, name: 'sales' })).toBe(false);
  });
});
