export async function askInstructor(caseData, playerState) {
  const hints = caseData.hints || [];
  const index = Math.min(playerState.hintsUsed, hints.length - 1);
  const fallback = hints[index] || '先把報告主張放上證據板，再想想它的來源是否存在，以及來源是否支持主張。';

  try {
    const response = await fetch('/api/instructor-hint', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ caseId: caseData.id, marks: playerState.marks, clues: playerState.clues }),
      signal: AbortSignal.timeout(17000),
    });
    if (response.ok && response.status !== 204) {
      const { hint } = await response.json();
      if (typeof hint === 'string' && hint.trim()) return hint.trim();
    }
  } catch {
    // 沒有執行後端或模型無法連線時，改用關卡內建提示。
  }
  return fallback;
}
