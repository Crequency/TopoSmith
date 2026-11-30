/**
 * 教学判分（FR-90）
 *
 * 选一道内置题 → 点「判分」→ 逐条显示通过 / 失败与**证据链**。
 * 不做模糊评分：每条断言都是可核对的事实（原因码、瓶颈速率、环路数量）。
 */

import { useState } from 'react';
import { useApp } from '../state/store';
import { EXAM_QUESTIONS } from '../lib/exam-questions';
import { Button } from './ui';

export function ExamPanel() {
  const scenario = useApp((s) => s.scenario);
  const exam = useApp((s) => s.exam);
  const setExamQuestion = useApp((s) => s.setExamQuestion);
  const runExam = useApp((s) => s.runExam);
  const [expanded, setExpanded] = useState<string | null>(null);

  const question = EXAM_QUESTIONS.find((item) => item.key === exam.questionKey);
  const stale = exam.outcome !== null && exam.ranOn !== scenario.updatedAt;

  return (
    <section className="flex flex-col gap-2 p-3">
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] font-semibold text-slate-300">教学判分</span>
        <span className="text-[10px] text-slate-500">把期望结论写成断言</span>
        {exam.outcome && (
          <span
            className={`ml-auto shrink-0 text-[10px] ${
              exam.outcome.failed === 0 ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {exam.outcome.passed} / {exam.outcome.results.length} 通过
          </span>
        )}
      </div>

      <select
        value={exam.questionKey ?? ''}
        onChange={(event) => setExamQuestion(event.target.value || null)}
        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
      >
        {EXAM_QUESTIONS.map((item) => (
          <option key={item.key} value={item.key}>
            {item.title}
          </option>
        ))}
      </select>

      {question && <p className="text-[10px] leading-snug text-slate-500">{question.prompt}</p>}

      <div className="flex flex-wrap items-center gap-1.5">
        <Button variant="primary" onClick={runExam} title="按当前拓扑跑一遍断言">
          判分
        </Button>
        <span className="text-[10px] text-slate-500">
          场景：{scenario.name}（{scenario.devices.length} 台）
        </span>
      </div>

      {stale && (
        <p className="rounded border border-amber-800 bg-amber-500/10 px-2 py-1 text-[10px] leading-snug text-amber-200">
          拓扑已改动，下面结果来自改动之前 —— 请重新判分。
        </p>
      )}

      {exam.outcome ? (
        <ul className="space-y-1">
          {exam.outcome.results.map((result) => {
            const open = expanded === result.id;
            return (
              <li key={result.id} className="rounded border border-slate-800 bg-slate-950/40">
                <button
                  type="button"
                  onClick={() => setExpanded(open ? null : result.id)}
                  className="flex w-full items-baseline gap-1.5 px-2 py-1 text-left text-[10px]"
                >
                  <span className={result.pass ? 'text-emerald-300' : 'text-rose-300'}>
                    {result.pass ? '✓' : '✗'}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-slate-300">{result.label}</span>
                  <span className={result.pass ? 'text-slate-500' : 'text-rose-300'}>
                    {result.pass ? '' : result.actual}
                  </span>
                </button>
                {open && (
                  <div className="border-t border-slate-800 px-2 py-1 text-[10px] leading-snug">
                    <div className="text-slate-500">
                      期望：<span className="text-slate-300">{result.expected}</span> ｜ 实际：
                      <span className={result.pass ? 'text-emerald-300' : 'text-rose-300'}>
                        {result.actual}
                      </span>
                    </div>
                    {result.evidence && (
                      <ol className="mt-1 space-y-0.5">
                        {result.evidence.steps.map((step, index) => (
                          <li key={step.code + index} className="text-slate-400">
                            <span className="text-slate-500">{index + 1}.</span> {step.title}
                            <span className="ml-1 text-slate-600">{step.code}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                    {!result.evidence && (
                      <div className="mt-1 text-slate-500">这条断言没有证据链（例如环路计数）。</div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-[10px] leading-snug text-slate-500">
          选一道题点「判分」。断言只看原因码 / 瓶颈速率 / 环路数量 —— 同一拓扑永远同一结果，
          所以判分不需要人工复核。
        </p>
      )}
    </section>
  );
}
