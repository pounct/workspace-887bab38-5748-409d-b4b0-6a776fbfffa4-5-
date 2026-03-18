/**
 * Phoenix v4 - Step State
 * 
 * Proper step state tracking for reliable execution.
 * 
 * A step is the atomic unit of task execution.
 * It must track its complete lifecycle.
 */

// ============================================
// STEP STATUS (State Machine)
// ============================================

export type StepStatus = 
  | 'pending'      // Not started
  | 'queued'       // Ready to execute
  | 'running'      // Currently executing
  | 'retrying'     // Failed, waiting for retry
  | 'completed'    // Successfully finished
  | 'failed'       // Failed after all retries
  | 'skipped'      // Skipped (dependency failed)
  | 'cancelled';   // Cancelled by user or system

// ============================================
// STEP EXECUTION RECORD
// ============================================

export interface StepExecutionRecord {
  attempt: number;
  startedAt: Date;
  finishedAt?: Date;
  status: StepStatus;
  result?: unknown;
  error?: {
    message: string;
    code: string;
    recoverable: boolean;
  };
}

// ============================================
// STEP STATE
// ============================================

export interface StepState {
  // Identity
  id: string;
  taskId: string;
  description: string;
  
  // Tool
  toolName?: string;
  toolInput?: Record<string, unknown>;
  
  // Current State
  status: StepStatus;
  
  // Retry Tracking
  retries: number;
  maxRetries: number;
  lastError?: string;
  
  // Timing
  createdAt: Date;
  startedAt?: Date;
  finishedAt?: Date;
  duration?: number;
  
  // Results
  result?: unknown;
  error?: string;
  
  // Execution History
  history: StepExecutionRecord[];
  
  // Dependencies
  dependencies: string[];
  dependents: string[];
  
  // Metadata
  metadata: Record<string, unknown>;
}

// ============================================
// STEP STATE MANAGER
// ============================================

export class StepStateManager {
  private steps: Map<string, StepState> = new Map();
  private listeners: Set<(event: StepEvent) => void> = new Set();

  createStep(options: CreateStepOptions): StepState {
    const step: StepState = {
      id: options.id || this.generateId(),
      taskId: options.taskId,
      description: options.description,
      toolName: options.toolName,
      toolInput: options.toolInput,
      status: 'pending',
      retries: 0,
      maxRetries: options.maxRetries ?? 3,
      history: [],
      dependencies: options.dependencies || [],
      dependents: [],
      metadata: options.metadata || {},
      createdAt: new Date(),
    };

    this.steps.set(step.id, step);
    this.emitEvent({ type: 'created', stepId: step.id, status: step.status });
    
    return step;
  }

  getStep(stepId: string): StepState | undefined {
    return this.steps.get(stepId);
  }

  getStepsByTask(taskId: string): StepState[] {
    return Array.from(this.steps.values()).filter(s => s.taskId === taskId);
  }

  // ============================================
  // STATE TRANSITIONS
  // ============================================

  startStep(stepId: string): boolean {
    const step = this.steps.get(stepId);
    if (!step || step.status !== 'pending') return false;

    step.status = 'running';
    step.startedAt = new Date();
    
    this.recordExecution(step, 'running');
    this.emitEvent({ type: 'started', stepId, status: 'running' });
    
    return true;
  }

  completeStep(stepId: string, result?: unknown): boolean {
    const step = this.steps.get(stepId);
    if (!step || step.status !== 'running') return false;

    step.status = 'completed';
    step.finishedAt = new Date();
    step.duration = step.finishedAt.getTime() - (step.startedAt?.getTime() || 0);
    step.result = result;
    
    this.recordExecution(step, 'completed', result);
    this.emitEvent({ type: 'completed', stepId, status: 'completed', result });
    
    return true;
  }

  failStep(stepId: string, error: string, recoverable: boolean = true): boolean {
    const step = this.steps.get(stepId);
    if (!step) return false;

    step.retries++;
    step.lastError = error;

    if (recoverable && step.retries < step.maxRetries) {
      step.status = 'retrying';
      this.recordExecution(step, 'retrying', undefined, { message: error, code: 'EXECUTION_ERROR', recoverable });
      this.emitEvent({ type: 'retrying', stepId, status: 'retrying', attempt: step.retries, error });
    } else {
      step.status = 'failed';
      step.finishedAt = new Date();
      step.duration = step.finishedAt.getTime() - (step.startedAt?.getTime() || 0);
      step.error = error;
      this.recordExecution(step, 'failed', undefined, { message: error, code: 'MAX_RETRIES_EXCEEDED', recoverable: false });
      this.emitEvent({ type: 'failed', stepId, status: 'failed', error });
    }

    return true;
  }

  skipStep(stepId: string, reason: string): boolean {
    const step = this.steps.get(stepId);
    if (!step || step.status !== 'pending') return false;

    step.status = 'skipped';
    step.metadata.skipReason = reason;
    step.finishedAt = new Date();
    
    this.emitEvent({ type: 'skipped', stepId, status: 'skipped', reason });
    
    return true;
  }

