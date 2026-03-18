/**
 * Phoenix v4 - Self Reflection
 * 
 * The core intelligence layer that makes Phoenix adaptive.
 * 
 * Self-reflection enables:
 * - Learning from execution
 * - Identifying patterns in failures
 * - Improving future performance
 * - Building experience memory
 */

import type { AgentState } from '../types';
import type { Task } from '../tasks/task_manager';
import type { EvaluationResult } from './result_evaluator';
import type { PlanEvaluationResult } from './plan_evaluator';

// ============================================
// REFLECTION TYPES
// ============================================

export type ReflectionType = 
  | 'execution'     // Reflect on how execution went
  | 'result'        // Reflect on result quality
  | 'strategy'      // Reflect on approach used
  | 'learning'      // Extract lessons learned
  | 'improvement';   // Identify improvements to make

export interface ReflectionInsight {
  id: string;
  type: ReflectionType;
  insight: string;
  confidence: number; // 0-1
  actionable: boolean;
  suggestedAction?: string;
  timestamp: Date;
}

export interface SelfReflectionResult {
  reflections: ReflectionInsight[];
  overallScore: number; // 0-1
  needsImprovement: boolean;
  improvementAreas: string[];
  lessonsLearned: string[];
  nextSteps: string[];
}

// ============================================
// SELF REFLECTION
// ============================================

export class SelfReflection {
  private reflectionHistory: Map<string, SelfReflectionResult[]> = new Map();

  // ============================================
  // MAIN REFLECTION
  // ============================================

  reflect(
    context: {
      goal: string;
      task?: Task;
      result?: unknown;
      resultEvaluation?: EvaluationResult;
      planEvaluation?: PlanEvaluationResult;
      state?: AgentState;
    }
  ): SelfReflectionResult {
    const reflections: ReflectionInsight[] = [];
    const lessonsLearned: string[] = [];
    const improvementAreas: string[] = [];
    const nextSteps: string[] = [];

    // ============================================
    // REFLECT ON EXECUTION
    // ============================================

    const executionReflection = this.reflectOnExecution(context);
    reflections.push(...executionReflection.insights);
    lessonsLearned.push(...executionReflection.lessons);
    improvementAreas.push(...executionReflection.improvements);

    // ============================================
    // REFLECT ON RESULT
    // ============================================

    if (context.resultEvaluation) {
      const resultReflection = this.reflectOnResult(context.resultEvaluation, context.goal);
      reflections.push(...resultReflection.insights);
      lessonsLearned.push(...resultReflection.lessons);
      improvementAreas.push(...resultReflection.improvements);
    }

    // ============================================
    // REFLECT ON STRATEGY
    // ============================================

    if (context.planEvaluation) {
      const strategyReflection = this.reflectOnStrategy(context.planEvaluation, context.goal);
      reflections.push(...strategyReflection.insights);
      lessonsLearned.push(...strategyReflection.lessons);
      improvementAreas.push(...strategyReflection.improvements);
    }

    // ============================================
    // EXTRACT LESSONS LEARNED
    // ============================================

    const learningReflection = this.extractLessons(reflections);
    reflections.push(...learningReflection.insights);
    lessonsLearned.push(...learningReflection.lessons);

    // ============================================
    // IDENTIFY NEXT STEPS
    // ============================================

    const improvementReflection = this.identifyImprovements(improvementAreas, reflections);
    reflections.push(...improvementReflection.insights);
    nextSteps.push(...improvementReflection.nextSteps);

    // ============================================
    // CALCULATE OVERALL SCORE
    // ============================================

    const overallScore = this.calculateOverallScore(reflections);
    const needsImprovement = overallScore < 0.0 || improvementAreas.length > 0;

    const result: SelfReflectionResult = {
      reflections,
      overallScore,
      needsImprovement,
      improvementAreas: [...new Set(improvementAreas)],
      lessonsLearned: [...new Set(lessonsLearned)],
      nextSteps,
    };

    // Record reflection
    if (context.task?.id) {
      this.recordReflection(context.task.id, result);
    }

    return result;
  }

  // ============================================
  // REFLECTION METHODS
  // ============================================

