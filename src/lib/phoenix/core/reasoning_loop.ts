/**
 * Phoenix v4 - Reasoning Loop
 * 
 * THE COGNITIVE CORE - Transforms Phoenix from tool router to autonomous agent.
 * 
 * Implements OODA Loop (Observe-Orient-Decide-Act) + ReAct Pattern (Reason-Act).
 * 
 * Cognitive Cycle:
 *   Perceive → Think → Plan → Act → Reflect → Store
 */

import type { 
  Decision, 
  Observation,
  ReasoningStep,
} from '../types';
import { AgentStateManager, getAgentState } from './agent_state';
import { TaskManager, getTaskManager } from '../tasks/task_manager';

// ============================================
// REASONING LOOP INTERFACE
// ============================================

export interface ReasoningLoopConfig {
  maxIterations: number;
  reflectionFrequency: number; // Reflect every N iterations
  enableSelfCorrection: boolean;
  enableMemoryIntegration: boolean;
}

export interface ReasoningContext {
  goal: string;
  currentTask?: string;
  recentObservations: Observation[];
  memoryContext?: string;
  toolContext?: string;
}

export interface ReasoningResult {
  decision: Decision;
  shouldContinue: boolean;
  needsReflection: boolean;
  context: ReasoningContext;
}

// ============================================
// COGNITIVE PHASES
// ============================================

type CognitivePhase = 'perceive' | 'think' | 'plan' | 'act' | 'reflect' | 'store';

interface PhaseResult {
  success: boolean;
  output?: unknown;
  error?: string;
  nextPhase?: CognitivePhase;
}

// ============================================
// REASONING LOOP CLASS
// ============================================

export class ReasoningLoop {
  private agentState: AgentStateManager;
  private taskManager: TaskManager;
  private config: ReasoningLoopConfig;
  private currentIteration: number = 0;
  private isRunning: boolean = false;
  private phaseHandlers: Map<CognitivePhase, () => Promise<PhaseResult>>;
  
  // Callbacks for external integration
  private onPerceive?: () => Promise<Observation[]>;
  private onThink?: (context: ReasoningContext) => Promise<string>;
  private onPlan?: (context: ReasoningContext) => Promise<string[]>;
  private onAct?: (decision: Decision) => Promise<unknown>;
  private onReflect?: (context: ReasoningContext) => Promise<string>;
  private onStore?: (context: ReasoningContext) => Promise<void>;

  constructor(config?: Partial<ReasoningLoopConfig>) {
    this.agentState = getAgentState();
    this.taskManager = getTaskManager();
    
    this.config = {
      maxIterations: config?.maxIterations || 10,
      reflectionFrequency: config?.reflectionFrequency || 3,
      enableSelfCorrection: config?.enableSelfCorrection || true,
      enableMemoryIntegration: config?.enableMemoryIntegration || true,
    };

    // Initialize phase handlers
    this.phaseHandlers = new Map([
      ['perceive', this.perceivePhase.bind(this)],
      ['think', this.thinkPhase.bind(this)],
      ['plan', this.planPhase.bind(this)],
      ['act', this.actPhase.bind(this)],
      ['reflect', this.reflectPhase.bind(this)],
      ['store', this.storePhase.bind(this)],
    ]);
  }

  // ============================================
  // CALLBACK REGISTRATION
  // ============================================

  setPerceiveHandler(handler: () => Promise<Observation[]>): void {
    this.onPerceive = handler;
  }

  setThinkHandler(handler: (context: ReasoningContext) => Promise<string>): void {
    this.onThink = handler;
  }

  setPlanHandler(handler: (context: ReasoningContext) => Promise<string[]>): void {
    this.onPlan = handler;
  }

  setActHandler(handler: (decision: Decision) => Promise<unknown>): void {
    this.onAct = handler;
  }

  setReflectHandler(handler: (context: ReasoningContext) => Promise<string>): void {
    this.onReflect = handler;
  }

  setStoreHandler(handler: (context: ReasoningContext) => Promise<void>): void {
    this.onStore = handler;
  }

  // ============================================
  // MAIN LOOP
  // ============================================

  async run(goal: string): Promise<ReasoningResult> {
    if (this.isRunning) {
      throw new Error('Reasoning loop is already running');
    }

    this.isRunning = true;
    this.currentIteration = 0;
    
    // Initialize state
    this.agentState.setCurrentGoal(goal);
    this.agentState.setStatus('thinking');

    let currentPhase: CognitivePhase = 'perceive';
    let shouldContinue = true;
    let finalDecision: Decision | undefined;

    try {
      while (shouldContinue && this.currentIteration < this.config.maxIterations) {
        this.currentIteration++;
        
        // Execute current phase
        const handler = this.phaseHandlers.get(currentPhase);
        if (!handler) {
          throw new Error(`Unknown phase: ${currentPhase}`);
        }

        const result = await handler();

        if (!result.success) {
          this.agentState.addReasoningStep({
            type: 'think',
            content: `Phase ${currentPhase} failed: ${result.error}`,
          });
        }

        // Determine next phase
        if (result.nextPhase) {
          currentPhase = result.nextPhase;
        }

        // Check if we should continue
        if (result.output && this.isDecision(result.output)) {
          finalDecision = result.output as Decision;
          
          if (finalDecision.type === 'complete' || finalDecision.type === 'wait') {
            shouldContinue = false;
          }
        }

        // Check for reflection
        const needsReflection = this.currentIteration % this.config.reflectionFrequency === 0;
        if (needsReflection && shouldContinue) {
          currentPhase = 'reflect';
        }
      }

      // Final store
      await this.storePhase();

    } finally {
      this.isRunning = false;
      this.agentState.setStatus('idle');
    }

    return {
      decision: finalDecision || this.createDefaultDecision(goal),
      shouldContinue: false,
      needsReflection: false,
      context: this.buildContext(goal),
    };
  }

