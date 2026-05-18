  const express = require('express');
  const axios = require('axios');
  const { Log, getToken, BASE_URL } = require('../logger');

  const app = express();
  app.use(express.json());

  const TYPE_WEIGHT = { 'Placement': 3, 'Result': 2, 'Event': 1 };

  function getPriority(notif) {
    const weight = TYPE_WEIGHT[notif.Type] || 1;
    const minutesAgo = (Date.now() - new Date(notif.Timestamp)) / 60000;
    const recency = Math.max(0, 10 - minutesAgo / 60);
    return parseFloat((weight * 10 + recency).toFixed(2));
  }

  app.get('/api/priority-inbox', async (req, res) => {
    try {
      const n = parseInt(req.query.n) || 10;

      await Log('backend', 'info', 'route', 'Priority inbox endpoint hit');

      const token = await getToken();
      const notifsRes = await axios.get(`${BASE_URL}/notifications`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      const notifications = notifsRes.data.notifications;

      const scored = notifications.map(notif => ({
        ...notif,
        priorityScore: getPriority(notif)
      }));

      scored.sort((a, b) => b.priorityScore - a.priorityScore);
      const topN = scored.slice(0, n);

      await Log('backend', 'info', 'handler', 'Priority inbox computed');

      res.json({
        totalNotifications: notifications.length,
        topN: n,
        priorityInbox: topN
      });
    } catch (err) {
      console.error('Error:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  app.listen(3001, () => {
    console.log("server is running on port 3001");
  });
