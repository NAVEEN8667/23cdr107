function solveKnapsack(tasks, capacity) {
  const n = tasks.length;

  const dp = [];
  for (let i = 0; i <= n; i++) {
    dp[i] = new Array(capacity + 1).fill(0);
  }

  for (let i = 1; i <= n; i++) {
    for (let w = 0; w <= capacity; w++) {
      dp[i][w] = dp[i - 1][w];
      if (tasks[i - 1].Duration <= w) {
        const take = dp[i - 1][w - tasks[i - 1].Duration] + tasks[i - 1].Impact;
        dp[i][w] = Math.max(dp[i][w], take);
      }
    }
  }

  const selected = [];
  let w = capacity;
  for (let i = n; i > 0; i--) {
    if (dp[i][w] !== dp[i - 1][w]) {
      selected.push(tasks[i - 1]);
      w -= tasks[i - 1].Duration;
    }
  }

  return {
    selectedTasks: selected.reverse(),
    totalImpact: dp[n][capacity],
    totalDuration: selected.reduce((sum, t) => sum + t.Duration, 0)
  };
}

module.exports = { solveKnapsack };
