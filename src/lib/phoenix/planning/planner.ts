/**
 * Phoenix v4 - Planner
 * 
 * Transforms goals into executable plans.
 * 
 * Simple but functional:
 * 1. Analyze goal
 * 2. Identify required capabilities
 * 3. Select appropriate tools
 * 4. Create execution steps
 * 
 * No AI. Just rule-based planning for now.
 */

import type { Task } from '../types';
import { ToolRegistry, getToolRegistry } from '../tools/tool_registry';

// ============================================
// PLAN TYPES
// ============================================

export interface PlanStep {
  id: string;
  description: string;
  toolName?: string;
  toolInput?: Record<string, unknown>;
  dependencies: string[]; // Step IDs that must complete first
  status: 'pending' | 'running' | 'completed' | 'failed';
}

export interface Plan {
  id: string;
  goal: string;
  steps: PlanStep[];
  estimatedDuration?: number;
  complexity: 'simple' | 'moderate' | 'complex';
}

// ============================================
// PLANNING PATTERNS
// ============================================

/**
 * Common planning patterns for different goal types.
 * These are templates that can be applied to common scenarios.
 */
const PLANNING_PATTERNS: Array<{
  keywords: string[];
  steps: (goal: string) => PlanStep[];
}> = [
  {
    keywords: ['analyze', 'examine', 'investigate'],
    steps: (goal) => [
      { id: 'collect', description: `Collect relevant data for: ${goal}`, dependencies: [] },
      { id: 'process', description: 'Process and analyze the data', dependencies: ['collect'] },
      { id: 'conclude', description: 'Draw conclusions and summarize', dependencies: ['process'] },
    ],
  },
  {
    keywords: ['search', 'find', 'look for'],
    steps: (goal) => [
      { id: 'search', description: `Execute search: ${goal}`, dependencies: [] },
      { id: 'filter', description: 'Filter and rank results', dependencies: ['search'] },
      { id: 'present', description: 'Present findings', dependencies: ['filter'] },
    ],
  },
  {
    keywords: ['create', 'build', 'generate', 'make'],
    steps: (goal) => [
      { id: 'prepare', description: `Prepare requirements for: ${goal}`, dependencies: [] },
      { id: 'build', description: 'Build/create the output', dependencies: ['prepare'] },
      { id: 'verify', description: 'Verify the result', dependencies: ['build'] },
    ],
  },
  {
    keywords: ['compare', 'contrast', 'difference'],
    steps: (goal) => [
      { id: 'collect-a', description: 'Collect first item data', dependencies: [] },
      { id: 'collect-b', description: 'Collect second item data', dependencies: [] },
      { id: 'compare', description: 'Compare the items', dependencies: ['collect-a', 'collect-b'] },
      { id: 'summarize', description: 'Summarize differences', dependencies: ['compare'] },
    ],
  },
  {
    keywords: ['explain', 'describe', 'what is'],
    steps: (goal) => [
      { id: 'gather', description: `Gather information about: ${goal}`, dependencies: [] },
      { id: 'explain', description: 'Explain in clear terms', dependencies: ['gather'] },
    ],
  },
];

// ============================================
// PLANNER CLASS
// ============================================

export class Planner {
  private registry: ToolRegistry;

  constructor() {
    this.registry = getToolRegistry();
  }

  // ============================================
  // MAIN PLANNING
  // ============================================

  plan(goal: string): Plan {
    // 1. Detect goal type
    const goalType = this.detectGoalType(goal);
    
    // 2. Find applicable pattern
    const pattern = this.findPattern(goal);
    
    // 3. Generate steps
    let steps: PlanStep[];
    
    if (pattern) {
      steps = pattern.steps(goal).map(s => ({ ...s, status: 'pending' as const }));
    } else {
      steps = this.generateDefaultSteps(goal);
    }
    
    // 4. Assign tools to steps
    steps = this.assignTools(steps, goal);
    
    // 5. Calculate complexity
    const complexity = this.assessComplexity(steps);

    return {
      id: `plan-${Date.now()}`,
      goal,
      steps,
      complexity,
    };
  }

  // ============================================
  // GOAL ANALYSIS
  // ============================================

  private detectGoalType(goal: string): string {
    const lowerGoal = goal.toLowerCase();
    
    // Action verbs
    const actions = ['analyze', 'create', 'search', 'find', 'build', 'compare', 
                     'explain', 'summarize', 'transform', 'execute', 'process'];
    
    for (const action of actions) {
      if (lowerGoal.includes(action)) {
        return action;
      }
    }
    
    // Question types
    if (lowerGoal.includes('what')) return 'explain';
    if (lowerGoal.includes('how')) return 'explain';
    if (lowerGoal.includes('why')) return 'explain';
    if (lowerGoal.includes('which')) return 'compare';
    
    return 'general';
  }

  private findPattern(goal: string): typeof PLANNING_PATTERNS[0] | null {
    const lowerGoal = goal.toLowerCase();
    
    for (const pattern of PLANNING_PATTERNS) {
      if (pattern.keywords.some(kw => lowerGoal.includes(kw))) {
        return pattern;
      }
    }
    
    return null;
  }

