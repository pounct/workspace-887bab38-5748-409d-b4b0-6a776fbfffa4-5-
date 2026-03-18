/**
 * Phoenix v4 - API Route
 * 
 * REST API for interacting with Phoenix Agent
 * Phase 2: Now with action capability
 */

import { NextRequest, NextResponse } from 'next/server';
import { getPhoenix, createPhoenix, type PlanExecutionResult } from '@/lib/phoenix';
import type { Plan } from '@/lib/phoenix/planning';

// Singleton Phoenix instance
let phoenix = createPhoenix({ id: 'phoenix-main', name: 'Phoenix v4' });

// Initialize on first request
let initialized = false;

async function ensureInitialized() {
  if (!initialized) {
    await phoenix.initialize();
    initialized = true;
  }
}

export async function GET(request: NextRequest) {
  await ensureInitialized();
  
  const { searchParams } = new URL(request.url);
  const action = searchParams.get('action');
  
  switch (action) {
    case 'state':
      return NextResponse.json({
        success: true,
        data: phoenix.getState(),
      });
      
    case 'tasks':
      return NextResponse.json({
        success: true,
        data: phoenix.getTasks(),
      });
      
    case 'memory':
      return NextResponse.json({
        success: true,
        data: phoenix.getMemory(),
      });
      
    case 'context':
      return NextResponse.json({
        success: true,
        data: phoenix.getContext(),
      });
      
    case 'metrics':
      return NextResponse.json({
        success: true,
        data: phoenix.getMetrics(),
      });
      
    case 'plan':
      return NextResponse.json({
        success: true,
        data: phoenix.getPlan(),
      });
      
    case 'tools':
      return NextResponse.json({
        success: true,
        data: phoenix.getAvailableTools(),
      });
      
    case 'all':
    default:
      return NextResponse.json({
        success: true,
        data: {
          state: phoenix.getState(),
          tasks: phoenix.getTasks(),
          memory: phoenix.getMemory(),
          context: phoenix.getContext(),
          metrics: phoenix.getMetrics(),
          plan: phoenix.getPlan(),
          tools: phoenix.getAvailableTools(),
        },
      });
  }
}

export async function POST(request: NextRequest) {
  await ensureInitialized();
  
  try {
    const body = await request.json();
    const { action, payload } = body;
    
    switch (action) {
      case 'process': {
        const result = await phoenix.process(payload.goal);
        return NextResponse.json({
          success: true,
          data: result,
        });
      }
      
      case 'execute-plan': {
        const plan = payload.plan as Plan;
        const result: PlanExecutionResult = await phoenix.executePlan(plan);
        return NextResponse.json({
          success: true,
          data: result,
        });
      }
      
      case 'reset': {
        phoenix.reset();
        return NextResponse.json({
          success: true,
          message: 'Phoenix reset successfully',
        });
      }
      
      case 'register-tool': {
        phoenix.registerTool(payload.name, payload.handler);
        return NextResponse.json({
          success: true,
          message: `Tool '${payload.name}' registered`,
        });
      }
      
      default:
        return NextResponse.json({
          success: false,
          error: `Unknown action: ${action}`,
        }, { status: 400 });
    }
  } catch (error) {
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    }, { status: 500 });
  }
}
