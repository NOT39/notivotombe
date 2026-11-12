import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { SessionPayload } from '../types';

export const CurrentUser = createParamDecorator(
  (data: keyof SessionPayload | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as SessionPayload | undefined;

    return data && user ? user[data] : user;
  },
);
