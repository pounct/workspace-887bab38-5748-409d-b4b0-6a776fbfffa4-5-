/**
 * Phoenix v4 - Step Executor
 * 
 * Robust step execution with retry, failure handling, and state tracking.
 * 
 * This is the core execution component that makes Phoenix resilient.
 */

import type { ToolOutput } from '../tools/tool';
import { ToolExecutor, getToolExecutor } from '../tools/tool_executor';
import { 
  StepStateManager, 
  getStepStateManager, 
  type StepState, 
  type StepStatus 
} from './step_state';
import { RetryPolicyEvaluator, getRetryPolicyEvaluator, type RetryPolicy } from './retry_policy';
import { FailureHandler, getFailureHandler, type FailureContext } from './failure_handler';
import { TaskLifecycleManager, getTaskLifecycleManager, type TaskStatus } from './task_lifecycle';

// ============================================
// STEP EXECUTOR CONFIG
// ============================================

export interface StepExecutorConfig {
  defaultTimeout: number;
  retryPolicy?: Partial<RetryPolicy>;
  continueOnFailure: boolean;
  maxTaskRetries: number;
}

const DEFAULT_CONFIG: StepExecutorConfig = {
  defaultTimeout: 30000,
  continueOnFailure: true,
  maxTaskRetries: 2,
};

// ============================================
// EXECUTION RESULT
// ============================================

export interface StepExecutionResult {
  stepId: string;
  success: boolean;
  result?: unknown;
  error?: string;
  attempts: number;
  duration: number;
  status: StepStatus;
}

export interface TaskExecutionResult {
  taskId: string;
  success: boolean;
  status: TaskStatus;
  steps: StepExecutionResult[];
  completedSteps: number;
  failedSteps: number;
  totalDuration: number;
  errors: string[];
}

// ============================================
// STEP EXECUTOR
// ============================================

export class StepExecutor {
  private config: StepExecutorConfig;
  private toolExecutor: ToolExecutor;
  private stepStateManager: StepStateManager;
  private retryEvaluator: RetryPolicyEvaluator;
  private failureHandler: FailureHandler;
  private lifecycleManager: TaskLifecycleManager;

  constructor(config?: Partial<StepExecutorConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.toolExecutor = getToolExecutor();
    this.stepStateManager = getStepStateManager();
    this.retryEvaluator = getRetryPolicyEvaluator(this.config.retryPolicy);
    this.failureHandler = getFailureHandler();
    this.lifecycleManager = getTaskLifecycleManager();
  }

  // ============================================
  // SINGLE STEP EXECUTION
  // ============================================

  async executeStep(
    stepId: string,
    toolName: string,
    toolInput: Record<string, unknown>,
    options?: StepExecutionOptions
  ): Promise<StepExecutionResult> {
    const startTime = Date.now();
    let attempts = 0;
    let lastError: string | undefined;
    let lastResult: ToolOutput | undefined;

    // Start step
    this.stepStateManager.startStep(stepId);

    // Execute with retry
    while (attempts < this.getMaxAttempts(options?.maxRetries)) {
      attempts++;

      try {
        // Execute tool
        lastResult = await this.toolExecutor.execute(toolName, toolInput, {
          timeout: options?.timeout ?? this.config.defaultTimeout,
        });

        if (lastResult.output.success) {
          // Success
          const duration = Date.now() - startTime;
          this.stepStateManager.completeStep(stepId, lastResult.output.result);

          return {
            stepId,
            success: true,
            result: lastResult.output.result,
            attempts,
            duration,
            status: 'completed',
          };
        }

        // Tool returned failure
        lastError = lastResult.output.error || 'Tool execution failed';

      } catch (error) {
        lastError = error instanceof Error ? error.message : 'Unknown error';
        lastResult = {
          success: false,
          error: lastError,
        };
      }

      // Check if we should retry
      const retryDecision = this.retryEvaluator.shouldRetry(
        stepId,
        lastResult?.output?.error ? 'EXECUTION_ERROR' : 'TOOL_ERROR',
        lastError || ''
      );

      if (!retryDecision.shouldRetry || attempts >= this.getMaxAttempts(options?.maxRetries)) {
        break;
      }

      // Wait before retry
      this.stepStateManager.failStep(stepId, lastError!, true);
      await this.retryEvaluator.wait(retryDecision.delay);
      this.retryEvaluator.recordAttempt(stepId);
    }

    // All retries exhausted - final failure
    const duration = Date.now() - startTime;
    this.stepStateManager.failStep(stepId, lastError!, false);

    return {
      stepId,
      success: false,
      error: lastError,
      attempts,
      duration,
      status: 'failed',
    };
  }

  // ============================================
  // TASK EXECUTION (Multiple Steps)
  // ============================================

