/**
 * Phoenix v4 - Agent Core
 * 
 * THE BRAIN - Integrates all cognitive components into a unified agent.
 * 
 * Phase 2 Update: Now with ACTION CAPABILITY via Tool System.
 */

import type {
  AgentState,
  Task,
  Decision,
  LLMMessage,
} from '../types';
import { AgentStateManager, getAgentState } from './agent_state';
import { TaskManager, getTaskManager, type TaskCreateOptions } from '../tasks/task_manager';
import { ReasoningLoop, createReasoningLoop } from './reasoning_loop';
import { MemoryManager, getMemoryManager, type MemoryEntry } from '../memory/memory_manager';
import { ContextManager, getContextManager } from '../context/context_manager';

// Phase 2: Action Layer
import { ToolRegistry, getToolRegistry } from '../tools/tool_registry';
import { ToolExecutor, getToolExecutor, type ToolResult } from '../tools/tool_executor';
import { Planner, getPlanner, type Plan, type PlanStep } from '../planning/planner';
import { TaskDecomposer, getTaskDecomposer } from '../planning/task_decomposer';
import { registerBasicTools } from '../tools/basic';

// ============================================
// PHOENIX AGENT CONFIG
// ============================================

export interface PhoenixAgentConfig {
  id: string;
  name: string;
  maxReasoningIterations: number;
  memoryConfig?: {
    workingMemoryCapacity?: number;
    shortTermMaxEntries?: number;
  };
  contextConfig?: {
    maxTokens?: number;
  };
  toolConfig?: {
    defaultTimeout?: number;
    maxRetries?: number;
  };
}

const DEFAULT_CONFIG: Omit<PhoenixAgentConfig, 'id' | 'name'> = {
  maxReasoningIterations: 10,
};

// ============================================
// PHOENIX AGENT CLASS
// ============================================

export class PhoenixAgent {
  private config: PhoenixAgentConfig;
  
  // Core components (Phase 1)
  private stateManager: AgentStateManager;
  private taskManager: TaskManager;
  private reasoningLoop: ReasoningLoop;
  private memoryManager: MemoryManager;
  private contextManager: ContextManager;
  
  // Action layer (Phase 2)
  private toolRegistry: ToolRegistry;
  private toolExecutor: ToolExecutor;
  private planner: Planner;
  private taskDecomposer: TaskDecomposer;
  
  // Current execution state
  private currentPlan: Plan | null = null;
  
  // External handlers
  private llmHandler?: (messages: LLMMessage[]) => Promise<string>;
  
  private isInitialized: boolean = false;

  constructor(config: Partial<PhoenixAgentConfig> & { id: string; name: string }) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    
    // Initialize Phase 1 components
    this.stateManager = getAgentState();
    this.taskManager = getTaskManager();
    this.memoryManager = getMemoryManager(this.config.memoryConfig);
    this.contextManager = getContextManager(this.config.contextConfig);
    
    // Initialize Phase 2 components
    this.toolRegistry = getToolRegistry();
    this.toolExecutor = getToolExecutor(this.config.toolConfig);
    this.planner = getPlanner();
    this.taskDecomposer = getTaskDecomposer();
    
    // Initialize reasoning loop
    this.reasoningLoop = createReasoningLoop({
      maxIterations: this.config.maxReasoningIterations,
    });
    
