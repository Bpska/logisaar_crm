import type { ValidationError } from '@nestjs/common';
import { BadRequestException, ValidationPipe } from '@nestjs/common';

export interface ValidationIssue {
  field: string;
  constraints: Record<string, string>;
}

function flatten(errors: ValidationError[], parent = ''): ValidationIssue[] {
  return errors.flatMap((err) => {
    const field = parent ? `${parent}.${err.property}` : err.property;
    const own = err.constraints ? [{ field, constraints: err.constraints }] : [];
    return [...own, ...flatten(err.children ?? [], field)];
  });
}

/** Global pipe: whitelist + forbidNonWhitelisted + transform; 400 with `details: ValidationIssue[]`. */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: false },
    exceptionFactory: (errors) => {
      const details = flatten(errors);
      return new BadRequestException({
        message: details.flatMap((d) => Object.values(d.constraints)),
        details,
      });
    },
  });
}
