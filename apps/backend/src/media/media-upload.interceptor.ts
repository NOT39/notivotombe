import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Observable, from, switchMap } from 'rxjs';
import multer from 'multer';
import { globalLimitViolation, resolveMediaLimits } from './media-limits';

@Injectable()
export class MediaUploadInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();
    const limits = resolveMediaLimits(process.env);
    const upload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: limits.maxBytes },
    }).single('file');

    const parsed = new Promise<void>((resolve, reject) => {
      upload(req, res, (err: unknown) => {
        if (!err) {
          resolve();
          return;
        }
        const code =
          err && typeof err === 'object' && 'code' in err
            ? (err as { code?: string }).code
            : undefined;
        if (code === 'LIMIT_FILE_SIZE') {
          reject(
            new PayloadTooLargeException(
              globalLimitViolation(limits.maxBytes + 1, limits) ??
                'O arquivo excede o limite máximo.',
            ),
          );
          return;
        }
        reject(err);
      });
    });

    return from(parsed).pipe(switchMap(() => next.handle()));
  }
}
