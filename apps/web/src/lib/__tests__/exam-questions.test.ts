import { describe, expect, it } from 'vitest';
import { buildWorld, runExam } from '@toposmith/anvil';
import { EXAM_QUESTIONS } from '../exam-questions';

/*
 * 题库自检：每道题的断言必须**在当前预置场景上成立**。
 *
 * 这条测试的作用不是"测引擎"，而是防止题库与场景一起漂 ——
 * 场景改了设备 id、改了 VLAN，题目会立刻红，而不是等用户点进去看到一堆✗。
 */
describe('教学判分题库', () => {
  it('三道题的 key 唯一', () => {
    const keys = EXAM_QUESTIONS.map((q) => q.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  for (const question of EXAM_QUESTIONS) {
    it(`${question.key}：断言在预置场景上全部通过`, () => {
      const world = buildWorld(question.build());
      const outcome = runExam(world, question.assertions);
      const failures = outcome.results
        .filter((result) => !result.pass)
        .map((result) => `${result.label}：期望 ${result.expected}，实际 ${result.actual}`);
      expect(failures).toEqual([]);
      expect(outcome.failed).toBe(0);
    });
  }
});
