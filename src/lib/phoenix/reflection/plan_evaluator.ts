/**
 * Phoenix v4 - Plan Evaluator
 * 
 * Evaluates the quality of execution plans.
 * 
 * Checks:
 * - Plan completeness
 * - Step relevance
 * - Tool appropriateness
 * - Dependency correctness
 */

import type { Plan, PlanStep } from '../planning/planner';

// ============================================
// PLAN QUALITY LEVELS
// ============================================

export type PlanQuality = 
  | 'optimal'     // Well-structured, appropriate tools, clear dependencies
  | 'good'        // Solid plan with minor gaps
  | 'adequate'    // Basic plan, could be improved
  | 'suboptimal'  // Missing steps or wrong tools
  | 'incomplete'  // Major gaps or errors
  | 'invalid';    // Cannot execute

// ============================================
// PLAN EVALUATION RESULT
// ============================================

export interface PlanEvaluationResult {
  quality: PlanQuality;
  score: number; // 0-1
  issues: string[];
  suggestions: string[];
  needsReplanning: boolean;
  missingSteps: string[];
  redundantSteps: string[];
  toolMismatches: string[];
  dependencyIssues: string[];
  metadata: {
    evaluatedAt: Date;
    stepCount: number;
    toolCount: number;
    dependencyCount: number;
  };
}

// ============================================
// PLAN EVALUATOR
// ============================================

export class PlanEvaluator {
  
  evaluate(
    plan: Plan,
    context?: {
      goal?: string;
      availableTools?: string[];
      maxSteps?: number;
    }
  ): PlanEvaluationResult {
    const issues: string[] = [];
    const suggestions: string[] = [];
    const missingSteps: string[] = [];
    const redundantSteps: string[] = [];
    const toolMismatches: string[] = [];
    const dependencyIssues: string[] = [];

    const availableTools = context?.availableTools || [];
    const maxSteps = context?.maxSteps || 10;

    // ============================================
    // CHECK 1: Plan Structure
    // ============================================

    if (!plan.steps || plan.steps.length === 0) {
      return this.createResult(
        'invalid',
        0,
        ['Plan has no steps'],
        ['Create at least one execution step'],
        true,
        [], [], [], [],
        plan
      );
    }

    // Check step count
    if (plan.steps.length > maxSteps) {
      issues.push(`Too many steps: ${plan.steps.length} (max: ${maxSteps})`);
      suggestions.push('Consider consolidating related steps');
    }

    // ============================================
    // CHECK 2: Step Quality
    // ============================================

    const stepDescriptions = new Set<string>();
    
    for (let i = 0; i < plan.steps.length; i++) {
      const step = plan.steps[i];
      
      // Check for duplicate descriptions
      const descKey = step.description.toLowerCase().trim();
      if (stepDescriptions.has(descKey)) {
        redundantSteps.push(step.id);
        issues.push(`Duplicate step: "${step.description.slice(0, 50)}..."`);
      }
      stepDescriptions.add(descKey);

      // Check for empty or meaningless descriptions
      if (!step.description || step.description.length < 10) {
        issues.push(`Step ${i + 1} has insufficient description`);
        suggestions.push(`Add meaningful description to step ${i + 1}`);
      }
    }

    // ============================================
    // CHECK 3: Tool Appropriateness
    // ============================================

    for (const step of plan.steps) {
      if (step.toolName) {
        // Check if tool exists
        if (availableTools.length > 0 && !availableTools.includes(step.toolName)) {
          toolMismatches.push(step.id);
          issues.push(`Unknown tool "${step.toolName}" in step "${step.description.slice(0, 30)}..."`);
          suggestions.push(`Replace "${step.toolName}" with an available tool`);
        }
      }
    }

    // ============================================
    // CHECK 4: Dependency Graph
    // ============================================

    const stepIds = new Set(plan.steps.map(s => s.id));
    
    for (const step of plan.steps) {
      for (const depId of step.dependencies) {
        // Check if dependency exists
        if (!stepIds.has(depId)) {
          dependencyIssues.push(step.id);
          issues.push(`Step "${step.description.slice(0, 30)}..." has invalid dependency`);
        }
      }

      // Check for circular dependencies (self-reference)
      if (step.dependencies.includes(step.id)) {
        dependencyIssues.push(step.id);
        issues.push(`Step "${step.description.slice(0, 30)}..." has self-dependency`);
      }
    }

    // Check for unreachable steps (no path from start)
    const reachable = this.findReachableSteps(plan);
    const unreachable = plan.steps.filter(s => !reachable.has(s.id));
    
    for (const step of unreachable) {
      dependencyIssues.push(step.id);
      issues.push(`Step "${step.description.slice(0, 30)}..." is unreachable`);
    }

    // ============================================
    // CHECK 5: Goal Alignment
    // ============================================

    if (context?.goal) {
      const goalKeywords = context.goal.toLowerCase().split(/\s+/)
        .filter(w => w.length > 3);
      
      const planText = plan.steps.map(s => s.description).join(' ').toLowerCase();
      const matchedKeywords = goalKeywords.filter(kw => planText.includes(kw));
      
      if (matchedKeywords.length < goalKeywords.length * 0.3) {
        issues.push('Plan may not be well-aligned with the goal');
        suggestions.push('Ensure steps directly address the goal');
      }
    }

    // ============================================
    // CHECK 6: Missing Critical Steps
    // ============================================

    // Check for common missing steps based on goal type
    if (context?.goal) {
      const goalLower = context.goal.toLowerCase();
      
      if (goalLower.includes('analyze') || goalLower.includes('examine')) {
        if (!plan.steps.some(s => s.description.toLowerCase().includes('conclude') || 
                                   s.description.toLowerCase().includes('summarize'))) {
          missingSteps.push('conclusion-step');
          suggestions.push('Consider adding a conclusion/summary step');
        }
      }
      
      if (goalLower.includes('create') || goalLower.includes('build')) {
        if (!plan.steps.some(s => s.description.toLowerCase().includes('verify') ||
                                   s.description.toLowerCase().includes('validate'))) {
          missingSteps.push('verification-step');
          suggestions.push('Consider adding a verification step');
        }
      }
    }

    // ============================================
    // CALCULATE SCORE
    // ============================================

    let score = 1.0;
    
    // Deduct for issues
    score -= (issues.length * 0.1);
    score -= (missingSteps.length * 0.05);
    score -= (redundantSteps.length * 0.15);
    score -= (toolMismatches.length * 0.2);
    score -= (dependencyIssues.length * 0.15);
    
    // Ensure score is in valid range
    score = Math.max(0, Math.min(1, score));

    // ============================================
    // DETERMINE QUALITY
    // ============================================

    const quality = this.determineQuality(score, issues, plan);
    const needsReplanning = this.needsReplanning(quality, issues);

    return this.createResult(
      quality,
      score,
      issues,
      suggestions,
      needsReplanning,
      missingSteps,
      redundantSteps,
      toolMismatches,
      dependencyIssues,
      plan
    );
  }

