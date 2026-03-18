/**
 * Phoenix v4 - Failure Handler
 * 
 * Graceful failure handling for step execution.
 * 
 * Determines:
 * - How to handle failures?
 * - Should task continue?
 * - What to do with dependent steps?
 */

import type { StepState, StepStatus } from './step_state';

// ============================================
// FAILURE TYPES
// ============================================

export type FailureSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface FailureContext {
  stepId: string;
  taskId: string;
  error: string;
  errorCode: string;
  attempt: number;
  maxAttempts: number;
  step?: StepState;
  previousSteps?: StepState[];
}

export interface FailureDecision {
  action: 'retry' | 'skip' | 'abort_step' | 'abort_task';
  severity: FailureSeverity;
  message: string;
  recoverable: boolean;
  skipDependents: boolean;
}

// ============================================
// FAILURE HANDLER
// ============================================

export class FailureHandler {
  private failureHistory: Map<string, FailureContext[]> = new Map();

  // ============================================
  // MAIN DECISION
  // ============================================

  handleFailure(context: FailureContext): FailureDecision {
    // Record failure
    this.recordFailure(context);

    // Determine severity
    const severity = this.assessSeverity(context);

    // Determine action based on context
    if (this.isRecoverable(context)) {
      return {
        action: 'retry',
        severity,
        message: `Recoverable error, will retry (${context.attempt}/${context.maxAttempts})`,
        recoverable: true,
        skipDependents: false,
      };
    }

    if (this.canSkipStep(context)) {
      return {
        action: 'skip',
        severity: 'low',
        message: 'Step can be skipped without affecting task',
        recoverable: false,
        skipDependents: false,
      };
    }

    if (this.shouldAbortStep(context)) {
      return {
        action: 'abort_step',
        severity: 'medium',
        message: 'Step failed, but task can continue',
        recoverable: false,
        skipDependents: true,
      };
    }

    // Critical failure - abort entire task
    return {
      action: 'abort_task',
      severity: 'critical',
      message: 'Critical failure, task cannot continue',
      recoverable: false,
      skipDependents: true,
    };
  }

  // ============================================
  // SEVERITY ASSESSMENT
  // ============================================

  private assessSeverity(context: FailureContext): FailureSeverity {
    const { errorCode, attempt, maxAttempts } = context;

    // Critical errors
    const criticalErrors = ['PERMISSION_DENIED', 'INVALID_INPUT', 'SECURITY_VIOLATION'];
    if (criticalErrors.includes(errorCode)) {
      return 'critical';
    }

    // High severity: max attempts reached
    if (attempt >= maxAttempts) {
      return 'high';
    }

    // Medium severity: multiple failures
    if (attempt > 1) {
      return 'medium';
    }

    // Low severity: first failure, might recover
    return 'low';
  }

  // ============================================
  // RECOVERABILITY CHECK
  // ============================================

  private isRecoverable(context: FailureContext): boolean {
    const { errorCode, attempt, maxAttempts } = context;

    // Check if we have retries left
    if (attempt >= maxAttempts) {
      return false;
    }

    // Non-recoverable error codes
    const nonRecoverableCodes = [
      'NOT_FOUND',
      'INVALID_INPUT',
      'PERMISSION_DENIED',
      'VALIDATION_ERROR',
      'NOT_SUPPORTED',
    ];

    return !nonRecoverableCodes.includes(errorCode);
  }

  // ============================================
  // SKIP DECISION
  // ============================================

  private canSkipStep(context: FailureContext): boolean {
    const { step } = context;
    
    if (!step) return false;

    // Steps marked as optional can be skipped
    if (step.metadata?.optional === true) {
      return true;
    }

    // Non-critical steps without dependents can be skipped
    if (step.dependents.length === 0 && step.metadata?.critical !== true) {
      return true;
    }

    return false;
  }

  // ============================================
  // ABORT DECISION
  // ============================================

  private shouldAbortStep(context: FailureContext): boolean {
    const { step } = context;
    
    if (!step) return true;

    // If step has dependents and we can't skip, abort
    if (step.dependents.length > 0) {
      // Check if any dependent is critical
      return step.metadata?.criticalDependents === true;
    }

    // If step is marked as critical, can't just skip
    if (step.metadata?.critical === true) {
      return false; // Will abort task instead
    }

    return true;
  }

  // ============================================
  // FAILURE HISTORY
  // ============================================

  private recordFailure(context: FailureContext): void {
    const taskId = context.taskId;
    const history = this.failureHistory.get(taskId) || [];
    history.push(context);
    this.failureHistory.set(taskId, history);
  }

  getFailureHistory(taskId: string): FailureContext[] {
    return [...(this.failureHistory.get(taskId) || [])];
  }

  getFailureCount(taskId: string): number {
    return this.failureHistory.get(taskId)?.length || 0;
  }

  clearHistory(taskId?: string): void {
    if (taskId) {
      this.failureHistory.delete(taskId);
    } else {
      this.failureHistory.clear();
    }
  }

  // ============================================
  // FAILURE PATTERNS
  // ============================================

  detectFailurePattern(taskId: string): FailurePattern | null {
    const history = this.failureHistory.get(taskId);
    if (!history || history.length < 2) return null;

    // Check for repeated failures of same type
    const errorCounts = new Map<string, number>();
    for (const failure of history) {
      errorCounts.set(failure.errorCode, (errorCounts.get(failure.errorCode) || 0) + 1);
    }

    // If same error repeated, it's a pattern
    for (const [code, count] of errorCounts) {
      if (count >= 2) {
        return {
          type: 'repeated_error',
          errorCode: code,
          count,
          suggestion: this.getSuggestion(code),
        };
      }
    }

    return null;
  }

  private getSuggestion(errorCode: string): string {
    const suggestions: Record<string, string> = {
      TIMEOUT: 'Consider increasing timeout or splitting the task',
      RATE_LIMITED: 'Implement longer delays between requests',
      NETWORK_ERROR: 'Check network connectivity and retry',
      PERMISSION_DENIED: 'Verify permissions and credentials',
      INVALID_INPUT: 'Validate input before execution',
    };

    return suggestions[errorCode] || 'Review error and adjust execution strategy';
  }
}

// ============================================
// TYPES
// ============================================

export interface FailurePattern {
  type: 'repeated_error' | 'cascading_failure' | 'resource_exhaustion';
  errorCode?: string;
  count?: number;
  suggestion: string;
}

// Singleton
let failureHandlerInstance: FailureHandler | null = null;

export function getFailureHandler(): FailureHandler {
  if (!failureHandlerInstance) {
    failureHandlerInstance = new FailureHandler();
  }
  return failureHandlerInstance;
}
