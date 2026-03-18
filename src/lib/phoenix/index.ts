/**
 * Phoenix v4 - Core Module Exports
 */

// Types
export * from './types';

// Core
export { AgentStateManager, getAgentState, createAgentState } from './core/agent_state';
export { ReasoningLoop, getReasoningLoop, createReasoningLoop } from './core/reasoning_loop';
export { PhoenixAgent, getPhoenix, createPhoenix } from './core/agent';
export type { 
  AgentResult, 
  AgentObservation, 
  AgentReasoningContext, 
  PhoenixAgentConfig,
  PlanExecutionResult,
} from './core/agent';

// Tasks
export { TaskManager, getTaskManager, createTaskManager } from './tasks/task_manager';
export type { TaskCreateOptions, TaskTreeNode, TaskEvent, TaskEventType } from './tasks/task_manager';

// Memory
export { MemoryManager, getMemoryManager, createMemoryManager } from './memory/memory_manager';
export type { MemoryManagerConfig, BuildContextOptions, MemoryContext, MemoryStats, MemoryEvent } from './memory/memory_manager';

// Context
export { ContextManager, getContextManager, createContextManager } from './context/context_manager';
export type { ContextManagerConfig, BuiltContext, CompressionResult, ContextEntry, ContextEvent } from './context/context_manager';

// Tools
export * from './tools';

// Planning
export * from './planning';

// Execution (Phase 3 - Reliability)
export * from './execution';
