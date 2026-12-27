import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '../users/user.entity.js';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';

/** Эндпойнт доступен без токена */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Эндпойнт только для перечисленных ролей */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);
export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest().user,
);