  // ============================================
  // HELPER METHODS
  // ============================================

  private findReachableSteps(plan: Plan): Set<string> {
    const reachable = new Set<string>();
    const toProcess: string[] = [];

    // Start with steps that have no dependencies
    for (const step of plan.steps) {
      if (step.dependencies.length === 0) {
        toProcess.push(step.id);
      }
    }

    // BFS to find all reachable steps
    while (toProcess.length > 0) {
      const currentId = toProcess.shift()!;
      
      if (reachable.has(currentId)) continue;
      reachable.add(currentId);

      // Find steps that depend on current
      for (const step of plan.steps) {
        if (step.dependencies.includes(currentId) && !reachable.has(step.id)) {
          // Check if all dependencies are reachable
          const allDepsReachable = step.dependencies.every(d => reachable.has(d));
          if (allDepsReachable) {
            toProcess.push(step.id);
          }
        }
      }
    }

    return reachable;
  }

  private determineQuality(
    score: number,
    issues: string[],
    plan: Plan
  ): PlanQuality {
    // Invalid if no executable steps
    if (!plan.steps.some(s => !s.dependencies.length)) {
      return 'invalid';
    }

    // Based on score
    if (score >= 0.9) return 'optimal';
    if (score >= 0.7) return 'good';
    if (score >= 0.5) return 'adequate';
    if (score >= 0.3) return 'suboptimal';
    if (score > 0) return 'incomplete';
    return 'invalid';
  }

  private needsReplanning(quality: PlanQuality, issues: string[]): boolean {
    if (quality === 'invalid') return true;
    if (quality === 'incomplete') return true;
    if (quality === 'suboptimal' && issues.length > 3) return true;
    return false;
  }

  private createResult(
    quality: PlanQuality,
    score: number,
    issues: string[],
    suggestions: string[],
    needsReplanning: boolean,
    missingSteps: string[],
    redundantSteps: string[],
    toolMismatches: string[],
    dependencyIssues: string[],
    plan: Plan
  ): PlanEvaluationResult {
    return {
      quality,
      score,
      issues,
      suggestions,
      needsReplanning,
      missingSteps,
      redundantSteps,
      toolMismatches,
      dependencyIssues,
      metadata: {
        evaluatedAt: new Date(),
        stepCount: plan.steps.length,
        toolCount: plan.steps.filter(s => s.toolName).length,
        dependencyCount: plan.steps.reduce((sum, s) => sum + s.dependencies.length, 0),
      },
    };
  }

  // ============================================
  // PLAN IMPROVEMENT
  // ============================================

  suggestImprovements(
    plan: Plan,
    evaluation: PlanEvaluationResult
  ): PlanImprovement[] {
    const improvements: PlanImprovement[] = [];

    // Add missing steps
    for (const missingId of evaluation.missingSteps) {
      improvements.push({
        type: 'add_step',
        description: `Add missing step: ${missingId}`,
        reason: 'Step identified as missing during evaluation',
      });
    }

    // Remove redundant steps
    for (const redundantId of evaluation.redundantSteps) {
      improvements.push({
        type: 'remove_step',
        stepId: redundantId,
        reason: 'Duplicate or redundant step detected',
      });
    }

    // Fix tool mismatches
    for (const mismatchId of evaluation.toolMismatches) {
      improvements.push({
        type: 'change_tool',
        stepId: mismatchId,
        reason: 'Tool is not available or appropriate',
      });
    }

    // Fix dependency issues
    for (const depIssueId of evaluation.dependencyIssues) {
      improvements.push({
        type: 'fix_dependency',
        stepId: depIssueId,
        reason: 'Invalid or circular dependency detected',
      });
    }

    return improvements;
  }
}

// ============================================
// TYPES
// ============================================

export interface PlanImprovement {
  type: 'add_step' | 'remove_step' | 'change_tool' | 'fix_dependency';
  stepId?: string;
  description?: string;
  reason: string;
}

// Singleton
let planEvaluatorInstance: PlanEvaluator | null = null;

export function getPlanEvaluator(): PlanEvaluator {
  if (!planEvaluatorInstance) {
    planEvaluatorInstance = new PlanEvaluator();
  }
  return planEvaluatorInstance;
}