  // ============================================
  // COGNITIVE PHASES
  // ============================================

  private async perceivePhase(): Promise<PhaseResult> {
    this.agentState.setStatus('thinking');
    
    try {
      let observations: Observation[] = [];

      // Call external perceive handler if set
      if (this.onPerceive) {
        observations = await this.onPerceive();
      } else {
        // Default perception
        observations = await this.defaultPerceive();
      }

      // Add observations to state
      for (const obs of observations) {
        this.agentState.addObservation(obs);
      }

      this.agentState.addReasoningStep({
        type: 'observe',
        content: `Observed ${observations.length} items`,
      });

      return {
        success: true,
        output: observations,
        nextPhase: 'think',
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Perception failed',
        nextPhase: 'think', // Continue even if perception fails
      };
    }
  }

  private async thinkPhase(): Promise<PhaseResult> {
    this.agentState.setStatus('thinking');
    
    try {
      const context = this.buildContext(this.agentState.getCurrentGoal() || '');
      
      let thought: string;
      
      if (this.onThink) {
        thought = await this.onThink(context);
      } else {
        thought = await this.defaultThink(context);
      }

      this.agentState.setCurrentThought(thought);
      
      this.agentState.addReasoningStep({
        type: 'think',
        content: thought,
      });

      return {
        success: true,
        output: thought,
        nextPhase: 'plan',
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Thinking failed',
        nextPhase: 'plan',
      };
    }
  }

  private async planPhase(): Promise<PhaseResult> {
    this.agentState.setStatus('planning');
    
    try {
      const context = this.buildContext(this.agentState.getCurrentGoal() || '');
      
      let steps: string[];
      
      if (this.onPlan) {
        steps = await this.onPlan(context);
      } else {
        steps = await this.defaultPlan(context);
      }

      // Create or update task
      const currentTask = this.agentState.getCurrentTaskId();
      if (currentTask) {
        const task = this.taskManager.getTask(currentTask);
        if (task) {
          for (const step of steps) {
            this.taskManager.addStep(currentTask, step);
          }
        }
      }

      this.agentState.addReasoningStep({
        type: 'plan',
        content: `Planned ${steps.length} steps: ${steps.join(', ')}`,
      });

      return {
        success: true,
        output: steps,
        nextPhase: 'act',
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Planning failed',
        nextPhase: 'act',
      };
    }
  }

  private async actPhase(): Promise<PhaseResult> {
    this.agentState.setStatus('executing');
    
    try {
      const decision = this.agentState.getReasoning().decision;
      
      if (!decision) {
        // Create a decision based on current state
        const newDecision = this.createDecisionFromState();
        this.agentState.setDecision(newDecision);
      }

      const currentDecision = this.agentState.getReasoning().decision!;
      
      let result: unknown;
      
      if (this.onAct) {
        result = await this.onAct(currentDecision);
      } else {
        result = await this.defaultAct(currentDecision);
      }

      this.agentState.addReasoningStep({
        type: 'act',
        content: `Executed: ${currentDecision.action}`,
      });

      this.agentState.incrementMetric('toolsCalled');

      return {
        success: true,
        output: currentDecision,
        nextPhase: 'store',
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Action failed',
        nextPhase: 'reflect', // Reflect on failure
      };
    }
  }

  private async reflectPhase(): Promise<PhaseResult> {
    this.agentState.setStatus('reflecting');
    
    try {
      const context = this.buildContext(this.agentState.getCurrentGoal() || '');
      
      let reflection: string;
      
      if (this.onReflect) {
        reflection = await this.onReflect(context);
      } else {
        reflection = await this.defaultReflect(context);
      }

      this.agentState.addReasoningStep({
        type: 'reflect',
        content: reflection,
      });

      // Self-correction if enabled
      if (this.config.enableSelfCorrection) {
        const shouldCorrect = this.analyzeForCorrection(reflection);
        if (shouldCorrect) {
          return {
            success: true,
            output: reflection,
            nextPhase: 'plan', // Re-plan with corrections
          };
        }
      }

      return {
        success: true,
        output: reflection,
        nextPhase: 'act',
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Reflection failed',
        nextPhase: 'act',
      };
    }
  }

