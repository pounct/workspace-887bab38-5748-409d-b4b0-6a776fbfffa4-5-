/**
 * Phoenix v4 - Task Decomposer
 * 
 * Breaks down complex goals into manageable subtasks.
 * 
 * Simple heuristics for decomposition:
 * 1. Check if goal has multiple verbs (e.g., "analyze and summarize")
 * 2. Check if goal has temporal markers (e.g., "first, then, after")
 * 3. Check if goal has conjunctives (e.g., "and, or, also")
 */

import type { Task, TaskPriority } from '../types';

// ============================================
// DECOMPOSITION TYPES
// ============================================

export interface SubGoal {
  id: string;
  goal: string;
  order: number;
  dependencies: string[];
  priority: TaskPriority;
}

export interface DecompositionResult {
  original: string;
  subgoals: SubGoal[];
  strategy: 'sequential' | 'parallel' | 'mixed';
}

// ============================================
// DECOMPOSITION PATTERNS
// ============================================

/**
 * Patterns for detecting decomposable goals.
 */
const CONJUNCTIONS = ['and', 'then', 'after that', 'also', 'additionally', 'next', 'finally'];
const SEQUENTIAL_MARKERS = ['first', 'then', 'next', 'after', 'finally', 'before'];
const PARALLEL_MARKERS = ['simultaneously', 'at the same time', 'in parallel', 'concurrently'];

// ============================================
// TASK DECOMPOSER
// ============================================

export class TaskDecomposer {
  // ============================================
  // MAIN DECOMPOSITION
  // ============================================

  decompose(goal: string): DecompositionResult {
    // 1. Check if decomposition is needed
    if (!this.needsDecomposition(goal)) {
      return {
        original: goal,
        subgoals: [{
          id: this.generateId(),
          goal,
          order: 0,
          dependencies: [],
          priority: 'normal',
        }],
        strategy: 'sequential',
      };
    }

    // 2. Try different decomposition strategies
    const result = 
      this.trySequentialDecomposition(goal) ||
      this.tryConjunctiveDecomposition(goal) ||
      this.tryDefaultDecomposition(goal);

    return result;
  }

  // ============================================
  // NEEDS DECOMPOSITION CHECK
  // ============================================

  private needsDecomposition(goal: string): boolean {
    // Multiple verbs
    const verbs = this.extractVerbs(goal);
    if (verbs.length > 1) return true;

    // Sequential markers
    if (SEQUENTIAL_MARKERS.some(m => goal.toLowerCase().includes(m))) return true;

    // Conjunctions
    if (CONJUNCTIONS.some(c => goal.toLowerCase().includes(` ${c} `))) return true;

    // Long goal (more than 20 words)
    if (goal.split(/\s+/).length > 20) return true;

    return false;
  }

  // ============================================
  // SEQUENTIAL DECOMPOSITION
  // ============================================

  private trySequentialDecomposition(goal: string): DecompositionResult | null {
    const lowerGoal = goal.toLowerCase();
    const parts: { text: string; order: number }[] = [];

    // Look for sequential markers
    let found = false;
    for (const marker of SEQUENTIAL_MARKERS) {
      if (lowerGoal.includes(marker)) {
        found = true;
        break;
      }
    }

    if (!found) return null;

    // Split by sequential markers
    let remaining = goal;
    let order = 0;
    let lastDependency = '';

    for (const marker of SEQUENTIAL_MARKERS) {
      const regex = new RegExp(`(.+?)\\s+${marker}\\s+(.+)`, 'i');
      const match = remaining.match(regex);
      
      if (match) {
        parts.push({ text: match[1].trim(), order: order++ });
        remaining = match[2];
      }
    }

    if (parts.length > 0) {
      parts.push({ text: remaining.trim(), order });
    }

    if (parts.length < 2) return null;

    // Create subgoals with dependencies
    const subgoals: SubGoal[] = parts.map((part, i) => ({
      id: this.generateId(),
      goal: part.text,
      order: i,
      dependencies: i > 0 ? [parts[i - 1] ? this.generateId() : ''] : [],
      priority: 'normal' as TaskPriority,
    }));

    // Fix dependencies with actual IDs
    let prevId = '';
    for (let i = 0; i < subgoals.length; i++) {
      subgoals[i].dependencies = prevId ? [prevId] : [];
      prevId = subgoals[i].id;
    }

    return {
      original: goal,
      subgoals,
      strategy: 'sequential',
    };
  }

