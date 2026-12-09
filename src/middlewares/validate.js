export function validate(schema, source = 'body') {
  return (req, res, next) => {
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