  private async storePhase(): Promise<PhaseResult> {
    try {
      const context = this.buildContext(this.agentState.getCurrentGoal() || '');
      
      if (this.onStore) {
        await this.onStore(context);
      } else {
        await this.defaultStore(context);
      }

      return {
        success: true,
        nextPhase: 'perceive', // Ready for next cycle
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Store failed',
        nextPhase: 'perceive',
      };
    }
  }

  // ============================================
  // DEFAULT IMPLEMENTATIONS
  // ============================================

  private async defaultPerceive(): Promise<Observation[]> {
    const observations: Observation[] = [];
    
    // Add current goal as observation
    const goal = this.agentState.getCurrentGoal();
    if (goal) {
      observations.push({
        id: `obs-${Date.now()}`,
        type: 'input',
        content: goal,
        timestamp: new Date(),
        relevance: 1.0,
      });
    }

    // Add recent task results
    const currentTaskId = this.agentState.getCurrentTaskId();
    if (currentTaskId) {
      const task = this.taskManager.getTask(currentTaskId);
      if (task?.result) {
        observations.push({
          id: `obs-result-${Date.now()}`,
          type: 'internal',
          content: JSON.stringify(task.result),
          timestamp: new Date(),
          relevance: 0.8,
        });
      }
    }

    return observations;
  }

  private async defaultThink(context: ReasoningContext): Promise<string> {
    const goal = context.goal;
    const recentObs = context.recentObservations;
    
    return `Analyzing goal: "${goal}". ` +
      `Have ${recentObs.length} recent observations. ` +
      `Need to determine next action.`;
  }

  private async defaultPlan(context: ReasoningContext): Promise<string[]> {
    // Simple planning - split goal into steps
    const goal = context.goal;
    
    return [
      `Analyze: ${goal}`,
      `Gather necessary information`,
      `Execute action`,
      `Verify result`,
    ];
  }

  private async defaultAct(decision: Decision): Promise<unknown> {
    return {
      action: decision.action,
      status: 'simulated',
      timestamp: new Date(),
    };
  }

  private async defaultReflect(context: ReasoningContext): Promise<string> {
    const reasoningChain = this.agentState.getReasoning().reasoningChain;
    const lastSteps = reasoningChain.slice(-5);
    
    return `Reflection on last ${lastSteps.length} steps: ` +
      `Progress is ${this.currentIteration}/${this.config.maxIterations}. ` +
      `Current status: ${this.agentState.getStatus()}.`;
  }

  private async defaultStore(context: ReasoningContext): Promise<void> {
    // Update memory references (to be integrated with Memory Manager)
    // This is a placeholder for memory integration
  }

  // ============================================
  // HELPERS
  // ============================================

  private buildContext(goal: string): ReasoningContext {
    return {
      goal,
      currentTask: this.agentState.getCurrentTaskId(),
      recentObservations: this.agentState.getPerception().observations.slice(-10),
      memoryContext: undefined, // To be populated by Memory Manager
      toolContext: undefined, // To be populated by Tool Registry
    };
  }

  private isDecision(output: unknown): output is Decision {
    return typeof output === 'object' && output !== null && 'type' in output;
  }

  private createDefaultDecision(goal: string): Decision {
    return {
      id: `decision-${Date.now()}`,
      type: 'complete',
      action: 'completed_goal',
      parameters: { goal },
      confidence: 0.8,
      reasoning: 'Default completion decision',
    };
  }

  private createDecisionFromState(): Decision {
    const goal = this.agentState.getCurrentGoal() || 'unknown goal';
    const thought = this.agentState.getReasoning().currentThought || '';
    
    return {
      id: `decision-${Date.now()}`,
      type: 'tool_call',
      action: 'execute_step',
      parameters: { goal, thought },
      confidence: 0.7,
      reasoning: thought,
    };
  }

  private analyzeForCorrection(reflection: string): boolean {
    // Simple heuristics for self-correction
    const correctionIndicators = [
      'failed',
      'error',
      'incorrect',
      'wrong',
      'mistake',
      'retry',
      'stuck',
    ];

    const lowerReflection = reflection.toLowerCase();
    return correctionIndicators.some(indicator => lowerReflection.includes(indicator));
  }

  // ============================================
  // CONTROL METHODS
  // ============================================

  stop(): void {
    this.isRunning = false;
    this.agentState.setStatus('idle');
  }

  getStatus(): { isRunning: boolean; iteration: number; maxIterations: number } {
    return {
      isRunning: this.isRunning,
      iteration: this.currentIteration,
      maxIterations: this.config.maxIterations,
    };
  }
}

// Factory function
export function createReasoningLoop(config?: Partial<ReasoningLoopConfig>): ReasoningLoop {
  return new ReasoningLoop(config);
}

// Singleton
let reasoningLoopInstance: ReasoningLoop | null = null;

export function getReasoningLoop(config?: Partial<ReasoningLoopConfig>): ReasoningLoop {
  if (!reasoningLoopInstance) {
    reasoningLoopInstance = new ReasoningLoop(config);
  }
  return reasoningLoopInstance;
}