  cancelStep(stepId: string, reason?: string): boolean {
    const step = this.steps.get(stepId);
    if (!step || !['pending', 'running', 'retrying'].includes(step.status)) return false;

    step.status = 'cancelled';
    step.finishedAt = new Date();
    step.metadata.cancelReason = reason;
    
    this.emitEvent({ type: 'cancelled', stepId, status: 'cancelled', reason });
    
    return true;
  }

  // ============================================
  // RETRY MANAGEMENT
  // ============================================

  canRetry(stepId: string): boolean {
    const step = this.steps.get(stepId);
    if (!step) return false;
    
    return step.status === 'retrying' && step.retries < step.maxRetries;
  }

  prepareRetry(stepId: string): boolean {
    const step = this.steps.get(stepId);
    if (!step || !this.canRetry(stepId)) return false;

    step.status = 'pending';
    this.emitEvent({ type: 'retry_prepared', stepId, attempt: step.retries });
    
    return true;
  }

  // ============================================
  // DEPENDENCIES
  // ============================================

  areDependenciesMet(stepId: string): boolean {
    const step = this.steps.get(stepId);
    if (!step) return false;

    return step.dependencies.every(depId => {
      const dep = this.steps.get(depId);
      return dep && dep.status === 'completed';
    });
  }

  getBlockedSteps(taskId: string): StepState[] {
    return this.getStepsByTask(taskId).filter(s => 
      s.status === 'pending' && !this.areDependenciesMet(s.id)
    );
  }

  getReadySteps(taskId: string): StepState[] {
    return this.getStepsByTask(taskId).filter(s => 
      s.status === 'pending' && this.areDependenciesMet(s.id)
    );
  }

  // ============================================
  // HISTORY & TRACKING
  // ============================================

  private recordExecution(
    step: StepState, 
    status: StepStatus, 
    result?: unknown,
    error?: StepExecutionRecord['error']
  ): void {
    const record: StepExecutionRecord = {
      attempt: step.retries + 1,
      startedAt: step.startedAt || new Date(),
      finishedAt: step.finishedAt,
      status,
      result,
      error,
    };
    
    step.history.push(record);
  }

  getExecutionHistory(stepId: string): StepExecutionRecord[] {
    return [...(this.steps.get(stepId)?.history || [])];
  }

  // ============================================
  // STATISTICS
  // ============================================

  getStats(taskId?: string): StepStats {
    const steps = taskId 
      ? this.getStepsByTask(taskId) 
      : Array.from(this.steps.values());

    return {
      total: steps.length,
      pending: steps.filter(s => s.status === 'pending').length,
      running: steps.filter(s => s.status === 'running').length,
      completed: steps.filter(s => s.status === 'completed').length,
      failed: steps.filter(s => s.status === 'failed').length,
      retrying: steps.filter(s => s.status === 'retrying').length,
      skipped: steps.filter(s => s.status === 'skipped').length,
      totalRetries: steps.reduce((sum, s) => sum + s.retries, 0),
      averageDuration: this.calculateAverageDuration(steps),
    };
  }

  private calculateAverageDuration(steps: StepState[]): number {
    const completed = steps.filter(s => s.duration !== undefined);
    if (completed.length === 0) return 0;
    
    return completed.reduce((sum, s) => sum + (s.duration || 0), 0) / completed.length;
  }

  // ============================================
  // UTILITIES
  // ============================================

  private generateId(): string {
    return `step-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
  }

  subscribe(listener: (event: StepEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emitEvent(event: StepEvent): void {
    this.listeners.forEach(l => l(event));
  }

  clear(): void {
    this.steps.clear();
  }
}

// ============================================
// TYPES
// ============================================

export interface CreateStepOptions {
  id?: string;
  taskId: string;
  description: string;
  toolName?: string;
  toolInput?: Record<string, unknown>;
  maxRetries?: number;
  dependencies?: string[];
  metadata?: Record<string, unknown>;
}

export interface StepStats {
  total: number;
  pending: number;
  running: number;
  completed: number;
  failed: number;
  retrying: number;
  skipped: number;
  totalRetries: number;
  averageDuration: number;
}

export type StepEventType = 
  | 'created'
  | 'started'
  | 'completed'
  | 'failed'
  | 'retrying'
  | 'retry_prepared'
  | 'skipped'
  | 'cancelled';

export interface StepEvent {
  type: StepEventType;
  stepId: string;
  status: StepStatus;
  result?: unknown;
  error?: string;
  attempt?: number;
  reason?: string;
}

// Singleton
let stepStateManagerInstance: StepStateManager | null = null;

export function getStepStateManager(): StepStateManager {
  if (!stepStateManagerInstance) {
    stepStateManagerInstance = new StepStateManager();
  }
  return stepStateManagerInstance;
}
