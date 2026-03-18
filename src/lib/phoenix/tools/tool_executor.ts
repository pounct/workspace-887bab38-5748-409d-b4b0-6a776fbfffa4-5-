/**
 * Phoenix v4 - Tool Executor
 * 
 * Executes tools with error handling, timeout, and retry.
 * No abstractions. Just execution.
 */

import type { Tool, ToolInput, ToolOutput, ToolResult } from './tool';
import { ToolRegistry, getToolRegistry } from './tool_registry';
import { ToolError, ToolErrorCodes } from './tool';

// ============================================
// EXECUTOR CONFIG
// ============================================

export interface ExecutorConfig {
  defaultTimeout: number;
  maxRetries: number;
  retryDelay: number;
}

const DEFAULT_CONFIG: ExecutorConfig = {
  defaultTimeout: 30000, // 30 seconds
  maxRetries: 2,
  retryDelay: 1000, // 1 second
};

// ============================================
// EXECUTION CONTEXT
// ============================================

export interface ExecutionContext {
  toolName: string;
  input: ToolInput;
  attempt: number;
  startedAt: Date;
  timeout: number;
}

// ============================================
// TOOL EXECUTOR
// ============================================

export class ToolExecutor {
  private registry: ToolRegistry;
  private config: ExecutorConfig;
  private executionHistory: ToolResult[] = [];
  private maxHistorySize = 100;

  constructor(config?: Partial<ExecutorConfig>) {
    this.registry = getToolRegistry();
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  // ============================================
  // MAIN EXECUTION
  // ============================================

  async execute(
    toolName: string,
    input: ToolInput,
    options?: ExecutionOptions
  ): Promise<ToolResult> {
    const tool = this.registry.get(toolName);
    
    if (!tool) {
      throw new ToolError(
        toolName,
        ToolErrorCodes.NOT_FOUND,
        `Tool '${toolName}' not found in registry`,
        false,
        input
      );
    }

    // Validate input
    const validation = this.registry.validateInput(toolName, input);
    if (!validation.valid) {
      throw new ToolError(
        toolName,
        ToolErrorCodes.INVALID_INPUT,
        `Invalid input: ${validation.errors.join(', ')}`,
        false,
        input
      );
    }

    const timeout = options?.timeout ?? tool.timeout ?? this.config.defaultTimeout;
    const maxRetries = options?.maxRetries ?? this.config.maxRetries;

    let lastError: Error | null = null;
    let attempt = 0;

    while (attempt <= maxRetries) {
      attempt++;
      const startedAt = new Date();

      try {
        const output = await this.executeWithTimeout(tool, input, timeout);
        const duration = Date.now() - startedAt.getTime();

        const result: ToolResult = {
          toolName,
          input,
          output,
          duration,
          timestamp: startedAt,
          attempt,
        };

        this.recordResult(result);
        return result;

      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        
        const isRecoverable = this.isRecoverableError(error);
        
        if (!isRecoverable || attempt > maxRetries) {
          break;
        }

        // Wait before retry
        await this.delay(this.config.retryDelay * attempt);
      }
    }

    // All retries exhausted
    const duration = Date.now() - (executionContext?.startedAt?.getTime() || Date.now());
    
    const result: ToolResult = {
      toolName,
      input,
      output: {
        success: false,
        error: lastError?.message || 'Unknown error',
      },
      duration,
      timestamp: new Date(),
      attempt,
    };

    this.recordResult(result);

    throw new ToolError(
      toolName,
      ToolErrorCodes.EXECUTION_FAILED,
      lastError?.message || 'Execution failed after retries',
      false,
      input
    );
  }

  // ============================================
  // TIMEOUT HANDLING
  // ============================================

  private async executeWithTimeout(
    tool: Tool,
    input: ToolInput,
    timeout: number
  ): Promise<ToolOutput> {
    return new Promise<ToolOutput>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new ToolError(
          tool.name,
          ToolErrorCodes.TIMEOUT,
          `Tool '${tool.name}' timed out after ${timeout}ms`,
          true,
          input
        ));
      }, timeout);

      tool.execute(input)
        .then(result => {
          clearTimeout(timeoutId);
          resolve(result);
        })
        .catch(error => {
          clearTimeout(timeoutId);
          reject(error);
        });
    });
  }

  // ============================================
  // ERROR CLASSIFICATION
  // ============================================

  private isRecoverableError(error: unknown): boolean {
    if (error instanceof ToolError) {
      return error.recoverable;
    }

    // Network errors are usually recoverable
    if (error instanceof Error) {
      const message = error.message.toLowerCase();
      
      // Non-recoverable errors
      if (message.includes('not found') || 
          message.includes('invalid') ||
          message.includes('permission')) {
        return false;
      }
      
      // Recoverable errors
      if (message.includes('timeout') ||
          message.includes('network') ||
          message.includes('rate limit') ||
          message.includes('temporary')) {
        return true;
      }
    }

    // Default to non-recoverable
    return false;
  }

  // ============================================
  // BATCH EXECUTION
  // ============================================

  async executeParallel(
    calls: Array<{ toolName: string; input: ToolInput }>
  ): Promise<ToolResult[]> {
    const promises = calls.map(call => 
      this.execute(call.toolName, call.input).catch(error => ({
        toolName: call.toolName,
        input: call.input,
        output: {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        },
        duration: 0,
        timestamp: new Date(),
        attempt: 1,
      }))
    );

    return Promise.all(promises);
  }

  async executeSequential(
    calls: Array<{ toolName: string; input: ToolInput }>
  ): Promise<ToolResult[]> {
    const results: ToolResult[] = [];

    for (const call of calls) {
      try {
        const result = await this.execute(call.toolName, call.input);
        results.push(result);
      } catch (error) {
        results.push({
          toolName: call.toolName,
          input: call.input,
          output: {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          },
          duration: 0,
          timestamp: new Date(),
          attempt: 1,
        });
        // Continue with next tool even if one fails
      }
    }

    return results;
  }

  // ============================================
  // HISTORY
  // ============================================

  private recordResult(result: ToolResult): void {
    this.executionHistory.push(result);
    
    if (this.executionHistory.length > this.maxHistorySize) {
      this.executionHistory.shift();
    }
  }

  getHistory(): ToolResult[] {
    return [...this.executionHistory];
  }

  getLastResult(): ToolResult | undefined {
    return this.executionHistory[this.executionHistory.length - 1];
  }

  clearHistory(): void {
    this.executionHistory = [];
  }

  // ============================================
  // UTILITY
  // ============================================

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// ============================================
// TYPES
// ============================================

export interface ExecutionOptions {
  timeout?: number;
  maxRetries?: number;
}

// Singleton
let executorInstance: ToolExecutor | null = null;

export function getToolExecutor(config?: Partial<ExecutorConfig>): ToolExecutor {
  if (!executorInstance) {
    executorInstance = new ToolExecutor(config);
  }
  return executorInstance;
}

export function createToolExecutor(config?: Partial<ExecutorConfig>): ToolExecutor {
  return new ToolExecutor(config);
}
