/**
 * Phoenix v4 - Improvement Loop
 * 
 * THE KEY INTELLIGENCE COMPONENT
 * 
 * Combines:
 * - Execution
 * - Evaluation  
 * - Reflection
 * - Improvement
 * - Retry
 * 
 * This is what makes Phoenix TRULY intelligent:
 * - Detects bad results
 * - Reflects on why
 * - Improves the approach
 * - Retries with better plan
 */

import type { Task, TaskStatus } from '../tasks/task_manager';
import type { AgentState } from '../types';
import { ResultEvaluator, getResultEvaluator, type EvaluationResult } from './result_evaluator';
import { PlanEvaluator, getPlanEvaluator, type PlanEvaluationResult } from './plan_evaluator';
import { SelfReflection, getSelfReflection, type SelfReflectionResult } from './self_reflection';
import { getPlanner, type Plan } from '../planning/planner';
import { getTaskManager } from '../tasks/task_manager';

// ============================================
// IMPROVEMENT LOOP CONFIG
// ============================================

export interface ImprovementLoopConfig {
  maxRetries: number;
  improvementThreshold: number; // Score below this triggers improvement
  enableReplanning: boolean;
  enableReflection: boolean;
}

const DEFAULT_CONFIG: ImprovementLoopConfig = {
  maxRetries: 3,
  improvementThreshold: 0.6,
  enableReplanning: true,
  enableReflection: true,
};

// ============================================
// IMPROVEMENT CONTEXT
// ============================================

export interface ImprovementContext {
  goal: string;
  task: Task;
  result: unknown;
  state: AgentState;
  attempt: number;
  previousAttempts: ImprovementAttempt[];
}

export interface ImprovementAttempt {
  attempt: number;
  result: unknown;
  evaluation: EvaluationResult;
  reflection?: SelfReflectionResult;
  improved: boolean;
  timestamp: Date;
}

// ============================================
// IMPROVEMENT RESULT
// ============================================

export interface ImprovementLoopResult {
  success: boolean;
  finalResult: unknown;
  finalEvaluation: EvaluationResult;
  attempts: ImprovementAttempt[];
  totalAttempts: number;
  improvements: string[];
  lessonsLearned: string[];
  completedAt: Date;
}

// ============================================
// IMPROVEMENT LOOP
// ============================================

export class ImprovementLoop {
  private config: ImprovementLoopConfig;
  private resultEvaluator: ResultEvaluator;
  private planEvaluator: PlanEvaluator;
  private selfReflection: SelfReflection;
  private attemptHistory: Map<string, ImprovementAttempt[]> = new Map();

  constructor(config?: Partial<ImprovementLoopConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.resultEvaluator = getResultEvaluator();
    this.planEvaluator = getPlanEvaluator();
    this.selfReflection = getSelfReflection();
  }

  // ============================================
  // MAIN LOOP
  // ============================================

  async execute(
    goal: string,
    executeFn: (goal: string, attempt: number) => Promise<unknown>,
    context?: {
      taskId?: string;
      availableTools?: string[];
    }
  ): Promise<ImprovementLoopResult> {
    const attempts: ImprovementAttempt[] = [];
    const improvements: string[] = [];
    const lessonsLearned: string[] = [];
    let currentResult: unknown;
    let currentEvaluation: EvaluationResult;

    for (let attempt = 1; attempt <= this.config.maxRetries; attempt++) {
      // Execute
      currentResult = await executeFn(goal, attempt);

      // Evaluate
      currentEvaluation = this.resultEvaluator.evaluate(currentResult, { goal });

      // Record attempt
      const improvementAttempt: ImprovementAttempt = {
        attempt,
        result: currentResult,
        evaluation: currentEvaluation,
        improved: false,
        timestamp: new Date(),
      };

      // Check if improvement needed
      if (currentEvaluation.score >= this.config.improvementThreshold) {
        improvementAttempt.improved = true;
        attempts.push(improvementAttempt);
        break;
      }

      // Reflect and improve
      if (attempt < this.config.maxRetries) {
        const reflection = this.selfReflection.reflect({
          goal,
          result: currentResult,
          resultEvaluation: currentEvaluation,
        });

        improvementAttempt.reflection = reflection;
        attempts.push(improvementAttempt);

        // Extract improvements and lessons
        improvements.push(...reflection.nextSteps);
        lessonsLearned.push(...reflection.lessonsLearned);

        // The executeFn will be called again with the attempt number
        // allowing it to adjust behavior based on previous attempts
      } else {
        attempts.push(improvementAttempt);
      }
    }

    const success = currentEvaluation.score >= this.config.improvementThreshold;

    return {
      success,
      finalResult: currentResult,
      finalEvaluation: currentEvaluation,
      attempts,
      totalAttempts: attempts.length,
      improvements,
      lessonsLearned,
      completedAt: new Date(),
    };
  }

  // ============================================
  // SINGLE EVALUATION + IMPROVEMENT
  // ============================================

  evaluateAndImprove(
    goal: string,
    result: unknown,
    plan?: Plan
  ): {
    evaluation: EvaluationResult;
    reflection: SelfReflectionResult;
    needsImprovement: boolean;
    suggestedActions: string[];
  } {
    // Evaluate result
    const evaluation = this.resultEvaluator.evaluate(result, { goal });

    // Reflect on result
    const reflection = this.selfReflection.reflect({
      goal,
      result,
      resultEvaluation: evaluation,
      planEvaluation: plan ? this.planEvaluator.evaluate(plan, { goal }) : undefined,
    });

    const needsImprovement = evaluation.score < this.config.improvementThreshold;

    return {
      evaluation,
      reflection,
      needsImprovement,
      suggestedActions: needsImprovement ? reflection.nextSteps : [],
    };
  }

  // ============================================
  // PLAN IMPROVEMENT
  // ============================================

  improvePlan(
    currentPlan: Plan,
    issues: string[],
    goal: string
  ): Plan {
    const planner = getPlanner();
    
    // Create improved plan based on issues
    const newPlan = planner.plan(goal);

    // Add steps to address specific issues
    for (const issue of issues) {
      if (issue.includes('short') || issue.includes('trivial')) {
        // Add a step for deeper analysis
        const existingSteps = newPlan.steps.map(s => s.description);
        if (!existingSteps.some(s => s.includes('detailed'))) {
          newPlan.steps.push({
            id: `improved-${Date.now()}`,
            description: 'Provide detailed analysis with specific insights',
            dependencies: newPlan.steps.length > 0 ? [newPlan.steps[newPlan.steps.length - 1].id] : [],
            status: 'pending',
          });
        }
      }
    }

    return newPlan;
  }

  // ============================================
  // HISTORY
  // ============================================

  getAttemptHistory(taskId: string): ImprovementAttempt[] {
    return [...(this.attemptHistory.get(taskId) || [])];
  }

  private recordAttempt(taskId: string, attempt: ImprovementAttempt): void {
    const history = this.attemptHistory.get(taskId) || [];
    history.push(attempt);
    this.attemptHistory.set(taskId, history);
  }
}

// Singleton
let improvementLoopInstance: ImprovementLoop | null = null;

export function getImprovementLoop(config?: Partial<ImprovementLoopConfig>): ImprovementLoop {
  if (!improvementLoopInstance) {
    improvementLoopInstance = new ImprovementLoop(config);
  }
  return improvementLoopInstance;
}
