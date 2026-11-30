import { NextResponse } from 'next/server';

export class AppError extends Error {
  constructor(message, { status = 500, code = 'INTERNAL_ERROR', details = null } = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function apiSuccess(data = {}, { message = 'OK', status = 200 } = {}) {
  return NextResponse.json(
    {
      success: true,
      message,
      ...data,
    },
    { status }
  );
}

export function apiError(message, { status = 400, code = 'BAD_REQUEST', details = undefined } = {}) {
  const body = {
    success: false,
    message,
    code,
  };
  if (details !== undefined) {
    body.details = details;
  }
  return NextResponse.json(body, { status });
}

export function handleApiError(error, logger) {
  if (error instanceof AppError) {
    return apiError(error.message, {
      status: error.status,
      code: error.code,
      details: error.details,
    });
  }

  if (error?.name === 'ZodError') {
    const firstIssue = error.issues?.[0];
    return apiError(firstIssue?.message || 'Validation failed', {
      status: 400,
      code: 'VALIDATION_ERROR',
      details: error.issues?.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    });
  }

  if (error?.name === 'CastError') {
    return apiError('Invalid resource identifier', {
      status: 400,
      code: 'INVALID_ID',
    });
  }

  if (error?.code === 11000) {
    return apiError('A record with that value already exists', {
      status: 409,
      code: 'DUPLICATE_KEY',
    });
  }

  if (logger) {
    logger.error('Unhandled API error', {
      name: error?.name,
      message: error?.message,
    });
  } else {
    console.error('Unhandled API error:', error?.message || error);
  }

  return apiError('An unexpected server error occurred. Please try again later.', {
    status: 500,
    code: 'INTERNAL_ERROR',
  });
}