  // ============================================
  // CONJUNCTIVE DECOMPOSITION
  // ============================================

  private tryConjunctiveDecomposition(goal: string): DecompositionResult | null {
    const lowerGoal = goal.toLowerCase();
    
    // Find conjunctions
    for (const conj of CONJUNCTIONS) {
      const pattern = new RegExp(`(.+?)\\s+${conj}\\s+(.+)`, 'i');
      const match = goal.match(pattern);
      
      if (match) {
        const part1 = match[1].trim();
        const part2 = match[2].trim();
        
        if (part1 && part2) {
          const id1 = this.generateId();
          const id2 = this.generateId();
          
          return {
            original: goal,
            subgoals: [
              {
                id: id1,
                goal: part1,
                order: 0,
                dependencies: [],
                priority: 'normal',
              },
              {
                id: id2,
                goal: part2,
                order: 1,
                dependencies: SEQUENTIAL_MARKERS.includes(conj) ? [id1] : [],
                priority: 'normal',
              },
            ],
            strategy: SEQUENTIAL_MARKERS.includes(conj) ? 'sequential' : 'parallel',
          };
        }
      }
    }

    return null;
  }

  // ============================================
  // DEFAULT DECOMPOSITION
  // ============================================

  private tryDefaultDecomposition(goal: string): DecompositionResult {
    // Extract verbs and create steps
    const verbs = this.extractVerbs(goal);
    
    if (verbs.length >= 2) {
      // Create subgoals based on verbs
      const subgoals: SubGoal[] = verbs.map((verb, i) => ({
        id: this.generateId(),
        goal: this.extractGoalForVerb(goal, verb),
        order: i,
        dependencies: i > 0 ? [this.generateId()] : [],
        priority: 'normal' as TaskPriority,
      }));
      
      // Fix dependencies
      let prevId = '';
      for (const sg of subgoals) {
        sg.dependencies = prevId ? [prevId] : [];
        prevId = sg.id;
      }
      
      return {
        original: goal,
        subgoals,
        strategy: 'sequential',
      };
    }

    // No decomposition possible
    return {
      original: goal,
      subgoals: [{
        id: this.generateId(),
        goal,
        order: 0,
        dependencies: [],
        priority: 'normal',
      }],
      strategy: 'sequential',
    };
  }

  // ============================================
  // VERB EXTRACTION
  // ============================================

  private extractVerbs(text: string): string[] {
    // Common action verbs in goals
    const actionVerbs = [
      'analyze', 'create', 'build', 'search', 'find', 'generate',
      'process', 'transform', 'extract', 'summarize', 'compare',
      'evaluate', 'review', 'design', 'implement', 'test',
      'deploy', 'optimize', 'refactor', 'debug', 'document',
    ];

    const lowerText = text.toLowerCase();
    return actionVerbs.filter(verb => lowerText.includes(verb));
  }

  private extractGoalForVerb(fullGoal: string, verb: string): string {
    // Try to extract the part of the goal related to this verb
    const lowerGoal = fullGoal.toLowerCase();
    const verbIndex = lowerGoal.indexOf(verb);
    
    if (verbIndex === -1) return fullGoal;
    
    // Find the end of this clause
    const afterVerb = fullGoal.slice(verbIndex);
    const endMarkers = [' and ', ' then ', ' after ', ' finally ', ','];
    
    let endIndex = afterVerb.length;
    for (const marker of endMarkers) {
      const idx = afterVerb.toLowerCase().indexOf(marker);
      if (idx !== -1 && idx < endIndex) {
        endIndex = idx;
      }
    }
    
    return afterVerb.slice(0, endIndex).trim();
  }

  // ============================================
  // UTILITY
  // ============================================

  private generateId(): string {
    return `sg-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
  }
}

// Singleton
let decomposerInstance: TaskDecomposer | null = null;

export function getTaskDecomposer(): TaskDecomposer {
  if (!decomposerInstance) {
    decomposerInstance = new TaskDecomposer();
  }
  return decomposerInstance;
}

export function createTaskDecomposer(): TaskDecomposer {
  return new TaskDecomposer();
}