  private generateDefaultSteps(goal: string): PlanStep[] {
    // Default planning: understand → plan → execute → verify
    return [
      {
        id: 'understand',
        description: `Understand the goal: ${goal}`,
        dependencies: [],
        status: 'pending',
      },
      {
        id: 'plan',
        description: 'Plan the approach',
        dependencies: ['understand'],
        status: 'pending',
      },
      {
        id: 'execute',
        description: 'Execute the plan',
        dependencies: ['plan'],
        status: 'pending',
      },
      {
        id: 'verify',
        description: 'Verify the result',
        dependencies: ['execute'],
        status: 'pending',
      },
    ];
  }

  // ============================================
  // TOOL ASSIGNMENT
  // ============================================

  private assignTools(steps: PlanStep[], goal: string): PlanStep[] {
    const availableTools = this.registry.list();
    
    return steps.map(step => {
      // Try to find a tool that matches this step
      const matchingTools = this.findMatchingTools(step, availableTools, goal);
      
      if (matchingTools.length > 0) {
        const tool = matchingTools[0]; // Use best match
        return {
          ...step,
          toolName: tool.name,
          toolInput: this.generateToolInput(tool.name, step, goal),
        };
      }
      
      return step;
    });
  }

  private findMatchingTools(
    step: PlanStep,
    tools: ReturnType<ToolRegistry['list']>,
    goal: string
  ): typeof tools {
    const stepDesc = step.description.toLowerCase();
    const goalLower = goal.toLowerCase();
    const goalKeywords = goalLower.split(/\s+/);
    
    return tools.filter(tool => {
      const toolDesc = `${tool.name} ${tool.description}`.toLowerCase();
      
      // Check if tool is relevant to step
      const stepKeywords = stepDesc.split(/\s+/);
      const matchesStep = stepKeywords.some(kw => toolDesc.includes(kw));
      
      // Check if tool is relevant to goal
      const matchesGoal = goalKeywords.some(kw => toolDesc.includes(kw));
      
      return matchesStep || matchesGoal;
    });
  }

  private generateToolInput(
    toolName: string,
    step: PlanStep,
    goal: string
  ): Record<string, unknown> {
    // Generate appropriate input based on tool and context
    const tool = this.registry.get(toolName);
    
    if (!tool?.parameters) {
      return { query: goal, step: step.description };
    }
    
    const input: Record<string, unknown> = {};
    
    for (const param of tool.parameters) {
      if (param.required) {
        // Try to infer the parameter value
        if (param.name.includes('query') || param.name.includes('input')) {
          input[param.name] = goal;
        } else if (param.name.includes('text') || param.name.includes('content')) {
          input[param.name] = step.description;
        } else if (param.default !== undefined) {
          input[param.name] = param.default;
        } else {
          input[param.name] = goal; // Fallback
        }
      }
    }
    
    return input;
  }

  // ============================================
  // COMPLEXITY ASSESSMENT
  // ============================================

  private assessComplexity(steps: PlanStep[]): Plan['complexity'] {
    const numSteps = steps.length;
    const numDeps = steps.reduce((sum, s) => sum + s.dependencies.length, 0);
    const hasParallel = steps.some(s => s.dependencies.length > 1);
    
    if (numSteps <= 2 && numDeps <= 1) return 'simple';
    if (numSteps <= 4 && numDeps <= 4 && !hasParallel) return 'moderate';
    return 'complex';
  }

  // ============================================
  // RE-PLANNING
  // ============================================

  /**
   * Adjust plan when a step fails.
   */
  adjustPlan(original: Plan, failedStepId: string, error: string): Plan {
    const failedIndex = original.steps.findIndex(s => s.id === failedStepId);
    
    if (failedIndex === -1) return original;
    
    // Mark failed step
    const newSteps = [...original.steps];
    newSteps[failedIndex] = {
      ...newSteps[failedIndex],
      status: 'failed',
    };
    
    // Add retry step
    const retryStep: PlanStep = {
      id: `${failedStepId}-retry`,
      description: `Retry: ${newSteps[failedIndex].description}`,
      toolName: newSteps[failedIndex].toolName,
      toolInput: newSteps[failedIndex].toolInput,
      dependencies: [],
      status: 'pending',
    };
    
    // Insert retry after failed step
    newSteps.splice(failedIndex + 1, 0, retryStep);
    
    // Update dependencies for subsequent steps
    for (let i = failedIndex + 2; i < newSteps.length; i++) {
      const deps = newSteps[i].dependencies.map(d => 
        d === failedStepId ? retryStep.id : d
      );
      newSteps[i] = { ...newSteps[i], dependencies: deps };
    }
    
    return {
      ...original,
      steps: newSteps,
    };
  }
}

// Singleton
let plannerInstance: Planner | null = null;

export function getPlanner(): Planner {
  if (!plannerInstance) {
    plannerInstance = new Planner();
  }
  return plannerInstance;
}

export function createPlanner(): Planner {
  return new Planner();
}
