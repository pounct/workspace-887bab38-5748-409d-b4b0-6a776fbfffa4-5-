/**
 * Phoenix v4 - Agent State
 * 
 * The cognitive state manager - the foundation of agent intelligence.
 * Manages the complete state lifecycle of the agent.
 */

import type {
  AgentState,
  AgentStatus,
  AgentMetrics,
  PerceptionState,
  ReasoningState,
  MemoryReferences,
  ContextWindowState,
  Observation,
  ReasoningStep,
  Decision,
} from '../types';

export class AgentStateManager {
  private state: AgentState;
  private stateHistory: AgentState[] = [];
  private maxHistorySize = 100;
  private listeners: Set<(state: AgentState) => void> = new Set();

  constructor(id: string = 'phoenix-main', name: string = 'Phoenix') {
    this.state = this.createInitialState(id, name);
  }

  private createInitialState(id: string, name: string): AgentState {
    return {
      id,
      name,
      version: '4.0.0',
      
      status: 'idle',
      currentGoal: undefined,
      currentTaskId: undefined,
      
      perception: {
        observations: [],
        attention: [],
      },
      
      reasoning: {
        reasoningChain: [],
      },
      
      memoryRefs: {
        shortTermIds: [],
      },
      
      contextWindow: {
        maxTokens: 4096,
        currentTokens: 0,
        compressionRatio: 1.0,
      },
      
      activeSubAgents: [],
      
      metrics: {
        tasksCompleted: 0,
        tasksFailed: 0,
        toolsCalled: 0,
        llmCalls: 0,
        totalTokens: 0,
        averageLatency: 0,
      },
      
      lastActivity: new Date(),
      createdAt: new Date(),
    };
  }

  // ============================================
  // STATE GETTERS
  // ============================================

  getState(): AgentState {
    return { ...this.state };
  }

  getStatus(): AgentStatus {
    return this.state.status;
  }

  getCurrentGoal(): string | undefined {
    return this.state.currentGoal;
  }

  getCurrentTaskId(): string | undefined {
    return this.state.currentTaskId;
  }

  getMetrics(): AgentMetrics {
    return { ...this.state.metrics };
  }

  getPerception(): PerceptionState {
    return { ...this.state.perception };
  }

  getReasoning(): ReasoningState {
    return { ...this.state.reasoning };
  }

  // ============================================
  // STATE TRANSITIONS
  // ============================================

  setStatus(status: AgentStatus): void {
    this.snapshotState();
    this.state.status = status;
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  setCurrentGoal(goal: string | undefined): void {
    this.snapshotState();
    this.state.currentGoal = goal;
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  setCurrentTask(taskId: string | undefined): void {
    this.snapshotState();
    this.state.currentTaskId = taskId;
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  // ============================================
  // PERCEPTION MANAGEMENT
  // ============================================

  addObservation(observation: Omit<Observation, 'id' | 'timestamp'>): void {
    this.snapshotState();
    
    const newObservation: Observation = {
      ...observation,
      id: this.generateId(),
      timestamp: new Date(),
    };
    
    // Keep last 50 observations
    this.state.perception.observations.push(newObservation);
    if (this.state.perception.observations.length > 50) {
      this.state.perception.observations.shift();
    }
    
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  setAttention(items: string[]): void {
    this.snapshotState();
    this.state.perception.attention = items;
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  updateLastInput(input: string): void {
    this.snapshotState();
    this.state.perception.lastInput = input;
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  // ============================================
  // REASONING MANAGEMENT
  // ============================================

  addReasoningStep(step: Omit<ReasoningStep, 'id' | 'timestamp'>): void {
    this.snapshotState();
    
    const newStep: ReasoningStep = {
      ...step,
      id: this.generateId(),
      timestamp: new Date(),
    };
    
    // Keep last 100 reasoning steps
    this.state.reasoning.reasoningChain.push(newStep);
    if (this.state.reasoning.reasoningChain.length > 100) {
      this.state.reasoning.reasoningChain.shift();
    }
    
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  setCurrentThought(thought: string | undefined): void {
    this.snapshotState();
    this.state.reasoning.currentThought = thought;
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  setDecision(decision: Decision | undefined): void {
    this.snapshotState();
    this.state.reasoning.decision = decision;
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  // ============================================
  // MEMORY REFERENCES
  // ============================================

  updateMemoryRefs(refs: Partial<MemoryReferences>): void {
    this.snapshotState();
    this.state.memoryRefs = {
      ...this.state.memoryRefs,
      ...refs,
    };
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  // ============================================
  // CONTEXT WINDOW
  // ============================================

  updateContextWindow(window: Partial<ContextWindowState>): void {
    this.snapshotState();
    this.state.contextWindow = {
      ...this.state.contextWindow,
      ...window,
    };
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  // ============================================
  // SUB-AGENTS
  // ============================================

  addSubAgent(agentId: string): void {
    this.snapshotState();
    if (!this.state.activeSubAgents.includes(agentId)) {
      this.state.activeSubAgents.push(agentId);
    }
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  removeSubAgent(agentId: string): void {
    this.snapshotState();
    this.state.activeSubAgents = this.state.activeSubAgents.filter(
      id => id !== agentId
    );
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  // ============================================
  // METRICS
  // ============================================

  incrementMetric(metric: keyof AgentMetrics, value: number = 1): void {
    this.snapshotState();
    this.state.metrics[metric] += value;
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  updateAverageLatency(duration: number): void {
    this.snapshotState();
    const totalCalls = this.state.metrics.llmCalls;
    const currentAvg = this.state.metrics.averageLatency;
    
    this.state.metrics.averageLatency = 
      (currentAvg * (totalCalls - 1) + duration) / totalCalls;
    
    this.state.lastActivity = new Date();
    this.notifyListeners();
  }

  // ============================================
  // STATE PERSISTENCE
  // ============================================

  private snapshotState(): void {
    this.stateHistory.push({ ...this.state });
    
    if (this.stateHistory.length > this.maxHistorySize) {
      this.stateHistory.shift();
    }
  }

  getHistory(): AgentState[] {
    return [...this.stateHistory];
  }

  rollback(steps: number = 1): boolean {
    if (this.stateHistory.length < steps) {
      return false;
    }
    
    for (let i = 0; i < steps; i++) {
      const previousState = this.stateHistory.pop();
      if (previousState) {
        this.state = previousState;
      }
    }
    
    this.notifyListeners();
    return true;
  }

  reset(): void {
    this.snapshotState();
    this.state = this.createInitialState(this.state.id, this.state.name);
    this.notifyListeners();
  }

  // ============================================
  // LISTENERS
  // ============================================

  subscribe(listener: (state: AgentState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners(): void {
    this.listeners.forEach(listener => listener(this.state));
  }

  // ============================================
  // UTILITIES
  // ============================================

  private generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  // Serialization
  toJSON(): string {
    return JSON.stringify(this.state);
  }

  fromJSON(json: string): void {
    try {
      const parsed = JSON.parse(json);
      this.state = {
        ...parsed,
        lastActivity: new Date(parsed.lastActivity),
        createdAt: new Date(parsed.createdAt),
      };
      this.notifyListeners();
    } catch (error) {
      console.error('Failed to parse agent state:', error);
    }
  }
}

// Singleton instance
let agentStateInstance: AgentStateManager | null = null;

export function getAgentState(): AgentStateManager {
  if (!agentStateInstance) {
    agentStateInstance = new AgentStateManager();
  }
  return agentStateInstance;
}

export function createAgentState(id: string, name: string): AgentStateManager {
  return new AgentStateManager(id, name);
}
