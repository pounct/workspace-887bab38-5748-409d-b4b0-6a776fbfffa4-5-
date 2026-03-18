/**
 * Phoenix v4 - Basic Tools
 * 
 * Exports all basic tools for Phoenix.
 */

import { getToolRegistry } from '../tool_registry';
import type { Tool } from '../tool';

// Import tools
export { llmTool, localLLMTool, reasoningTool } from './llm_tool';
export { memoryStoreTool, memoryRetrieveTool, memoryStatsTool } from './memory_tool';
export { textAnalyzeTool, textTransformTool, textExtractTool } from './text_tool';

// Import types
export type { LLMToolInput, LLMToolOutput } from './llm_tool';

// ============================================
// TOOL REGISTRATION
// ============================================

import { llmTool, localLLMTool, reasoningTool } from './llm_tool';
import { memoryStoreTool, memoryRetrieveTool, memoryStatsTool } from './memory_tool';
import { textAnalyzeTool, textTransformTool, textExtractTool } from './text_tool';

/**
 * Register all basic tools with the tool registry.
 */
export function registerBasicTools(): void {
  const registry = getToolRegistry();

  // LLM tools
  registry.register(localLLMTool, 'llm'); // Using local for demo
  registry.register(reasoningTool, 'reasoning');

  // Memory tools
  registry.register(memoryStoreTool, 'memory');
  registry.register(memoryRetrieveTool, 'memory');
  registry.register(memoryStatsTool, 'memory');

  // Text tools
  registry.register(textAnalyzeTool, 'text');
  registry.register(textTransformTool, 'text');
  registry.register(textExtractTool, 'text');
}

/**
 * Get all basic tools as an array.
 */
export function getBasicTools(): Tool[] {
  return [
    localLLMTool,
    reasoningTool,
    memoryStoreTool,
    memoryRetrieveTool,
    memoryStatsTool,
    textAnalyzeTool,
    textTransformTool,
    textExtractTool,
  ];
}
