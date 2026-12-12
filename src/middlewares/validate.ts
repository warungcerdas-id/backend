import type { Request, Response, NextFunction } from 'express';
import type { ObjectSchema } from 'joi';

type ValidationSource = 'body' | 'query' | 'params';

export function validate(
  schema: ObjectSchema,
  source: ValidationSource = 'body'
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const { error, value } = schema.validate(req[source], {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const formattedErrors = error.details.map((detail) => ({
        field: detail.path.join('.'),
        message: detail.message.replace(/['"]/g, ''),
      }));

      return res.status(400).json({
        success: false,
        error_code: 'VALIDATION_ERROR',
        message: 'Data yang dikirim tidak valid',
        errors: formattedErrors,
      });
    }

    if (source === 'body') {
      req.body = value;
    } else {
      Object.defineProperty(req, source, {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }

    return next();
  };
}