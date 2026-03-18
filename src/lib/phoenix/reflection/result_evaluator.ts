/**
 * Phoenix v4 - Result Evaluator
 * 
 * Evaluates the quality of execution results.
 * 
 * This is CRITICAL for intelligent behavior:
 * - Detects poor results
 * - Identifies trivial outputs
 * - Determines if retry is needed
 * - Scores result quality
 */

// ============================================
// RESULT QUALITY LEVELS
// ============================================

export type ResultQuality = 
  | 'excellent'   // Complete, accurate, useful
  | 'good'        // Acceptable, minor issues
  | 'adequate'    // Basic, needs improvement
  | 'poor'        // Incomplete or incorrect
  | 'trivial'     // No real content
  | 'failed';     // Execution failed

// ============================================
// EVALUATION CRITERIA
// ============================================

export interface EvaluationCriteria {
  minContentLength: number;
  maxContentLength: number;
  requiredElements?: string[];
  forbiddenPatterns?: RegExp[];
  minCompleteness: number; // 0-1
  expectedType?: string;
}

const DEFAULT_CRITERIA: EvaluationCriteria = {
  minContentLength: 50,
  maxContentLength: 100000,
  minCompleteness: 0.5,
};

// ============================================
// EVALUATION RESULT
// ============================================

export interface EvaluationResult {
  quality: ResultQuality;
  score: number; // 0-1
  issues: string[];
  suggestions: string[];
  shouldRetry: boolean;
  retryReason?: string;
  metadata: {
    evaluatedAt: Date;
    criteria: string[];
    checks: Record<string, boolean>;
  };
}

// ============================================
// RESULT EVALUATOR
// ============================================

export class ResultEvaluator {
  private criteria: EvaluationCriteria;
  private evaluationHistory: Map<string, EvaluationResult[]> = new Map();

  constructor(criteria?: Partial<EvaluationCriteria>) {
    this.criteria = { ...DEFAULT_CRITERIA, ...criteria };
  }

  // ============================================
  // MAIN EVALUATION
  // ============================================

  evaluate(
    result: unknown,
    context?: {
      goal?: string;
      toolName?: string;
      expectedOutput?: string;
    }
  ): EvaluationResult {
    const issues: string[] = [];
    const suggestions: string[] = [];
    const checks: Record<string, boolean> = {};
    let score = 1.0;

    // Handle null/undefined
    if (result === null || result === undefined) {
      return this.createResult('failed', 0, ['Result is null or undefined'], [], true, 'No result produced', checks);
    }

    // Convert to string for analysis
    const resultStr = this.resultToString(result);
    const resultLower = resultStr.toLowerCase();

    // ============================================
    // CHECK 1: Content Length
    // ============================================
    
    checks.hasContent = resultStr.length > 0;
    checks.meetsMinLength = resultStr.length >= this.criteria.minContentLength;
    
    if (!checks.meetsMinLength) {
      issues.push(`Result too short: ${resultStr.length} chars (min: ${this.criteria.minContentLength})`);
      suggestions.push('Expand the analysis with more details');
      score *= 0.5;
    }

    // ============================================
    // CHECK 2: Trivial Content
    // ============================================

    checks.isNonTrivial = this.isNonTrivialContent(resultStr, context?.goal);
    
    if (!checks.isNonTrivial) {
      issues.push('Result appears trivial or generic');
      suggestions.push('Provide specific analysis relevant to the goal');
      score *= 0.3;
    }

    // ============================================
    // CHECK 3: Error Indicators
    // ============================================

    checks.hasNoErrors = !this.containsErrorIndicators(resultLower);
    
    if (!checks.hasNoErrors) {
      issues.push('Result contains error indicators');
      suggestions.push('Fix the error before continuing');
      score *= 0.2;
    }

    // ============================================
    // CHECK 4: Completeness
    // ============================================

    checks.isComplete = this.assessCompleteness(resultStr, context?.goal);
    
    if (!checks.isComplete) {
      issues.push('Result appears incomplete');
      suggestions.push('Complete all parts of the task');
      score *= 0.6;
    }

    // ============================================
    // CHECK 5: Relevance to Goal
    // ============================================

    if (context?.goal) {
      checks.isRelevant = this.assessRelevance(resultStr, context.goal);
      
      if (!checks.isRelevant) {
        issues.push('Result may not be relevant to the goal');
        suggestions.push('Focus on the actual goal');
        score *= 0.7;
      }
    } else {
      checks.isRelevant = true;
    }

    // ============================================
    // CHECK 6: Required Elements (if specified)
    // ============================================

    if (this.criteria.requiredElements) {
      checks.hasRequiredElements = this.criteria.requiredElements.every(
        el => resultLower.includes(el.toLowerCase())
      );
      
      if (!checks.hasRequiredElements) {
        const missing = this.criteria.requiredElements.filter(
          el => !resultLower.includes(el.toLowerCase())
        );
        issues.push(`Missing required elements: ${missing.join(', ')}`);
        suggestions.push(`Include: ${missing.join(', ')}`);
        score *= 0.5;
      }
    } else {
      checks.hasRequiredElements = true;
    }

    // ============================================
    // DETERMINE QUALITY
    // ============================================

    const quality = this.determineQuality(score, checks, issues);
    const shouldRetry = this.shouldRetry(quality, score, checks);

    return this.createResult(
      quality,
      score,
      issues,
      suggestions,
      shouldRetry,
      shouldRetry ? this.getRetryReason(quality, issues) : undefined,
      checks
    );
  }

  // ============================================
  // EVALUATION HELPERS
  // ============================================

