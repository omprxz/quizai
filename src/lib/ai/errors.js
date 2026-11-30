export class AiError extends Error {
  constructor(message, { code = 'AI_ERROR', status = 500, retryable = false, cause = null } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    if (cause) this.cause = cause;
  }
}

export class AiConfigError extends AiError {
  constructor(message) {
    super(message, { code: 'AI_CONFIG_ERROR', status: 500, retryable: false });
  }
}

export class AiProviderAuthError extends AiError {
  constructor(message, { provider, status = 401 } = {}) {
    super(message, { code: 'AI_PROVIDER_AUTH', status, retryable: false });
    this.provider = provider;
  }
}

export class AiModelUnsupportedError extends AiError {
  constructor(message, { status = 400 } = {}) {
    super(message, { code: 'AI_MODEL_UNSUPPORTED', status, retryable: false });
  }
}

export class AiSafetyBlockedError extends AiError {
  constructor(message = 'Output blocked by safety filter') {
    super(message, { code: 'AI_SAFETY_BLOCKED', status: 422, retryable: false });
  }
}

export class AiEmptyResponseError extends AiError {
  constructor(message = 'Model returned an empty response') {
    super(message, { code: 'AI_EMPTY_RESPONSE', status: 502, retryable: false });
  }
}

export class AiValidationError extends AiError {
  constructor(message = 'Model output failed schema validation', details = null) {
    super(message, { code: 'AI_VALIDATION_ERROR', status: 502, retryable: false });
    this.details = details;
  }
}

export class AiTransientError extends AiError {
  constructor(message, { status = 503, retryAfterMs = null, cause = null } = {}) {
    super(message, { code: 'AI_TRANSIENT_ERROR', status, retryable: true, cause });
    this.retryAfterMs = retryAfterMs;
  }
}

export class AiUnavailableError extends AiError {
  constructor(message = 'AI service is temporarily unavailable. Please try again shortly.', attempts = []) {
    super(message, { code: 'AI_UNAVAILABLE', status: 503, retryable: false });
    this.attempts = attempts;
  }
}