  private reflectOnExecution(context: {
    goal: string;
    task?: Task;
    state?: AgentState;
    result?: unknown;
  }): { insights: ReflectionInsight[]; lessons: string[]; improvements: string[] } {
    const insights: ReflectionInsight[] = [];
    const lessons: string[] = [];
    const improvements: string[] = [];

    // Check iterations
    const iterations = context.state?.reasoning?.reasoningChain?.length || 0;
    
    if (iterations > 8) {
      insights.push({
        id: `ref-${Date.now()}`,
        type: 'execution',
        insight: `High iteration count (${iterations}) suggests complex goal`,
        confidence: 0.7,
        actionable: true,
        suggestedAction: 'Consider breaking goal into simpler subtasks',
        timestamp: new Date(),
      });
    }

    // Check task duration
    if (context.task) {
      const duration = context.task.completedAt 
        ? new Date(context.task.completedAt).getTime() - new Date(context.task.createdAt).getTime()
        : 0;
      
      if (duration > 30000) {
        insights.push({
          id: `ref-${Date.now()}`,
          type: 'execution',
          insight: 'Task took significant time, consider optimization',
          confidence: 0.6,
          actionable: true,
          suggestedAction: 'Look for ways to parallelize or optimize',
          timestamp: new Date(),
        });
        improvements.push('Performance optimization');
      }
    }

    // Check for errors
    if (context.task?.error) {
      insights.push({
        id: `ref-${Date.now()}`,
        type: 'execution',
        insight: `Task encountered error: ${context.task.error}`,
        confidence: 0.9,
        actionable: true,
        suggestedAction: 'Investigate error and add error handling',
        timestamp: new Date(),
      });
      lessons.push('Error handling needs improvement');
      improvements.push('Error resilience');
    }

    // Check step completion
    if (context.task?.steps) {
      const failedSteps = context.task.steps.filter(s => s.status === 'failed');
      if (failedSteps.length > 0) {
        insights.push({
          id: `ref-${Date.now()}`,
          type: 'execution',
          insight: `${failedSteps.length} steps failed during execution`,
          confidence: 0.8,
          actionable: true,
          suggestedAction: 'Review failed steps and adjust approach',
          timestamp: new Date(),
        });
        improvements.push('Step execution reliability');
      }
    }

    return { insights, lessons, improvements };
  }

  private reflectOnResult(
    evaluation: EvaluationResult,
    goal: string
  ): { insights: ReflectionInsight[]; lessons: string[]; improvements: string[] } {
    const insights: ReflectionInsight[] = [];
    const lessons: string[] = [];
    const improvements: string[] = [];

    // Quality reflection
    insights.push({
      id: `ref-${Date.now()}`,
      type: 'result',
      insight: `Result quality: ${evaluation.quality} (score: ${evaluation.score.toFixed(2)})`,
      confidence: 0.9,
      actionable: evaluation.quality !== 'excellent',
      timestamp: new Date(),
    });

    // Issues reflection
    if (evaluation.issues.length > 0) {
      insights.push({
        id: `ref-${Date.now()}`,
        type: 'result',
        insight: `Found ${evaluation.issues.length} issues: ${evaluation.issues[0]}`,
        confidence: 0.8,
        actionable: true,
        suggestedAction: evaluation.suggestions[0],
        timestamp: new Date(),
      });

      // Extract lessons from issues
      for (const issue of evaluation.issues) {
        if (issue.includes('short')) {
          lessons.push('Need more detailed output');
          improvements.push('Output depth');
        }
        if (issue.includes('trivial')) {
          lessons.push('Avoid generic responses');
          improvements.push('Output specificity');
        }
      }
    }

    // Retry reflection
    if (evaluation.shouldRetry) {
      insights.push({
        id: `ref-${Date.now()}`,
        type: 'result',
        insight: `Retry recommended: ${evaluation.retryReason}`,
        confidence: 0.85,
        actionable: true,
        suggestedAction: 'Execute with improved approach',
        timestamp: new Date(),
      });
      improvements.push('Retry strategy');
    }

    return { insights, lessons, improvements };
  }

  private reflectOnStrategy(
    evaluation: PlanEvaluationResult,
    goal: string
  ): { insights: ReflectionInsight[]; lessons: string[]; improvements: string[] } {
    const insights: ReflectionInsight[] = [];
    const lessons: string[] = [];
    const improvements: string[] = [];

    // Plan quality reflection
    insights.push({
      id: `ref-${Date.now()}`,
      type: 'strategy',
      insight: `Plan quality: ${evaluation.quality} with ${evaluation.metadata.stepCount} steps`,
      confidence: 0.85,
      actionable: evaluation.quality !== 'optimal',
      timestamp: new Date(),
    });

    // Missing steps reflection
    if (evaluation.missingSteps.length > 0) {
      insights.push({
        id: `ref-${Date.now()}`,
        type: 'strategy',
        insight: `Plan is missing ${evaluation.missingSteps.length} steps`,
        confidence: 0.8,
        actionable: true,
        suggestedAction: 'Add missing execution steps',
        timestamp: new Date(),
      });
      lessons.push('Planning completeness matters');
      improvements.push('Plan coverage');
    }

    // Tool mismatch reflection
    if (evaluation.toolMismatches.length > 0) {
      insights.push({
        id: `ref-${Date.now()}`,
        type: 'strategy',
        insight: `${evaluation.toolMismatches.length} tool mismatches detected`,
        confidence: 0.75,
        actionable: true,
        suggestedAction: 'Review tool selection for steps',
        timestamp: new Date(),
      });
      lessons.push('Tool selection needs better alignment with goals');
      improvements.push('Tool matching');
    }

    // Needs replanning
    if (evaluation.needsReplanning) {
      insights.push({
        id: `ref-${Date.now()}`,
        type: 'strategy',
        insight: 'Current plan needs to be restructured',
        confidence: 0.9,
        actionable: true,
        suggestedAction: 'Create a new plan with better structure',
        timestamp: new Date(),
      });
      improvements.push('Plan structure');
    }

    return { insights, lessons, improvements };
  }