  private resultToString(result: unknown): string {
    if (typeof result === 'string') return result;
    if (typeof result === 'object') {
      try {
        return JSON.stringify(result);
      } catch {
        return String(result);
      }
    }
    return String(result);
  }

  private isNonTrivialContent(content: string, goal?: string): boolean {
    const trimmed = content.trim();
    
    // Check for trivial patterns
    const trivialPatterns = [
      /^.{1,20}$/, // Too short
      /^(ok|done|success|completed|yes|no|none|null)$/i,
      /^(error|failed|exception)/i,
      /^\[?\]$/, // Empty array
      /^\{\}$/, // Empty object
    ];

    for (const pattern of trivialPatterns) {
      if (pattern.test(trimmed)) {
        return false;
      }
    }

    // Check for generic placeholders
    const genericPhrases = [
      'lorem ipsum',
      'placeholder',
      'to be determined',
      'tbd',
      'not implemented',
      'coming soon',
    ];

    const lowerContent = trimmed.toLowerCase();
    if (genericPhrases.some(phrase => lowerContent.includes(phrase))) {
      return false;
    }

    // If goal is simple, content can be simple
    if (goal && goal.length < 30) {
      return trimmed.length >= 20;
    }

    // Otherwise, expect substantial content
    return trimmed.length >= 50;
  }

  private containsErrorIndicators(content: string): boolean {
    const errorIndicators = [
      'error:',
      'exception:',
      'failed to',
      'unable to',
      'cannot',
      'timed out',
      'rate limit',
      'permission denied',
      'not found',
      'invalid',
    ];

    return errorIndicators.some(indicator => content.includes(indicator));
  }

  private assessCompleteness(content: string, goal?: string): boolean {
    // Check for incomplete indicators
    const incompleteIndicators = [
      '...',
      'to be continued',
      'incomplete',
      'partial',
      'todo:',
    ];

    const lowerContent = content.toLowerCase();
    if (incompleteIndicators.some(ind => lowerContent.includes(ind))) {
      return false;
    }

    // Check for balanced content
    const hasOpening = content.includes('{') || content.includes('[') || content.includes('(');
    const hasClosing = content.includes('}') || content.includes(']') || content.includes(')');
    
    if (hasOpening && !hasClosing) {
      return false;
    }

    return true;
  }

  private assessRelevance(content: string, goal: string): boolean {
    const goalWords = goal.toLowerCase().split(/\s+/)
      .filter(w => w.length > 3 && !['this', 'that', 'with', 'from', 'have', 'will'].includes(w));
    
    if (goalWords.length === 0) return true;

    const contentLower = content.toLowerCase();
    const matchCount = goalWords.filter(w => contentLower.includes(w)).length;
    
    return matchCount >= Math.ceil(goalWords.length * 0.3);
  }

  private determineQuality(
    score: number,
    checks: Record<string, boolean>,
    issues: string[]
  ): ResultQuality {
    // Failed if any critical check failed
    if (!checks.hasContent || !checks.hasNoErrors) {
      return 'failed';
    }

    // Trivial if very short and generic
    if (!checks.isNonTrivial) {
      return 'trivial';
    }

    // Quality based on score
    if (score >= 0.9) return 'excellent';
    if (score >= 0.7) return 'good';
    if (score >= 0.5) return 'adequate';
    return 'poor';
  }

  private shouldRetry(
    quality: ResultQuality,
    score: number,
    checks: Record<string, boolean>
  ): boolean {
    // Never retry excellent or good results
    if (quality === 'excellent' || quality === 'good') {
      return false;
    }

    // Always retry failed results
    if (quality === 'failed') {
      return true;
    }

    // Retry trivial results (different approach needed)
    if (quality === 'trivial') {
      return true;
    }

    // Retry poor results if content exists
    if (quality === 'poor' && checks.hasContent) {
      return true;
    }

    // Maybe retry adequate results based on score
    if (quality === 'adequate' && score < 0.6) {
      return true;
    }

    return false;
  }

  private getRetryReason(quality: ResultQuality, issues: string[]): string {
    switch (quality) {
      case 'failed':
        return 'Execution failed, need to retry with error handling';
      case 'trivial':
        return 'Result is trivial, need more substantive analysis';
      case 'poor':
        return `Result quality is poor: ${issues[0] || 'multiple issues'}`;
      case 'adequate':
        return 'Result could be improved';
      default:
        return 'Retry recommended';
    }
  }

  // ============================================
  // RESULT CREATION
  // ============================================

  private createResult(
    quality: ResultQuality,
    score: number,
    issues: string[],
    suggestions: string[],
    shouldRetry: boolean,
    retryReason: string | undefined,
    checks: Record<string, boolean>
  ): EvaluationResult {
    return {
      quality,
      score,
      issues,
      suggestions,
      shouldRetry,
      retryReason,
      metadata: {
        evaluatedAt: new Date(),
        criteria: Object.keys(checks),
        checks,
      },
    };
  }

  // ============================================
  // HISTORY
  // ============================================

  recordEvaluation(taskId: string, result: EvaluationResult): void {
    const history = this.evaluationHistory.get(taskId) || [];
    history.push(result);
    this.evaluationHistory.set(taskId, history);
  }

  getEvaluationHistory(taskId: string): EvaluationResult[] {
    return [...(this.evaluationHistory.get(taskId) || [])];
  }
}

// Singleton
let resultEvaluatorInstance: ResultEvaluator | null = null;

export function getResultEvaluator(criteria?: Partial<EvaluationCriteria>): ResultEvaluator {
  if (!resultEvaluatorInstance) {
    resultEvaluatorInstance = new ResultEvaluator(criteria);
  }
  return resultEvaluatorInstance;
}
