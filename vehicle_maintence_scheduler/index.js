const express = require('express');
const axios = require('axios');
const { Log, getToken, BASE_URL } = require('../logger');
const { solveKnapsack } = require('./knapsack');

const app = express();
app.use(express.json());

app.get('/api/schedule', async (req, res) => {
  await Log('backend', 'info', 'route', 'Schedule endpoint hit');

  const token = await getToken();
  const depotsRes = await axios.get(`${BASE_URL}/depots`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const vehiclesRes = await axios.get(`${BASE_URL}/vehicles`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });

  const depots = depotsRes.data.depots;
  const vehicles = vehiclesRes.data.vehicles;

  const results = depots.map(depot => {
    const result = solveKnapsack(vehicles, depot.MechanicHours);
    return {
      depot: `D${depot.ID}`,
      budget: `${depot.MechanicHours}h`,
      selectedTasks: result.selectedTasks.map(t => ({
        taskID: t.TaskID,
        duration: `${t.Duration}h`,
        impact: t.Impact
      })),
      totalDuration: `${result.totalDuration}h`,
      totalImpact: result.totalImpact
    };
  });

  await Log('backend', 'info', 'handler', 'Schedule computed');

  res.json(results);
});

app.listen(3000, () => {
  console.log("running");
});
