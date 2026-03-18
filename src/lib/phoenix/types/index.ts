/**
 * Phoenix v4 - Type System
 * 
 * The foundation types for the cognitive agent runtime.
 * Based on patterns from LangGraph, AutoGen, CrewAI.
 */

// ============================================
// TASK ABSTRACTION (Most Critical Component)
// ============================================

export type TaskStatus = 
  | 'pending'
  | 'queued'
  | 'running'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type TaskPriority = 'low' | 'normal' | 'high' | 'critical';

export interface TaskStep {
  id: string;
  description: string;
  status: TaskStatus;
  result?: unknown;
  error?: string;
  startedAt?: Date;
  completedAt?: Date;
}

export interface Task {
  id: string;
  goal: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  
  // Decomposition
  steps: TaskStep[];
  subtasks: string[]; // Task IDs
  
  // Dependencies
  dependencies: string[]; // Task IDs that must complete first
  
  // Assignment
  assignedAgent?: string;
  parentTaskId?: string;
  
  // Execution
  retries: number;
  maxRetries: number;
  timeout?: number;
  
  // Results
  result?: unknown;
  error?: string;
  
  // Metadata
  metadata: Record<string, unknown>;
  
  // Timestamps
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  updatedAt: Date;
}

// ============================================
// AGENT STATE (Cognitive State Manager)
// ============================================

export type AgentStatus = 
  | 'idle'
  | 'thinking'
  | 'planning'
  | 'executing'
  | 'waiting'
  | 'reflecting'
  | 'error';

export interface AgentState {
  // Identity
  id: string;
  name: string;
  version: string;
  
  // Current State
  status: AgentStatus;
  currentGoal?: string;
  currentTaskId?: string;
  
  // Cognitive State
  perception: PerceptionState;
  reasoning: ReasoningState;
  
  // Memory References
  memoryRefs: MemoryReferences;
  
  // Context
  contextWindow: ContextWindowState;
  
  // SubAgents
  activeSubAgents: string[];
  
  // Metrics
  metrics: AgentMetrics;
  
  // Timestamps
  lastActivity: Date;
  createdAt: Date;
}

export interface PerceptionState {
  lastInput?: string;
  observations: Observation[];
  attention: string[]; // What the agent is focusing on
}

export interface Observation {
  id: string;
  type: 'input' | 'tool_result' | 'memory' | 'internal' | 'external';
  content: string;
  timestamp: Date;
  relevance: number; // 0-1
}

export interface ReasoningState {
  currentThought?: string;
  reasoningChain: ReasoningStep[];
  decision?: Decision;
}

export interface ReasoningStep {
  id: string;
  type: 'observe' | 'think' | 'plan' | 'act' | 'reflect';
  content: string;
  timestamp: Date;
}

export interface Decision {
  id: string;
  type: 'tool_call' | 'task_delegate' | 'task_create' | 'wait' | 'complete';
  action: string;
  parameters: Record<string, unknown>;
  confidence: number; // 0-1
  reasoning: string;
}

export interface MemoryReferences {
  workingMemoryId?: string;
  shortTermIds: string[];
  longTermQuery?: string;
}

export interface ContextWindowState {
  maxTokens: number;
  currentTokens: number;
  compressionRatio: number;
  lastCompression?: Date;
}

export interface AgentMetrics {
  tasksCompleted: number;
  tasksFailed: number;
  toolsCalled: number;
  llmCalls: number;
  totalTokens: number;
  averageLatency: number;
}

// ============================================
// MEMORY SYSTEM
// ============================================

export type MemoryType = 'working' | 'short_term' | 'long_term' | 'episodic';

export interface MemoryEntry {
  id: string;
  type: MemoryType;
  content: string;
  embedding?: number[];
  
  // Importance & Relevance
  importance: number; // 0-1
  relevance?: number; // Computed at retrieval time
  
  // Associations
  taskId?: string;
  agentId?: string;
  tags: string[];
  
  // Decay
  accessCount: number;
  lastAccessed: Date;
  decayFactor: number;
  
  // Timestamps
  createdAt: Date;
  expiresAt?: Date;
}

export interface WorkingMemory {
  id: string;
  entries: MemoryEntry[];
  capacity: number;
  currentSize: number;
  
  // Focus
  focusItems: string[]; // Memory IDs currently in focus
  attentionWeight: Map<string, number>;
}

// ============================================
// EXECUTION SYSTEM
// ============================================

export interface ExecutionResult {
  success: boolean;
  result?: unknown;
  error?: ExecutionError;
  duration: number;
  retries: number;
}

export interface ExecutionError {
  code: string;
  message: string;
  recoverable: boolean;
  retryAfter?: number;
}

export interface ExecutionContext {
  taskId: string;
  timeout: number;
  retries: number;
  currentAttempt: number;
  startedAt: Date;
}

// ============================================
// TOOL SYSTEM
// ============================================

export interface Tool {
  id: string;
  name: string;
  description: string;
  parameters: ToolParameter[];
  execute: (params: Record<string, unknown>) => Promise<unknown>;
  timeout?: number;
  requiresConfirmation?: boolean;
}

export interface ToolParameter {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  required: boolean;
  description?: string;
  default?: unknown;
}

export interface ToolCall {
  id: string;
  toolId: string;
  parameters: Record<string, unknown>;
  status: 'pending' | 'running' | 'completed' | 'failed';
  result?: unknown;
  error?: string;
  timestamp: Date;
}

// ============================================
// PLANNING SYSTEM
// ============================================

export interface Plan {
  id: string;
  goal: string;
  tasks: string[]; // Task IDs in execution order
  taskGraph: TaskGraph;
  status: 'draft' | 'approved' | 'executing' | 'completed' | 'failed';
  createdAt: Date;
  updatedAt: Date;
}

export interface TaskGraph {
  nodes: TaskGraphNode[];
  edges: TaskGraphEdge[];
}

export interface TaskGraphNode {
  taskId: string;
  dependencies: string[];
  dependents: string[];
}

export interface TaskGraphEdge {
  from: string;
  to: string;
  type: 'depends_on' | 'enables' | 'parallel_with';
}

// ============================================
// SUB-AGENT SYSTEM
// ============================================

export interface SubAgent {
  id: string;
  name: string;
  type: 'worker' | 'specialist' | 'coordinator';
  status: AgentStatus;
  capabilities: string[];
  currentTaskId?: string;
  parentAgentId: string;
  
  // Communication
  inbox: AgentMessage[];
  outbox: AgentMessage[];
  
  createdAt: Date;
}

export interface AgentMessage {
  id: string;
  from: string;
  to: string;
  type: 'task' | 'result' | 'query' | 'notification' | 'error';
  payload: unknown;
  timestamp: Date;
}

// ============================================
// LLM GATEWAY
// ============================================

export interface LLMRequest {
  id: string;
  messages: LLMMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  stopSequences?: string[];
  metadata: Record<string, unknown>;
}

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  name?: string;
  toolCallId?: string;
}

export interface LLMResponse {
  id: string;
  requestId: string;
  content: string;
  toolCalls?: ToolCall[];
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  model: string;
  latency: number;
}

export interface LLMGatewayConfig {
  defaultModel: string;
  fallbackModels: string[];
  maxRetries: number;
  timeout: number;
  cacheEnabled: boolean;
  cacheTTL: number;
}
