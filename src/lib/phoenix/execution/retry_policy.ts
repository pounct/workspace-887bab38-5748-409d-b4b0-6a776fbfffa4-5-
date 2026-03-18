/**
 * Phoenix v4 - Retry Policy
 * 
 * Intelligent retry logic for step execution.
 * 
 * Determines:
 * - Should retry?
 * - When to retry?
 * - How many retries?
 */

// ============================================
// RETRY POLICY INTERFACE
// ============================================

export interface RetryPolicy {
  maxRetries: number;
  initialDelay: number; // ms
  maxDelay: number; // ms
  backoffMultiplier: number;
  retryableErrors: string[];
  nonRetryableErrors: string[];
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxRetries: 3,
  initialDelay: 1000, // 1 second
  maxDelay: 30000, // 30 seconds
  backoffMultiplier: 2,
  retryableErrors: [
    'TIMEOUT',
    'NETWORK_ERROR',
    'RATE_LIMITED',
    'TEMPORARILY_UNAVAILABLE',
    'EXECUTION_ERROR',
  ],
  nonRetryableErrors: [
    'INVALID_INPUT',
    'NOT_FOUND',
    'PERMISSION_DENIED',
    'VALIDATION_ERROR',
  ],
};

// ============================================
// RETRY DECISION
// ============================================

export interface RetryDecision {
  shouldRetry: boolean;
  delay: number;
  reason: string;
  remainingRetries: number;
}

// ============================================
// RETRY POLICY EVALUATOR
// ============================================

export class RetryPolicyEvaluator {
  private policy: RetryPolicy;
  private attemptCounts: Map<string, number> = new Map();

  constructor(policy: Partial<RetryPolicy> = {}) {
    this.policy = { ...DEFAULT_RETRY_POLICY, ...policy };
  }

  // ============================================
  // MAIN DECISION
  // ============================================

  shouldRetry(
    stepId: string,
    errorCode: string,
    errorMessage: string
  ): RetryDecision {
    const attempts = this.attemptCounts.get(stepId) || 0;
    const remainingRetries = this.policy.maxRetries - attempts;

    // Check max retries
    if (remainingRetries <= 0) {
      return {
        shouldRetry: false,
        delay: 0,
        reason: 'Max retries exceeded',
        remainingRetries: 0,
      };
    }

    // Check non-retryable errors
    if (this.policy.nonRetryableErrors.includes(errorCode)) {
      return {
        shouldRetry: false,
        delay: 0,
        reason: `Error '${errorCode}' is not retryable`,
        remainingRetries,
      };
    }

    // Check if error is retryable
    const isRetryable = 
      this.policy.retryableErrors.includes(errorCode) ||
      this.isRecoverableByMessage(errorMessage);

    if (!isRetryable) {
      return {
        shouldRetry: false,
        delay: 0,
        reason: `Error '${errorCode}' is not in retryable list`,
        remainingRetries,
      };
    }

    // Calculate delay with exponential backoff
    const delay = this.calculateDelay(attempts);

    return {
      shouldRetry: true,
      delay,
      reason: `Retryable error, attempt ${attempts + 1}/${this.policy.maxRetries}`,
      remainingRetries,
    };
  }

  // ============================================
  // DELAY CALCULATION
  // ============================================

  private calculateDelay(attempt: number): number {
    // Exponential backoff: delay = initialDelay * (backoffMultiplier ^ attempt)
    const delay = this.policy.initialDelay * 
      Math.pow(this.policy.backoffMultiplier, attempt);
    
    // Cap at max delay
    return Math.min(delay, this.policy.maxDelay);
  }

  // ============================================
  // ERROR CLASSIFICATION
  // ============================================

  private isRecoverableByMessage(message: string): boolean {
    const lowerMessage = message.toLowerCase();
    
    // Recoverable patterns
    const recoverablePatterns = [
      'timeout',
      'temporarily',
      'rate limit',
      'network',
      'connection',
      'retry',
      'unavailable',
      'overloaded',
    ];

    return recoverablePatterns.some(p => lowerMessage.includes(p));
  }

  // ============================================
  // ATTEMPT TRACKING
  // ============================================

  recordAttempt(stepId: string): void {
    const current = this.attemptCounts.get(stepId) || 0;
    this.attemptCounts.set(stepId, current + 1);
  }

  resetAttempts(stepId: string): void {
    this.attemptCounts.delete(stepId);
  }

  getAttemptCount(stepId: string): number {
    return this.attemptCounts.get(stepId) || 0;
  }

  // ============================================
  // WAIT UTILITY
  // ============================================

  async wait(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async waitForRetry(stepId: string, errorCode: string, errorMessage: string): Promise<boolean> {
    const decision = this.shouldRetry(stepId, errorCode, errorMessage);
    
    if (!decision.shouldRetry) {
      return false;
    }

    this.recordAttempt(stepId);
    await this.wait(decision.delay);
    
    return true;
  }
}

// ============================================
// PREDEFINED POLICIES
// ============================================

export const RETRY_POLICIES = {
  default: DEFAULT_RETRY_POLICY,
  
  aggressive: {
    maxRetries: 5,
    initialDelay: 500,
    maxDelay: 10000,
    backoffMultiplier: 1.5,
    retryableErrors: DEFAULT_RETRY_POLICY.retryableErrors,
    nonRetryableErrors: DEFAULT_RETRY_POLICY.nonRetryableErrors,
  } satisfies RetryPolicy,
  
  conservative: {
    maxRetries: 2,
    initialDelay: 2000,
    maxDelay: 60000,
    backoffMultiplier: 3,
    retryableErrors: DEFAULT_RETRY_POLICY.retryableErrors,
    nonRetryableErrors: DEFAULT_RETRY_POLICY.nonRetryableErrors,
  } satisfies RetryPolicy,
  
  noRetry: {
    maxRetries: 0,
    initialDelay: 0,
    maxDelay: 0,
    backoffMultiplier: 1,
    retryableErrors: [],
    nonRetryableErrors: [],
  } satisfies RetryPolicy,
};

// Singleton
let retryEvaluatorInstance: RetryPolicyEvaluator | null = null;

export function getRetryPolicyEvaluator(policy?: Partial<RetryPolicy>): RetryPolicyEvaluator {
  if (!retryEvaluatorInstance) {
    retryEvaluatorInstance = new RetryPolicyEvaluator(policy);
  }
  return retryEvaluatorInstance;
}