  async executeSteps(
    steps: Array<{
      id: string;
      taskId: string;
      description: string;
      toolName?: string;
      toolInput?: Record<string, unknown>;
      dependencies?: string[];
    }>,
    options?: TaskExecutionOptions
  ): Promise<TaskExecutionResult> {
    const taskStartTime = Date.now();
    const taskId = steps[0]?.taskId || 'unknown';
    const results: StepExecutionResult[] = [];
    const errors: string[] = [];
    let completedSteps = 0;
    let failedSteps = 0;

    // Create steps in state manager
    for (const step of steps) {
      this.stepStateManager.createStep({
        id: step.id,
        taskId: step.taskId,
        description: step.description,
        toolName: step.toolName,
        toolInput: step.toolInput,
        dependencies: step.dependencies,
      });
    }

    // Execute steps in dependency order
    const executed = new Set<string>();
    const failed = new Set<string>();

    while (executed.size < steps.length) {
      // Get steps that are ready to execute
      const readySteps = steps.filter(s => 
        !executed.has(s.id) && 
        !failed.has(s.id) &&
        this.areDependenciesMet(s, executed, failed)
      );

      if (readySteps.length === 0) {
        // No more steps can be executed - remaining are blocked
        for (const step of steps) {
          if (!executed.has(step.id) && !failed.has(step.id)) {
            this.stepStateManager.skipStep(step.id, 'Dependencies failed');
            failed.add(step.id);
            failedSteps++;
          }
        }
        break;
      }

      // Execute ready steps (can parallelize here in future)
      for (const step of readySteps) {
        if (step.toolName) {
          const result = await this.executeStep(
            step.id,
            step.toolName,
            step.toolInput || {},
            options
          );

          results.push(result);

          if (result.success) {
            executed.add(step.id);
            completedSteps++;
          } else {
            failed.add(step.id);
            failedSteps++;
            errors.push(`Step "${step.description}": ${result.error}`);

            if (!this.config.continueOnFailure && !options?.continueOnFailure) {
              // Abort remaining steps
              for (const s of steps) {
                if (!executed.has(s.id) && !failed.has(s.id)) {
                  this.stepStateManager.cancelStep(s.id, 'Task aborted due to step failure');
                  failed.add(s.id);
                  failedSteps++;
                }
              }
              break;
            }
          }
        } else {
          // No tool - mark as completed (conceptual step)
          this.stepStateManager.completeStep(step.id, { conceptual: true });
          executed.add(step.id);
          completedSteps++;
          results.push({
            stepId: step.id,
            success: true,
            result: { conceptual: true },
            attempts: 1,
            duration: 0,
            status: 'completed',
          });
        }
      }
    }

    const totalDuration = Date.now() - taskStartTime;
    const success = failedSteps === 0;
    const status = success ? 'completed' : 'failed';

    return {
      taskId,
      success,
      status,
      steps: results,
      completedSteps,
      failedSteps,
      totalDuration,
      errors,
    };
  }

  // ============================================
  // DEPENDENCY CHECKING
  // ============================================

  private areDependenciesMet(
    step: { dependencies?: string[] },
    executed: Set<string>,
    failed: Set<string>
  ): boolean {
    if (!step.dependencies || step.dependencies.length === 0) {
      return true;
    }

    // All dependencies must be executed (not failed)
    return step.dependencies.every(dep => executed.has(dep));
  }

  // ============================================
  // FAILURE HANDLING
  // ============================================

  private handleStepFailure(
    step: StepState,
    error: string,
    errorCode: string
  ): void {
    const context: FailureContext = {
      stepId: step.id,
      taskId: step.taskId,
      error,
      errorCode,
      attempt: step.retries + 1,
      maxAttempts: step.maxRetries,
      step,
    };

    const decision = this.failureHandler.handleFailure(context);

    // Apply decision
    switch (decision.action) {
      case 'retry':
        // Retry is handled by executeStep
        break;

      case 'skip':
        this.stepStateManager.skipStep(step.id, 'Failure handler: skip');
        break;

      case 'abort_step':
        this.stepStateManager.failStep(step.id, error, false);
        if (decision.skipDependents) {
          this.skipDependentSteps(step);
        }
        break;

      case 'abort_task':
        this.stepStateManager.failStep(step.id, error, false);
        // Signal task abort
        break;
    }
  }

  private skipDependentSteps(step: StepState): void {
    for (const dependentId of step.dependents) {
      this.stepStateManager.skipStep(dependentId, 'Dependency failed');
    }
  }

  // ============================================
  // UTILITIES
  // ============================================

  private getMaxAttempts(override?: number): number {
    return override ?? this.config.retryPolicy?.maxRetries ?? 3;
  }

  // ============================================
  // STATISTICS
  // ============================================

  getStats(taskId?: string) {
    return this.stepStateManager.getStats(taskId);
  }
}

// ============================================
// TYPES
// ============================================

export interface StepExecutionOptions {
  timeout?: number;
  maxRetries?: number;
}

export interface TaskExecutionOptions extends StepExecutionOptions {
  continueOnFailure?: boolean;
  parallel?: boolean;
}

// Singleton
let stepExecutorInstance: StepExecutor | null = null;

export function getStepExecutor(config?: Partial<StepExecutorConfig>): StepExecutor {
  if (!stepExecutorInstance) {
    stepExecutorInstance = new StepExecutor(config);
  }
  return stepExecutorInstance;
}
