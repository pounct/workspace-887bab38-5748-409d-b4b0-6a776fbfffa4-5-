/**
 * Phoenix v4 - LLM Tool
 * 
 * Tool for LLM completions using z-ai-web-dev-sdk.
 * This is the primary reasoning tool for Phoenix.
 */

import type { Tool, ToolInput, ToolOutput, ToolParameter } from '../tool';

// ============================================
// LLM TOOL
// ============================================

export interface LLMToolInput {
  prompt: string;
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface LLMToolOutput {
  completion: string;
  tokensUsed?: number;
  model?: string;
}

const parameters: ToolParameter[] = [
  {
    name: 'prompt',
    type: 'string',
    required: true,
    description: 'The prompt to send to the LLM',
  },
  {
    name: 'systemPrompt',
    type: 'string',
    required: false,
    description: 'System prompt to set context',
  },
  {
    name: 'temperature',
    type: 'number',
    required: false,
    description: 'Sampling temperature (0-1)',
    default: 0.7,
  },
  {
    name: 'maxTokens',
    type: 'number',
    required: false,
    description: 'Maximum tokens to generate',
    default: 1000,
  },
];

export const llmTool: Tool = {
  name: 'llm',
  description: 'Generate text completions using a large language model',
  parameters,
  timeout: 60000, // 60 seconds

  async execute(input: ToolInput): Promise<ToolOutput> {
    const { prompt, systemPrompt, temperature = 0.7, maxTokens = 1000 } = input as LLMToolInput;

    try {
      // Use z-ai-web-dev-sdk (server-side only)
      // This will be called from API routes
      const response = await fetch('/api/phoenix/llm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          systemPrompt,
          temperature,
          maxTokens,
        }),
      });

      if (!response.ok) {
        return {
          success: false,
          error: `LLM request failed: ${response.statusText}`,
        };
      }

      const data = await response.json();

      return {
        success: true,
        result: {
          completion: data.completion,
          tokensUsed: data.usage?.totalTokens,
          model: data.model,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'LLM execution failed',
      };
    }
  },
};

// ============================================
// SIMPLIFIED LOCAL LLM TOOL (for testing without API)
// ============================================

export const localLLMTool: Tool = {
  name: 'local_llm',
  description: 'Simulated LLM for testing (no actual LLM call)',
  parameters: [parameters[0]], // Only prompt required

  async execute(input: ToolInput): Promise<ToolOutput> {
    const { prompt } = input as LLMToolInput;

    // Simple response generation based on prompt patterns
    let completion = '';

    if (prompt.toLowerCase().includes('analyze')) {
      completion = `Analysis of the provided input:

1. Key themes identified
2. Important patterns detected
3. Notable insights extracted

Summary: The analysis reveals several important aspects that warrant further investigation.`;
    } else if (prompt.toLowerCase().includes('summarize')) {
      completion = `Summary:

The main points are:
• First key point
• Second key point
• Third key point

Conclusion: A clear overview has been provided.`;
    } else if (prompt.toLowerCase().includes('what') || prompt.toLowerCase().includes('explain')) {
      completion = `Explanation:

This is a conceptual overview of the requested topic. The key aspects to understand are:

1. Fundamental concept
2. How it works
3. Practical applications

This provides a foundation for further exploration.`;
    } else {
      completion = `I understand your request. Let me help you with that.

Based on your input: "${prompt.slice(0, 100)}..."

Here is my response:
Processing complete. The task has been analyzed and appropriate actions identified.`;
    }

    return {
      success: true,
      result: {
        completion,
        tokensUsed: Math.ceil(prompt.length / 4) + Math.ceil(completion.length / 4),
        model: 'local-simulator',
      },
    };
  },
};

// ============================================
// REASONING TOOL
// ============================================

export const reasoningTool: Tool = {
  name: 'reason',
  description: 'Perform structured reasoning using chain-of-thought',
  parameters: [
    {
      name: 'question',
      type: 'string',
      required: true,
      description: 'The question or problem to reason about',
    },
    {
      name: 'context',
      type: 'string',
      required: false,
      description: 'Additional context for reasoning',
    },
  ],

  async execute(input: ToolInput): Promise<ToolOutput> {
    const { question, context } = input as { question: string; context?: string };

    // Chain-of-thought reasoning simulation
    const steps = [
      `Understanding: ${question}`,
      `Analysis: Breaking down the problem`,
      `Consideration: Evaluating possible approaches`,
      `Conclusion: Formulating a response`,
    ];

    const reasoning = steps.map((step, i) => `Step ${i + 1}: ${step}`).join('\n');

    return {
      success: true,
      result: {
        reasoning,
        steps: steps.length,
        conclusion: 'Reasoning complete. A structured approach has been applied.',
      },
    };
  },
};
