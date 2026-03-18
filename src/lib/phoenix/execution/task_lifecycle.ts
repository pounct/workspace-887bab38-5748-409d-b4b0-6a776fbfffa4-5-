/**
 * Phoenix v4 - Task Lifecycle
 * 
 * Complete task state machine for reliable execution.
 * 
 * Task States:
 * pending → queued → running → completed
 *                 ↘ failed
 *                 ↘ cancelled
 */

// ============================================
// TASK STATUS (State Machine)
// ============================================

export type TaskStatus =
  | 'pending'      // Created, not started
  | 'queued'       // Ready to execute
  | 'running'      // Currently executing
  | 'paused'       // Paused by user/system
  | 'completed'    // Successfully finished
  | 'failed'       // Failed, cannot continue
  | 'cancelled';   // Cancelled by user/system

// ============================================
// STATE TRANSITIONS
// ============================================

const VALID_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  pending: ['queued', 'running', 'cancelled'],
  queued: ['running', 'pending', 'cancelled'],
  running: ['completed', 'failed', 'paused', 'cancelled'],
  paused: ['running', 'cancelled'],
  completed: [], // Terminal state
  failed: ['queued'], // Can retry
  cancelled: [], // Terminal state
};

// ============================================
// LIFECYCLE EVENTS
// ============================================

export interface TaskLifecycleEvent {
  taskId: string;
  fromStatus: TaskStatus;
  toStatus: TaskStatus;
  timestamp: Date;
  reason?: string;
  metadata?: Record<string, unknown>;
}

// ============================================
// TASK LIFECYCLE MANAGER
// ============================================

export class TaskLifecycleManager {
  private listeners: Set<(event: TaskLifecycleEvent) => void> = new Set();

  // ============================================
  // STATE VALIDATION
  // ============================================

  canTransition(from: TaskStatus, to: TaskStatus): boolean {
    return VALID_TRANSITIONS[from]?.includes(to) ?? false;
  }

  getValidTransitions(status: TaskStatus): TaskStatus[] {
    return [...(VALID_TRANSITIONS[status] || [])];
  }

  isTerminal(status: TaskStatus): boolean {
    return VALID_TRANSITIONS[status]?.length === 0;
  }

  isActive(status: TaskStatus): boolean {
    return ['pending', 'queued', 'running', 'paused'].includes(status);
  }

  isSuccess(status: TaskStatus): boolean {
    return status === 'completed';
  }

  isFailure(status: TaskStatus): boolean {
    return ['failed', 'cancelled'].includes(status);
  }

  // ============================================
  // TRANSITION EXECUTION
  // ============================================

  transition(
    taskId: string,
    from: TaskStatus,
    to: TaskStatus,
    reason?: string
  ): TaskLifecycleEvent | null {
    if (!this.canTransition(from, to)) {
      console.warn(`Invalid transition: ${from} → ${to}`);
      return null;
    }

    const event: TaskLifecycleEvent = {
      taskId,
      fromStatus: from,
      toStatus: to,
      timestamp: new Date(),
      reason,
    };

    this.emitEvent(event);
    return event;
  }

  // ============================================
  // COMMON TRANSITIONS
  // ============================================

  start(taskId: string, currentStatus: TaskStatus): TaskLifecycleEvent | null {
    return this.transition(taskId, currentStatus, 'running', 'Task started');
  }

  pause(taskId: string, currentStatus: TaskStatus): TaskLifecycleEvent | null {
    return this.transition(taskId, currentStatus, 'paused', 'Task paused');
  }

  resume(taskId: string, currentStatus: TaskStatus): TaskLifecycleEvent | null {
    return this.transition(taskId, currentStatus, 'running', 'Task resumed');
  }

  complete(taskId: string, currentStatus: TaskStatus): TaskLifecycleEvent | null {
    return this.transition(taskId, currentStatus, 'completed', 'Task completed');
  }

  fail(taskId: string, currentStatus: TaskStatus, reason: string): TaskLifecycleEvent | null {
    return this.transition(taskId, currentStatus, 'failed', reason);
  }

  cancel(taskId: string, currentStatus: TaskStatus, reason?: string): TaskLifecycleEvent | null {
    return this.transition(taskId, currentStatus, 'cancelled', reason || 'Task cancelled');
  }

  retry(taskId: string, currentStatus: TaskStatus): TaskLifecycleEvent | null {
    return this.transition(taskId, currentStatus, 'queued', 'Task queued for retry');
  }

  queue(taskId: string, currentStatus: TaskStatus): TaskLifecycleEvent | null {
    return this.transition(taskId, currentStatus, 'queued', 'Task queued');
  }

  // ============================================
  // PROGRESS TRACKING
  // ============================================

  calculateProgress(
    status: TaskStatus,
    totalSteps: number,
    completedSteps: number,
    failedSteps: number
  ): number {
    if (status === 'completed') return 100;
    if (status === 'failed' || status === 'cancelled') {
      return Math.round((completedSteps / totalSteps) * 100);
    }

    if (totalSteps === 0) return 0;
    
    return Math.round((completedSteps / totalSteps) * 100);
  }

  // ============================================
  // EVENTS
  // ============================================

  subscribe(listener: (event: TaskLifecycleEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emitEvent(event: TaskLifecycleEvent): void {
    this.listeners.forEach(l => l(event));
  }

  // ============================================
  // DIAGNOSTICS
  // ============================================

  getStatusDescription(status: TaskStatus): string {
    const descriptions: Record<TaskStatus, string> = {
      pending: 'Task created, waiting to start',
      queued: 'Task queued, ready to execute',
      running: 'Task is currently executing',
      paused: 'Task paused, can be resumed',
      completed: 'Task finished successfully',
      failed: 'Task failed, cannot continue',
      cancelled: 'Task cancelled by user or system',
    };
    return descriptions[status];
  }

  getRecommendedAction(status: TaskStatus): string {
    const actions: Record<TaskStatus, string> = {
      pending: 'Queue the task to start execution',
      queued: 'Wait for execution slot or start manually',
      running: 'Wait for completion or pause/cancel if needed',
      paused: 'Resume the task or cancel it',
      completed: 'Review results',
      failed: 'Retry the task or review errors',
      cancelled: 'No action needed',
    };
    return actions[status];
  }
}

// ============================================
// TASK EXECUTION CONTEXT
// ============================================

export interface TaskExecutionContext {
  taskId: string;
  status: TaskStatus;
  startTime?: Date;
  endTime?: Date;
  totalSteps: number;
  completedSteps: number;
  failedSteps: number;
  retries: number;
  errors: string[];
}

export function createExecutionContext(taskId: string): TaskExecutionContext {
  return {
    taskId,
    status: 'pending',
    totalSteps: 0,
    completedSteps: 0,
    failedSteps: 0,
    retries: 0,
    errors: [],
  };
}

// Singleton
let lifecycleManagerInstance: TaskLifecycleManager | null = null;

export function getTaskLifecycleManager(): TaskLifecycleManager {
  if (!lifecycleManagerInstance) {
    lifecycleManagerInstance = new TaskLifecycleManager();
  }
  return lifecycleManagerInstance;
}
