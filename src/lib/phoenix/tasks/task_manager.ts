/**
 * Phoenix v4 - Task Model
 * 
 * THE MOST CRITICAL COMPONENT for agent runtime.
 * Without Task abstraction: no retry, resume, delegate, split, or state tracking.
 * 
 * Based on patterns from LangGraph (StateGraph), AutoGen (Conversation), CrewAI (Task).
 */

import type {
  Task,
  TaskStatus,
  TaskPriority,
  TaskStep,
} from '../types';

export class TaskManager {
  private tasks: Map<string, Task> = new Map();
  private taskQueue: string[] = [];
  private taskGraph: Map<string, string[]> = new Map(); // taskId -> dependent task IDs
  private listeners: Set<(event: TaskEvent) => void> = new Set();

  // ============================================
  // TASK CREATION
  // ============================================

  createTask(options: TaskCreateOptions): Task {
    const task: Task = {
      id: this.generateId(),
      goal: options.goal,
      description: options.description,
      status: 'pending',
      priority: options.priority || 'normal',
      
      steps: options.steps?.map(s => ({
        id: this.generateId(),
        description: s,
        status: 'pending',
      })) || [],
      
      subtasks: [],
      dependencies: options.dependencies || [],
      
      assignedAgent: options.assignedAgent,
      parentTaskId: options.parentTaskId,
      
      retries: 0,
      maxRetries: options.maxRetries || 3,
      timeout: options.timeout,
      
      metadata: options.metadata || {},
      
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.tasks.set(task.id, task);
    this.updateGraph(task);
    this.emitEvent({ type: 'created', taskId: task.id, task });
    
    return task;
  }

  createSubtask(parentTaskId: string, options: Omit<TaskCreateOptions, 'parentTaskId'>): Task | null {
    const parent = this.tasks.get(parentTaskId);
    if (!parent) return null;

    const subtask = this.createTask({
      ...options,
      parentTaskId,
    });

    parent.subtasks.push(subtask.id);
    parent.updatedAt = new Date();
    
    this.emitEvent({ type: 'subtask_created', taskId: parentTaskId, subtaskId: subtask.id });
    
    return subtask;
  }

  // ============================================
  // TASK RETRIEVAL
  // ============================================

  getTask(taskId: string): Task | undefined {
    return this.tasks.get(taskId);
  }

  getAllTasks(): Task[] {
    return Array.from(this.tasks.values());
  }

  getTasksByStatus(status: TaskStatus): Task[] {
    return this.getAllTasks().filter(t => t.status === status);
  }

  getTasksByAgent(agentId: string): Task[] {
    return this.getAllTasks().filter(t => t.assignedAgent === agentId);
  }

  getPendingTasks(): Task[] {
    return this.getTasksByStatus('pending');
  }

  getRunningTasks(): Task[] {
    return this.getTasksByStatus('running');
  }

  getRootTasks(): Task[] {
    return this.getAllTasks().filter(t => !t.parentTaskId);
  }

  getTaskTree(taskId: string): TaskTreeNode | null {
    const task = this.tasks.get(taskId);
    if (!task) return null;

    return {
      task,
      children: task.subtasks.map(id => this.getTaskTree(id)).filter(Boolean) as TaskTreeNode[],
    };
  }

  // ============================================
  // TASK STATUS MANAGEMENT
  // ============================================

  updateStatus(taskId: string, status: TaskStatus): boolean {
    const task = this.tasks.get(taskId);
    if (!task) return false;

    const previousStatus = task.status;
    task.status = status;
    task.updatedAt = new Date();

    if (status === 'running' && !task.startedAt) {
      task.startedAt = new Date();
    }

    if (status === 'completed' || status === 'failed' || status === 'cancelled') {
      task.completedAt = new Date();
    }

    this.emitEvent({ 
      type: 'status_changed', 
      taskId, 
      previousStatus, 
      newStatus: status 
    });

    // Check if parent task should be updated
    if (task.parentTaskId) {
      this.checkParentCompletion(task.parentTaskId);
    }

    return true;
  }

  startTask(taskId: string): boolean {
    const task = this.tasks.get(taskId);
    if (!task) return false;

    // Check dependencies
    const unmetDeps = task.dependencies.filter(depId => {
      const dep = this.tasks.get(depId);
      return dep && dep.status !== 'completed';
    });

    if (unmetDeps.length > 0) {
      this.emitEvent({ 
        type: 'blocked', 
        taskId, 
        blockedBy: unmetDeps 
      });
      return false;
    }

    return this.updateStatus(taskId, 'running');
  }

  completeTask(taskId: string, result?: unknown): boolean {
    const task = this.tasks.get(taskId);
    if (!task) return false;

    task.result = result;
    return this.updateStatus(taskId, 'completed');
  }

  failTask(taskId: string, error: string): boolean {
    const task = this.tasks.get(taskId);
    if (!task) return false;

    task.error = error;
    task.retries += 1;

    // Check if we should retry
    if (task.retries < task.maxRetries) {
      this.emitEvent({ 
        type: 'retry_scheduled', 
        taskId, 
        attempt: task.retries,
        maxAttempts: task.maxRetries 
      });
      return this.updateStatus(taskId, 'pending');
    }

    return this.updateStatus(taskId, 'failed');
  }

  cancelTask(taskId: string, reason?: string): boolean {
    const task = this.tasks.get(taskId);
    if (!task) return false;

    // Cancel all subtasks
    for (const subtaskId of task.subtasks) {
      this.cancelTask(subtaskId, reason);
    }

    task.metadata.cancellationReason = reason;
    return this.updateStatus(taskId, 'cancelled');
  }

  // ============================================
  // TASK STEPS MANAGEMENT
  // ============================================

  addStep(taskId: string, description: string): TaskStep | null {
    const task = this.tasks.get(taskId);
    if (!task) return null;

    const step: TaskStep = {
      id: this.generateId(),
      description,
      status: 'pending',
    };

    task.steps.push(step);
    task.updatedAt = new Date();
    
    this.emitEvent({ type: 'step_added', taskId, stepId: step.id });
    
    return step;
  }

  updateStepStatus(taskId: string, stepId: string, status: TaskStatus, result?: unknown): boolean {
    const task = this.tasks.get(taskId);
    if (!task) return false;

    const step = task.steps.find(s => s.id === stepId);
    if (!step) return false;

    step.status = status;
    step.result = result;
    step.updatedAt = new Date() as unknown as Date;
    
    if (status === 'running' && !step.startedAt) {
      step.startedAt = new Date();
    }
    
    if (status === 'completed' || status === 'failed') {
      step.completedAt = new Date();
    }

    task.updatedAt = new Date();
    
    // Check if all steps are completed
    if (status === 'completed' && task.steps.every(s => s.status === 'completed')) {
      this.completeTask(taskId, { steps: task.steps });
    }

    this.emitEvent({ type: 'step_status_changed', taskId, stepId, status });
    
    return true;
  }

  // ============================================
  // TASK DECOMPOSITION
  // ============================================

  decomposeTask(taskId: string, subgoals: string[]): Task[] {
    const task = this.tasks.get(taskId);
    if (!task) return [];

    const subtasks: Task[] = [];
    
    for (let i = 0; i < subgoals.length; i++) {
      const subtask = this.createSubtask(taskId, {
        goal: subgoals[i],
        priority: task.priority,
        dependencies: i > 0 ? [subtasks[i - 1].id] : [],
      });
      subtasks.push(subtask);
    }

    this.emitEvent({ type: 'decomposed', taskId, subtaskIds: subtasks.map(t => t.id) });
    
    return subtasks;
  }

  // ============================================
  // TASK GRAPH OPERATIONS
  // ============================================

  getReadyTasks(): Task[] {
    return this.getTasksByStatus('pending').filter(task => {
      return task.dependencies.every(depId => {
        const dep = this.tasks.get(depId);
        return dep && dep.status === 'completed';
      });
    });
  }

  getNextTask(): Task | undefined {
    const readyTasks = this.getReadyTasks();
    if (readyTasks.length === 0) return undefined;

    // Sort by priority
    const priorityOrder: Record<TaskPriority, number> = {
      critical: 0,
      high: 1,
      normal: 2,
      low: 3,
    };

    readyTasks.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
    
    return readyTasks[0];
  }

  getDependencyChain(taskId: string): Task[] {
    const chain: Task[] = [];
    const visited = new Set<string>();
    
    const collect = (id: string) => {
      if (visited.has(id)) return;
      visited.add(id);
      
      const task = this.tasks.get(id);
      if (task) {
        for (const depId of task.dependencies) {
          collect(depId);
        }
        chain.push(task);
      }
    };
    
    collect(taskId);
    return chain;
  }

  // ============================================
  // PRIVATE HELPERS
  // ============================================

  private updateGraph(task: Task): void {
    // Update dependency graph
    for (const depId of task.dependencies) {
      const dependents = this.taskGraph.get(depId) || [];
      dependents.push(task.id);
      this.taskGraph.set(depId, dependents);
    }
  }

  private checkParentCompletion(parentId: string): void {
    const parent = this.tasks.get(parentId);
    if (!parent || parent.status !== 'running') return;

    // Check if all subtasks are completed
    const allSubtasksCompleted = parent.subtasks.every(subtaskId => {
      const subtask = this.tasks.get(subtaskId);
      return subtask && subtask.status === 'completed';
    });

    if (allSubtasksCompleted && parent.subtasks.length > 0) {
      // Aggregate results
      const results = parent.subtasks.map(id => this.tasks.get(id)?.result);
      this.completeTask(parentId, { subtaskResults: results });
    }

    // Check if any subtask failed
    const anyFailed = parent.subtasks.some(subtaskId => {
      const subtask = this.tasks.get(subtaskId);
      return subtask && subtask.status === 'failed';
    });

    if (anyFailed) {
      this.failTask(parentId, 'One or more subtasks failed');
    }
  }

  private generateId(): string {
    return `task-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  // ============================================
  // EVENTS
  // ============================================

  subscribe(listener: (event: TaskEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emitEvent(event: TaskEvent): void {
    this.listeners.forEach(listener => listener(event));
  }

  // ============================================
  // SERIALIZATION
  // ============================================

  toJSON(): string {
    return JSON.stringify({
      tasks: Array.from(this.tasks.entries()),
      taskGraph: Array.from(this.taskGraph.entries()),
    });
  }

  fromJSON(json: string): void {
    try {
      const parsed = JSON.parse(json);
      this.tasks = new Map(parsed.tasks);
      this.taskGraph = new Map(parsed.taskGraph);
    } catch (error) {
      console.error('Failed to parse task manager state:', error);
    }
  }
}

// ============================================
// TYPES
// ============================================

export interface TaskCreateOptions {
  goal: string;
  description?: string;
  priority?: TaskPriority;
  steps?: string[];
  dependencies?: string[];
  assignedAgent?: string;
  parentTaskId?: string;
  maxRetries?: number;
  timeout?: number;
  metadata?: Record<string, unknown>;
}

export interface TaskTreeNode {
  task: Task;
  children: TaskTreeNode[];
}

export type TaskEventType =
  | 'created'
  | 'status_changed'
  | 'subtask_created'
  | 'decomposed'
  | 'blocked'
  | 'retry_scheduled'
  | 'step_added'
  | 'step_status_changed';

export interface TaskEvent {
  type: TaskEventType;
  taskId: string;
  task?: Task;
  previousStatus?: TaskStatus;
  newStatus?: TaskStatus;
  subtaskId?: string;
  subtaskIds?: string[];
  blockedBy?: string[];
  attempt?: number;
  maxAttempts?: number;
  stepId?: string;
  status?: TaskStatus;
}

// Singleton
let taskManagerInstance: TaskManager | null = null;

export function getTaskManager(): TaskManager {
  if (!taskManagerInstance) {
    taskManagerInstance = new TaskManager();
  }
  return taskManagerInstance;
}

export function createTaskManager(): TaskManager {
  return new TaskManager();
}
