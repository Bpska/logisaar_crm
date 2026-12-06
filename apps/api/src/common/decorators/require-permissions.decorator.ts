import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiForbiddenResponse } from '@nestjs/swagger';
import type { Permission } from '@logisaar/shared-types';

export const PERMISSIONS_KEY = 'requiredPermissions';

/**
 * Requires ALL listed permissions (`<resource>:<action>`). Checked by the global
 * PermissionsGuard after authentication. Method-level metadata overrides class-level.
 */
export const RequirePermissions = (...permissions: Permission[]): MethodDecorator & ClassDecorator =>
  applyDecorators(
    SetMetadata(PERMISSIONS_KEY, permissions),
    ApiForbiddenResponse({ description: `Requires: ${permissions.join(', ')}` }),
  );
