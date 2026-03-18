/**
 * Phoenix v4 - Tool Interface
 * 
 * MINIMAL tool contract.
 * No abstractions. Just what's needed for an agent to act.
 * 
 * A Tool is something the agent can DO.
 */

// ============================================
// TOOL INTERFACE (Minimal)
// ============================================

export interface ToolInput {
  [key: string]: unknown;
}

export interface ToolOutput {
  success: boolean;
  result?: unknown;
  error?: string;
  metadata?: Record<string, unknown>;
}

export interface Tool {
  // Identity
  readonly name: string;
  readonly description: string;
  
  // Schema (optional but recommended)
  readonly parameters?: ToolParameter[];
  
  // Execution
  execute(input: ToolInput): Promise<ToolOutput>;
  
  // Metadata
  readonly timeout?: number; // ms
  readonly requiresConfirmation?: boolean;
  readonly dangerous?: boolean; // e.g., file deletion, API calls
}

export interface ToolParameter {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  required: boolean;
  description?: string;
  default?: unknown;
  enum?: unknown[];
}

// ============================================
// TOOL RESULT (For tracking)
// ============================================

export interface ToolResult {
  toolName: string;
  input: ToolInput;
  output: ToolOutput;
  duration: number;
  timestamp: Date;
  attempt: number;
}

// ============================================
// TOOL ERROR
// ============================================

export class ToolError extends Error {
  constructor(
    public readonly toolName: string,
    public readonly code: string,
    message: string,
    public readonly recoverable: boolean = true,
    public readonly input?: ToolInput
  ) {
    super(message);
    this.name = 'ToolError';
  }
}

// Error codes
export const ToolErrorCodes = {
  NOT_FOUND: 'TOOL_NOT_FOUND',
  INVALID_INPUT: 'INVALID_INPUT',
  EXECUTION_FAILED: 'EXECUTION_FAILED',
  TIMEOUT: 'TIMEOUT',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  RATE_LIMITED: 'RATE_LIMITED',
} as const;