    this.setupReasoningCallbacks();
    this.isInitialized = true;
  }

  // ============================================
  // INITIALIZATION
  // ============================================

  private setupReasoningCallbacks(): void {
    this.reasoningLoop.setPerceiveHandler(async () => this.perceive());
    this.reasoningLoop.setThinkHandler(async (ctx) => this.think(ctx));
    this.reasoningLoop.setPlanHandler(async (ctx) => this.plan(ctx));
    this.reasoningLoop.setActHandler(async (decision) => this.act(decision));
    this.reasoningLoop.setReflectHandler(async (ctx) => this.reflect(ctx));
    this.reasoningLoop.setStoreHandler(async (ctx) => this.store(ctx));
  }

  async initialize(): Promise<void> {
    this.stateManager.setStatus('idle');
    
    // Register basic tools
    registerBasicTools();
    
    // Add system prompt to context
    this.contextManager.addSystemPrompt(this.getSystemPrompt());
    
    // Initialize working memory with agent identity
    this.memoryManager.addToWorkingMemory({
      type: 'working',
      content: `I am ${this.config.name}, an autonomous cognitive agent with tool capabilities.`,
      importance: 0.9,
      tags: ['identity', 'self'],
    });
    
    // Store available tools in memory
    const toolList = this.toolRegistry.getToolDescriptions();
    this.memoryManager.addToWorkingMemory({
      type: 'working',
      content: `Available tools:\n${toolList}`,
      importance: 0.8,
      tags: ['tools', 'capabilities'],
    });
  }

  async shutdown(): Promise<void> {
    this.stateManager.setStatus('idle');
    this.memoryManager.consolidate();
  }

  reset(): void {
    this.stateManager.reset();
    this.memoryManager.clear();
    this.contextManager.reset();
    this.currentPlan = null;
  }

  // ============================================
  // MAIN INTERFACE
  // ============================================

  async process(goal: string): Promise<AgentResult> {
    const startTime = Date.now();
    
    try {
      // Update state
      this.stateManager.setCurrentGoal(goal);
      this.stateManager.updateLastInput(goal);
      this.stateManager.setStatus('thinking');
      
      // Add to context
      this.contextManager.addUserInput(goal);
      
      // Store in memory
      this.memoryManager.storeInShortTerm({
        type: 'short_term',
        content: `Goal: ${goal}`,
        importance: 0.8,
        tags: ['goal', 'input'],
      });
      
      // Create main task
      const mainTask = this.taskManager.createTask({
        goal,
        priority: 'high',
      });
      this.stateManager.setCurrentTask(mainTask.id);
      
      // Decompose goal if needed
      const decomposition = this.taskDecomposer.decompose(goal);
      if (decomposition.subgoals.length > 1) {
        this.stateManager.addReasoningStep({
          type: 'plan',
          content: `Decomposed goal into ${decomposition.subgoals.length} subtasks`,
        });
      }
      
      // Create plan
      this.currentPlan = this.planner.plan(goal);
      
      // Run reasoning loop
      const result = await this.reasoningLoop.run(goal);
      
      // Complete task
      this.taskManager.completeTask(mainTask.id, result);
      this.stateManager.incrementMetric('tasksCompleted');
      
      // Update metrics
      const duration = Date.now() - startTime;
      this.stateManager.updateAverageLatency(duration);
      
      return {
        success: true,
        decision: result.decision,
        task: this.taskManager.getTask(mainTask.id),
        duration,
        iterations: this.reasoningLoop.getStatus().iteration,
        plan: this.currentPlan,
      };
      
    } catch (error) {
      this.stateManager.setStatus('error');
      this.stateManager.incrementMetric('tasksFailed');
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        duration: Date.now() - startTime,
        iterations: this.reasoningLoop.getStatus().iteration,
      };
    }
  }

  // ============================================
  // EXECUTE PLAN (Direct execution)
  // ============================================

  async executePlan(plan: Plan): Promise<PlanExecutionResult> {
    const results: Array<{ step: PlanStep; result?: ToolResult; error?: string }> = [];
    
    for (const step of plan.steps) {
      // Check dependencies
      const depsComplete = step.dependencies.every(depId => {
        const depResult = results.find(r => r.step.id === depId);
        return depResult && !depResult.error;
      });
      
      if (!depsComplete) {
        results.push({
          step,
          error: 'Dependencies not satisfied',
        });
        continue;
      }
      
      // Execute step
      if (step.toolName) {
        try {
          const result = await this.toolExecutor.execute(
            step.toolName,
            step.toolInput || {}
          );
          results.push({ step, result });
          
          // Store result in memory
          this.memoryManager.storeInShortTerm({
            type: 'short_term',
            content: `Step "${step.description}": ${JSON.stringify(result.output)}`,
            importance: 0.6,
            tags: ['execution', step.toolName],
            taskId: this.stateManager.getCurrentTaskId(),
          });
        } catch (error) {
          results.push({
            step,
            error: error instanceof Error ? error.message : 'Execution failed',
          });
        }
      } else {
        // No tool assigned - mark as completed conceptually
        results.push({
          step,
          result: {
            toolName: 'none',
            input: {},
            output: { success: true, message: 'Conceptual step completed' },
            duration: 0,
            timestamp: new Date(),
            attempt: 1,
          },
        });
      }
    }
    
    const success = results.every(r => !r.error);
    
    return {
      plan,
      results,
      success,
      completedSteps: results.filter(r => !r.error).length,
      failedSteps: results.filter(r => r.error).length,
    };
  }

  // ============================================
  // COGNITIVE METHODS (OODA Loop)
  // ============================================

  private async perceive(): Promise<AgentObservation[]> {
    const observations: AgentObservation[] = [];
    
    // Get recent memory
    const recentMemory = this.memoryManager.getWorkingMemory();
    for (const entry of recentMemory) {
      observations.push({
        id: entry.id,
        type: 'memory',
        content: entry.content,
        timestamp: entry.createdAt,
        relevance: entry.importance,
      });
    }
    
    // Get current task status
    const currentTaskId = this.stateManager.getCurrentTaskId();
    if (currentTaskId) {
      const task = this.taskManager.getTask(currentTaskId);
      if (task) {
        observations.push({
          id: `task-${task.id}`,
          type: 'internal',
          content: `Current task: ${task.goal} (${task.status})`,
          timestamp: new Date(),
          relevance: 0.9,
        });
        
        // Add step observations
        for (const step of task.steps) {
          observations.push({
            id: step.id,
            type: 'internal',
            content: `Step: ${step.description} (${step.status})`,
            timestamp: new Date(),
            relevance: 0.7,
          });
        }
      }
    }
    
    // Get available tools
    const tools = this.toolRegistry.listNames();
    observations.push({
      id: 'tools-available',
      type: 'internal',
      content: `Available tools: ${tools.join(', ')}`,
      timestamp: new Date(),
      relevance: 0.5,
    });
    
    return observations;
  }

  private async think(context: AgentReasoningContext): Promise<string> {
    const memoryContext = this.memoryManager.buildContext({
      query: context.goal,
      maxTokens: 500,
    });
    
    const availableTools = this.toolRegistry.listNames();
    
    const thought = `Analyzing goal: "${context.goal}". ` +
      `Working memory: ${memoryContext.sources.working} items. ` +
      `Available tools: ${availableTools.length}. ` +
      `Determining best approach using available capabilities.`;
    
    this.memoryManager.addToWorkingMemory({
      type: 'working',
      content: thought,
      importance: 0.6,
      tags: ['reasoning', 'thought'],
    });
    
    return thought;
  }

  private async plan(context: AgentReasoningContext): Promise<string[]> {
    // Use the planner to create a proper plan
    this.currentPlan = this.planner.plan(context.goal);
    
    const steps = this.currentPlan.steps.map(s => s.description);
    
    // Create subtasks in task manager
    const currentTaskId = this.stateManager.getCurrentTaskId();
    if (currentTaskId && steps.length > 0) {
      this.taskManager.decomposeTask(currentTaskId, steps);
    }
    
    // Store plan in memory
    this.memoryManager.addToWorkingMemory({
      type: 'working',
      content: `Plan: ${steps.join(' → ')}`,
      importance: 0.8,
      tags: ['plan', 'steps'],
    });
    
    return steps;
  }

  private async act(decision: Decision): Promise<unknown> {
    this.stateManager.setStatus('executing');
    
    switch (decision.type) {
      case 'tool_call':
        return this.executeTool(decision.action, decision.parameters);
      
      case 'task_delegate':
        return this.delegateTask(decision.parameters);
      
      case 'task_create':
        return this.createNewTask(decision.parameters);
      
      case 'complete':
        return { completed: true, result: decision.parameters };
      
      case 'wait':
        return { waiting: true, reason: decision.reasoning };
      
      default:
        // Try to find a matching tool
        const tools = this.toolRegistry.findByCapability(decision.action);
        if (tools.length > 0) {
          return this.executeTool(tools[0].name, decision.parameters);
        }
        return { unknown: true, action: decision.action };
    }
  }

  private async reflect(context: AgentReasoningContext): Promise<string> {
    const state = this.stateManager.getState();
    const metrics = state.metrics;
    
    const reflection = 
      `Reflection: Completed ${metrics.tasksCompleted} tasks. ` +
      `Tools called: ${metrics.toolsCalled}. ` +
      `Iteration: ${this.reasoningLoop.getStatus().iteration}. ` +
      `Memory: ${this.memoryManager.getStats().workingMemory.utilization.toFixed(0)}% utilized. ` +
      `Plan progress: ${this.currentPlan?.steps.filter(s => s.status === 'completed').length || 0}/${this.currentPlan?.steps.length || 0} steps.`;
    
    this.memoryManager.storeEpisode({
      type: 'episodic',
      content: reflection,
      importance: 0.5,
      tags: ['reflection', 'meta'],
      taskId: this.stateManager.getCurrentTaskId(),
    });
    
    return reflection;
  }

  private async store(context: AgentReasoningContext): Promise<void> {
    this.memoryManager.consolidate();
    
    this.memoryManager.storeEpisode({
      type: 'episodic',
      content: `Processed goal: ${context.goal}`,
      importance: 0.7,
      tags: ['goal', 'processed'],
      taskId: this.stateManager.getCurrentTaskId(),
    });
  }

  // ============================================
  // TOOL EXECUTION
  // ============================================

  registerTool(name: string, handler: (params: Record<string, unknown>) => Promise<unknown>): void {
    // Create a simple tool wrapper
    this.toolRegistry.register({
      name,
      description: `Custom tool: ${name}`,
      execute: async (input) => {
        try {
          const result = await handler(input);
          return { success: true, result };
        } catch (error) {
          return { 
            success: false, 
            error: error instanceof Error ? error.message : 'Unknown error' 
          };
        }
      },
    });
  }

  private async executeTool(name: string, params: Record<string, unknown>): Promise<unknown> {
    try {
      const result = await this.toolExecutor.execute(name, params);
      
      // Store tool result
      this.memoryManager.storeInShortTerm({
        type: 'short_term',
        content: `Tool ${name} result: ${JSON.stringify(result.output)}`,
        importance: 0.6,
        tags: ['tool', name],
        taskId: this.stateManager.getCurrentTaskId(),
      });
      
      this.stateManager.incrementMetric('toolsCalled');
      
      return result.output;
    } catch (error) {
      this.memoryManager.storeInShortTerm({
        type: 'short_term',
        content: `Tool ${name} error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        importance: 0.7,
        tags: ['tool', 'error', name],
        taskId: this.stateManager.getCurrentTaskId(),
      });
      
      throw error;
    }
  }

  // ============================================
  // TASK DELEGATION (for sub-agents)
  // ============================================

  private async delegateTask(params: Record<string, unknown>): Promise<unknown> {
    return {
      delegated: true,
      note: 'SubAgentManager not yet implemented (Phase 4)',
      params,
    };
  }

  private createNewTask(params: Record<string, unknown>): Task {
    return this.taskManager.createTask({
      goal: params.goal as string || 'Untitled task',
      priority: (params.priority as TaskCreateOptions['priority']) || 'normal',
      description: params.description as string,
    });
  }

  // ============================================
  // LLM INTEGRATION
  // ============================================

  setLLMHandler(handler: (messages: LLMMessage[]) => Promise<string>): void {
    this.llmHandler = handler;
  }

  private getSystemPrompt(): string {
    return `You are ${this.config.name}, an autonomous cognitive agent with tool capabilities.

Your cognitive architecture:
- AgentState: Manages your current state and goals
- TaskManager: Handles task decomposition and execution
- ReasoningLoop: Your OODA (Observe-Orient-Decide-Act) cycle
- MemoryManager: Short-term, working, and long-term memory
- ContextManager: Manages your context window

Your action capabilities:
- ToolRegistry: ${this.toolRegistry.size()} tools available
- Planner: Creates execution plans
- TaskDecomposer: Breaks down complex goals

You process goals through: Perceive → Think → Plan → Act → Reflect → Store

Always:
1. Decompose complex goals into manageable steps
2. Select appropriate tools for each step
3. Track your progress through tasks
4. Store important information in memory
5. Reflect on your actions and learn`;
  }

  // ============================================
  // STATE ACCESS
  // ============================================

  getState(): AgentState {
    return this.stateManager.getState();
  }

  getTasks(): Task[] {
    return this.taskManager.getAllTasks();
  }

  getMemory(): { working: MemoryEntry[]; stats: ReturnType<MemoryManager['getStats']> } {
    return {
      working: this.memoryManager.getWorkingMemory(),
      stats: this.memoryManager.getStats(),
    };
  }

  getContext(): ReturnType<ContextManager['buildContext']> {
    return this.contextManager.buildContext();
  }

  getMetrics(): AgentState['metrics'] {
    return this.stateManager.getMetrics();
  }

  getPlan(): Plan | null {
    return this.currentPlan;
  }

  getAvailableTools(): string[] {
    return this.toolRegistry.listNames();
  }

  // ============================================
  // SUBSCRIPTIONS
  // ============================================

  subscribeToState(listener: (state: AgentState) => void): () => void {
    return this.stateManager.subscribe(listener);
  }

  subscribeToTasks(listener: (event: unknown) => void): () => void {
    return this.taskManager.subscribe(listener as Parameters<TaskManager['subscribe']>[0]);
  }

  subscribeToMemory(listener: (event: unknown) => void): () => void {
    return this.memoryManager.subscribe(listener as Parameters<MemoryManager['subscribe']>[0]);
  }
}

// ============================================
// TYPES
// ============================================

export interface AgentResult {
  success: boolean;
  decision?: Decision;
  task?: Task;
  error?: string;
  duration: number;
  iterations: number;
  plan?: Plan;
}

export interface PlanExecutionResult {
  plan: Plan;
  results: Array<{ step: PlanStep; result?: ToolResult; error?: string }>;
  success: boolean;
  completedSteps: number;
  failedSteps: number;
}

export interface AgentObservation {
  id: string;
  type: 'memory' | 'internal' | 'external' | 'input';
  content: string;
  timestamp: Date;
  relevance: number;
}

export interface AgentReasoningContext {
  goal: string;
  currentTask?: string;
  recentObservations: AgentObservation[];
  memoryContext?: string;
}

// Singleton
let phoenixInstance: PhoenixAgent | null = null;

export function getPhoenix(config?: Partial<PhoenixAgentConfig> & { id: string; name: string }): PhoenixAgent {
  if (!phoenixInstance) {
    phoenixInstance = new PhoenixAgent(config || { id: 'phoenix-main', name: 'Phoenix' });
  }
  return phoenixInstance;
}

export function createPhoenix(config: Partial<PhoenixAgentConfig> & { id: string; name: string }): PhoenixAgent {
  return new PhoenixAgent(config);
}
