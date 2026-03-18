/**
 * Phoenix v4 - Reflection Test
 * 
 * OBJECTIVE: Prove Phoenix can evaluate its own work and improve.
 */

import { NextResponse } from 'next/server';

export async function GET() {
  const logs: string[] = [];
  const log = (msg: string) => logs.push(msg);

  const results = {
    resultEvaluator: false,
    planEvaluator: false,
    selfReflection: false,
    improvementLoop: false,
    badResultDetection: false,
    improvementSuggestion: false,
  };

  try {
    log('=== Phoenix v4 - Reflection Layer Test ===');
    log('');
    log('OBJECTIVE: Prove Phoenix can evaluate its own work');
    log('');

    // Import reflection components
    const { getResultEvaluator } = await import('@/lib/phoenix/reflection/result_evaluator');
    const { getPlanEvaluator } = await import('@/lib/phoenix/reflection/plan_evaluator');
    const { getSelfReflection } = await import('@/lib/phoenix/reflection/self_reflection');
    const { getImprovementLoop } = await import('@/lib/phoenix/reflection/improvement_loop');

    // ============================================
    // TEST 1: Result Evaluator
    // ============================================
    log('TEST 1: Result Evaluator');
    log('---');

    const resultEvaluator = getResultEvaluator();

    // Test excellent result
    const excellentResult = resultEvaluator.evaluate(
      'This is a comprehensive analysis of the input. The key findings include: 1) Clear structure, 2) Relevant examples, 3) Actionable recommendations. The analysis demonstrates deep understanding of the subject matter.',
      { goal: 'analyze this text' }
    );
    log(`  Excellent result quality: ${excellentResult.quality}`);
    log(`  Score: ${excellentResult.score.toFixed(2)}`);
    log(`  Should retry: ${excellentResult.shouldRetry}`);

    // Test trivial result
    const trivialResult = resultEvaluator.evaluate('ok', { goal: 'analyze this data' });
    log(`  Trivial result quality: ${trivialResult.quality}`);
    log(`  Should retry: ${trivialResult.shouldRetry}`);
    
    results.resultEvaluator = 
      excellentResult.quality === 'excellent' && 
      !excellentResult.shouldRetry &&
      trivialResult.quality === 'trivial' && 
      trivialResult.shouldRetry;

    log(`  Result: ${results.resultEvaluator ? 'PASS' : 'FAIL'}`);
    log('');

    // ============================================
    // TEST 2: Plan Evaluator
    // ============================================
    log('TEST 2: Plan Evaluator');
    log('---');

    const planEvaluator = getPlanEvaluator();
    const { getPlanner } = await import('@/lib/phoenix/planning/planner');
    
    // Create a test plan
    const testPlan = getPlanner().plan('analyze this dataset');

    // Evaluate plan
    const planResult = planEvaluator.evaluate(testPlan, { 
      goal: 'analyze this dataset',
      availableTools: ['text_analyze', 'local_llm'],
    });

    log(`  Plan quality: ${planResult.quality}`);
    log(`  Step count: ${planResult.metadata.stepCount}`);
    log(`  Issues: ${planResult.issues.length}`);

    results.planEvaluator = planResult.quality !== 'invalid';

    log(`  Result: ${results.planEvaluator ? 'PASS' : 'FAIL'}`);
    log('');

    // ============================================
    // TEST 3: Self Reflection
    // ============================================
    log('TEST 3: Self Reflection');
    log('---');

    const selfReflection = getSelfReflection();

    // Create reflection on execution
    const reflectionResult = selfReflection.reflect({
      goal: 'test goal',
      task: {
        id: 'test-task',
        goal: 'test goal',
        status: 'completed',
        steps: [],
        subtasks: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      result: 'Test result',
    });

    log(`  Reflections: ${reflectionResult.reflections.length}`);
    log(`  Overall score: ${reflectionResult.overallScore.toFixed(2)}`);
    log(`  Needs improvement: ${reflectionResult.needsImprovement}`);

    results.selfReflection = reflectionResult.reflections.length > 0;

    log(`  Result: ${results.selfReflection ? 'PASS' : 'FAIL'}`);
    log('');

    // ============================================
    // TEST 4: Improvement Loop
    // ============================================
    log('TEST 4: Improvement Loop');
    log('---');

    const improvementLoop = getImprovementLoop();

    // Test evaluate and improve
    const improveResult = improvementLoop.evaluateAndImprove(
      'create detailed analysis',
      'Basic result that more depth needed'
    );

    log(`  Evaluation quality: ${improveResult.evaluation.quality}`);
    log(`  Needs improvement: ${improveResult.needsImprovement}`);
    log(`  Suggested actions: ${improveResult.suggestedActions.length}`);

    results.improvementLoop = improveResult.suggestedActions.length > 0;

    log(`  Result: ${results.improvementLoop ? 'PASS' : 'FAIL' });
    log('');

    // ============================================
    // TEST 5: Bad Result Detection
    // ============================================
    log('TEST 5: Bad Result Detection');
    log('---');

    // Test that Phoenix detects bad results
    const badResultEval = resultEvaluator.evaluate('', { goal: 'analyze complex data' });
    const isBadResult = badResultEval.quality === 'failed' || 
      badResultEval.quality === 'trivial' ||
      badResultEval.quality === 'poor';

    results.badResultDetection = isBadResult && badResultEval.shouldRetry;

    log(`  Bad result detected: ${isBadResult}`);
    log(`  Quality: ${badResultEval.quality}`);
    log(`  Should retry: ${badResultEval.shouldRetry}`);
    log(`  Result: ${results.badResultDetection ? 'PASS' : 'FAIL'}`);
    log('');

    // ============================================
    // TEST 6: Improvement Suggestion
    // ============================================
    log('TEST 6: Improvement Suggestion');
    log('---');

    const badAnalysisReflection = selfReflection.reflect({
      goal: 'create comprehensive analysis',
      result: 'Analysis done.',
    });

    log(`  Lessons learned: ${badAnalysisReflection.lessonsLearned.length}`);
    log(`  Next steps: ${badAnalysisReflection.nextSteps.slice(0, 2).join(', ')}`);

    results.improvementSuggestion = 
      badAnalysisReflection.lessonsLearned.length > 0 &&
      badAnalysisReflection.nextSteps.length > 0;

    log(`  Result: ${results.improvementSuggestion ? 'PASS' : 'FAIL'}`);
    log('');

    // ============================================
    // SUMMARY
    // ============================================
    log('========================================');
    const allPassed = Object.values(results).every(r => r);

    if (allPassed) {
      log('[PASS] ALL REFLECTION TESTS PASSED');
      log('Phoenix can evaluate and improve its own work!');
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
      summary: {
        canEvaluateResults: results.resultEvaluator,
        canEvaluatePlans: results.planEvaluator,
        canReflect: results.selfReflection,
        canImprove: results.improvementLoop,
        detectsBadResults: results.badResultDetection,
        suggestsImprovements: results.improvementSuggestion,
      },
    });

  } catch (error) {
    log('');
    log(`[ERROR] ${error instanceof Error ? error.message : 'Unknown error'}`);

    return NextResponse.json({
      success: false,
      logs,
      error: error instanceof Error ? error.message : 'Unknown error',
      tests: results,
    }, { status: 500 });
  }
}