  private extractLessons(reflections: ReflectionInsight[]): { insights: ReflectionInsight[]; lessons: string[] } {
    const insights: ReflectionInsight[] = [];
    const lessons: string[] = [];

    // Extract patterns from reflections
    const actionableReflections = reflections.filter(r => r.actionable && r.confidence > 0.7);
    
    if (actionableReflections.length > 3) {
      insights.push({
        id: `ref-${Date.now()}`,
        type: 'learning',
        insight: 'Multiple improvements identified, consider systematic approach',
        confidence: 0.8,
        actionable: true,
        suggestedAction: 'Implement improvements in order of impact',
        timestamp: new Date(),
      });
      lessons.push('Address multiple issues systematically');
    }

    // Identify recurring themes
    const themes = this.identifyThemes(reflections);
    for (const theme of themes) {
      lessons.push(`Pattern detected: ${theme}`);
    }

    return { insights, lessons };
  }

  private identifyThemes(reflections: ReflectionInsight[]): string[] {
    const themes: string[] = [];
    const insightTexts = reflections.map(r => r.insight.toLowerCase());

    // Check for common patterns
    if (insightTexts.some(t => t.includes('retry'))) {
      themes.push('retry strategy needs improvement');
    }
    if (insightTexts.some(t => t.includes('error'))) {
      themes.push('error handling needs strengthening');
    }
    if (insightTexts.some(t => t.includes('short') || t.includes('trivial'))) {
      themes.push('output quality needs attention');
    }

    return themes;
  }

  private identifyImprovements(
    areas: string[],
    reflections: ReflectionInsight[]
  ): { insights: ReflectionInsight[]; nextSteps: string[] } {
    const insights: ReflectionInsight[] = [];
    const nextSteps: string[] = [];

    // Prioritize improvements
    const priorityActions = reflections
      .filter(r => r.actionable && r.suggestedAction)
      .sort((a, b) => b.confidence - a.confidence);

    for (let i = 0; i < Math.min(3, priorityActions.length); i++) {
      const action = priorityActions[i].suggestedAction;
      if (action) {
        nextSteps.push(action);
      }
    }

    // Add improvement insight
    if (areas.length > 0) {
      insights.push({
        id: `ref-${Date.now()}`,
        type: 'improvement',
        insight: `Priority areas: ${areas.slice(0, 3).join(', ')}`,
        confidence: 0.75,
        actionable: true,
        timestamp: new Date(),
      });
    }

    return { insights, nextSteps };
  }

  // ============================================
  // HELPERS
  // ============================================

  private calculateOverallScore(reflections: ReflectionInsight[]): number {
    if (reflections.length === 0) return 0.0;

    const scores = reflections.map(r => r.actionable ? r.confidence * 0.5 : r.confidence);
    return scores.reduce((a, b) => a + b, 0) / scores.length;
  }

  // ============================================
  // HISTORY
  // ============================================

  private recordReflection(taskId: string, result: SelfReflectionResult): void {
    const history = this.reflectionHistory.get(taskId) || [];
    history.push(result);
    this.reflectionHistory.set(taskId, history);
  }

  getReflectionHistory(taskId: string): SelfReflectionResult[] {
    return [...(this.reflectionHistory.get(taskId) || [])];
  }

  getLastReflection(taskId: string): SelfReflectionResult | undefined {
    const history = this.reflectionHistory.get(taskId);
    return history?.[history.length - 1];
  }
}

// Singleton
let selfReflectionInstance: SelfReflection | null = null;

export function getSelfReflection(): SelfReflection {
  if (!selfReflectionInstance) {
    selfReflectionInstance = new SelfReflection();
  }
  return selfReflectionInstance;
}
