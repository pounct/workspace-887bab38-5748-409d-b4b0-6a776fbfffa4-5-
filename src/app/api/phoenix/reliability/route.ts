/**
 * Phoenix v4 - Reliability Test
 * 
 * OBJECTIVE: Prove Phoenix can survive tool failures.
 * 
 * Tests the Execution Reliability Layer components.
 */

import { NextResponse } from 'next/server';

export async function GET() {
  const logs: string[] = [];
  const log = (msg: string) => logs.push(msg);

  // Track results
  const results = {
    retryPolicy: false,
    failureHandler: false,
    stepState: false,
    taskLifecycle: false,
    failureRecovery: false,
  };

  try {
    log('=== Phoenix v4 - Reliability Test ===');
    log('');
    log('OBJECTIVE: Prove Phoenix can survive tool failures');
    log('');

    // Import execution components
    const { 
      getStepStateManager,
      getFailureHandler,
      getTaskLifecycleManager,
    } = await import('@/lib/phoenix/execution');

    // Get RetryPolicy from step executor
    const { RETRY_POLICIES } = await import('@/lib/phoenix/execution/retry_policy');

    // Test 1: Retry Policy Configuration
    log('TEST 1: Retry Policy Configuration');
    log('---');

    const defaultPolicy = RETRY_POLICIES.default;
    log(`  Max retries: ${defaultPolicy.maxRetries}`);
    log(`  Initial delay: ${defaultPolicy.initialDelay}ms`);
    log(`  Max delay: ${defaultPolicy.maxDelay}ms`);
    log(`  Backoff multiplier: ${defaultPolicy.backoffMultiplier}`);

    const hasValidPolicy = 
      defaultPolicy.maxRetries > 0 &&
      defaultPolicy.initialDelay > 0 &&
      defaultPolicy.maxDelay >= defaultPolicy.initialDelay;

    results.retryPolicy = hasValidPolicy;
    log(`  Result: ${results.retryPolicy ? 'PASS' : 'FAIL'}`);
    log('');

    // Test 2: Failure Handler
    log('TEST 2: Failure Handler');
    log('---');

    const failureHandler = getFailureHandler();

    // Test 1: TIMEOUT with retries left
    const fail1 = failureHandler.handleFailure({
      stepId: 'step-a',
      taskId: 'test-task',
      error: 'Request timed out',
      errorCode: 'TIMEOUT',
      attempt: 1,
      maxAttempts: 3,
    });
    log(`  TIMEOUT (attempt 1/3) → Action: ${fail1.action}`);
    log(`  Recoverable: ${fail1.recoverable}`);

    // Test 2: TIMEOUT max attempts reached
    const fail2 = failureHandler.handleFailure({
      stepId: 'step-b',
      taskId: 'test-task',
      error: 'Still timing out',
      errorCode: 'TIMEOUT',
      attempt: 3,
      maxAttempts: 3,
    });
    log(`  TIMEOUT (attempt 3/3) → Action: ${fail2.action}`);
    log(`  Recoverable: ${fail2.recoverable}`);

    // Test 3: Critical error
    const fail3 = failureHandler.handleFailure({
      stepId: 'step-c',
      taskId: 'test-task',
      error: 'Permission denied',
      errorCode: 'PERMISSION_DENIED',
      attempt: 1,
      maxAttempts: 3,
    });
    log(`  PERMISSION_DENIED → Action: ${fail3.action}`);
    log(`  Recoverable: ${fail3.recoverable}`);

    results.failureHandler = 
      fail1.recoverable && 
      !fail2.recoverable && 
      !fail3.recoverable;
    
    log(`  Result: ${results.failureHandler ? 'PASS' : 'FAIL'}`);
    log('');

    // Test 3: Step State Management
    log('TEST 3: Step State Management');
    log('---');

    const stepManager = getStepStateManager();
    stepManager.clear();

    // Create test steps
    const step1 = stepManager.createStep({
      taskId: 'reliability-test',
      description: 'Test step 1',
      toolName: 'test_tool',
    });

    const step2 = stepManager.createStep({
      taskId: 'reliability-test',
      description: 'Test step 2',
      dependencies: [step1.id],
    });

    log(`  Created 2 steps`);

    // Start and complete step 1
    stepManager.startStep(step1.id);
    stepManager.completeStep(step1.id, { result: 'success' });
    
    const step1Status = stepManager.getStep(step1.id)?.status;
    log(`  Step 1 status: ${step1Status}`);

    // Check dependencies
    const depsMet = stepManager.areDependenciesMet(step2.id);
    log(`  Step 2 dependencies met: ${depsMet}`);

    // Get ready steps
    const readySteps = stepManager.getReadySteps('reliability-test');
    log(`  Ready steps: ${readySteps.length}`);

    results.stepState = 
      step1Status === 'completed' && 
      depsMet && 
      readySteps.length === 1;

    log(`  Result: ${results.stepState ? 'PASS' : 'FAIL'}`);
    log('');

    // Test 4: Task Lifecycle
    log('TEST 4: Task Lifecycle');
    log('---');

    const lifecycle = getTaskLifecycleManager();

    // Test valid transitions
    const canStart = lifecycle.canTransition('pending', 'running');
    log(`  pending → running: ${canStart}`);

    const canComplete = lifecycle.canTransition('running', 'completed');
    log(`  running → completed: ${canComplete}`);

    const canGoBack = lifecycle.canTransition('completed', 'running');
    log(`  completed → running: ${canGoBack} (should be false)`);

    // Test terminal states
    const isTerminal = lifecycle.isTerminal('completed');
    log(`  'completed' is terminal: ${isTerminal}`);

    results.taskLifecycle = canStart && canComplete && !canGoBack && isTerminal;
    log(`  Result: ${results.taskLifecycle ? 'PASS' : 'FAIL'}`);
    log('');

    // Test 5: Failure Recovery Simulation
    log('TEST 5: Failure Recovery Simulation');
    log('---');

    stepManager.clear();

    // Create a step
    const recoveryStep = stepManager.createStep({
      taskId: 'failure-test',
      description: 'Step that will fail then recover',
      maxRetries: 3,
    });

    // Simulate failure and retry
    stepManager.startStep(recoveryStep.id);
    stepManager.failStep(recoveryStep.id, 'Temporary error', true);
    
    log(`  After failure: ${stepManager.getStep(recoveryStep.id)?.status}`);
    log(`  Retries: ${stepManager.getStep(recoveryStep.id)?.retries}`);

    // Check if can retry
    const canRetry = stepManager.canRetry(recoveryStep.id);
    log(`  Can retry: ${canRetry}`);

    // Prepare for retry
    if (canRetry) {
      stepManager.prepareRetry(recoveryStep.id);
      log(`  After prepare retry: ${stepManager.getStep(recoveryStep.id)?.status}`);
    }

    // Complete on retry
    stepManager.startStep(recoveryStep.id);
    stepManager.completeStep(recoveryStep.id, { result: 'recovered' });
    
    const finalStatus = stepManager.getStep(recoveryStep.id)?.status;
    log(`  Final status: ${finalStatus}`);

    results.failureRecovery = finalStatus === 'completed';
    log(`  Result: ${results.failureRecovery ? 'PASS' : 'FAIL'}`);
    log('');

    // Get final stats
    const stats = stepManager.getStats();
    log('Final Statistics:');
    log(`  Total steps: ${stats.total}`);
    log(`  Completed: ${stats.completed}`);
    log(`  Failed: ${stats.failed}`);
    log(`  Total retries: ${stats.totalRetries}`);
    log('');

    // Summary
    log('========================================');
    const allPassed = Object.values(results).every(r => r);

    if (allPassed) {
      log('[PASS] ALL RELIABILITY TESTS PASSED');
      log('Phoenix can survive tool failures!');
    } else {
      log('[FAIL] SOME TESTS FAILED');
      Object.entries(results).forEach(([name, passed]) => {
        log(`  ${name}: ${passed ? 'PASS' : 'FAIL'}`);
      });
    }
    log('========================================');

    return NextResponse.json({
      success: allPassed,
      logs,
      tests: results,
      stats,
    });

  } catch (error) {
    log('');
    log(`[ERROR] ${error instanceof Error ? error.message : 'Unknown error'}`);
    if (error instanceof Error && error.stack) {
      log(`Stack: ${error.stack.split('\n').slice(0, 5).join('\n')}`);
    }

    return NextResponse.json({
      success: false,
      logs,
      error: error instanceof Error ? error.message : 'Unknown error',
      tests: results,
    }, { status: 500 });
  }
}
