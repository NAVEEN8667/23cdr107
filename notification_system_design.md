# Notification System Design

## Stage 1

A notification system where students can view, read and delete notifications.

**Endpoints:**
- `GET /api/notifications` — get all notifications (supports `?page=1&limit=20`)
- `GET /api/notifications/:id` — get single notification
- `PATCH /api/notifications/:id/read` — mark as read
- `PATCH /api/notifications/read-all` — mark all as read
- `GET /api/notifications/unread-count` — unread count
- `DELETE /api/notifications/:id` — delete

All endpoints need `Authorization: Bearer <token>` header.

**Notification JSON:**
```json
{
  "id": "uuid",
  "studentID": 1042,
  "title": "Assignment Due",
  "message": "Math assignment due tomorrow",
  "type": "reminder",
  "isRead": false,
  "createdAt": "2025-05-18T09:30:00Z",
  "readAt": null
}
```

**Error responses:** 401 for unauthorized, 404 for not found, 400 for bad request. All errors return `{ "error": "message" }`.

**Real-time:** Used SSE (Server-Sent Events) since notifications go only server to client. Simpler than WebSocket and browser reconnects automatically. On the backend, Redis Pub/Sub broadcasts events so it works even with multiple server instances.



## Stage 2

**Database:** PostgreSQL — good indexing, ACID transactions, supports partitioning and partial indexes which we need later.

**Schema:**
```sql
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    studentID INTEGER NOT NULL,
    title VARCHAR(255),
    message TEXT,
    type VARCHAR(50),
    isRead BOOLEAN DEFAULT FALSE,
    createdAt TIMESTAMP DEFAULT NOW(),
    readAt TIMESTAMP
);
CREATE INDEX idx_student ON notifications(studentID, isRead, createdAt DESC);
```

**Queries:**
```sql
-- fetch paginated
SELECT id, title, message, type, createdAt FROM notifications
WHERE studentID=$1 ORDER BY createdAt DESC LIMIT $2 OFFSET $3;

-- mark read
UPDATE notifications SET isRead=TRUE, readAt=NOW() WHERE id=$1;

-- mark all read
UPDATE notifications SET isRead=TRUE, readAt=NOW() WHERE studentID=$1 AND isRead=FALSE;

-- unread count
SELECT COUNT(*) FROM notifications WHERE studentID=$1 AND isRead=FALSE;
```

**Scaling issues when data grows:**
- Queries slow down → use composite and partial indexes
- Table gets huge → partition by month (`PARTITION BY RANGE (createdAt)`)
- Too many read requests → add read replicas
- Old data piling up → archive read notifications older than 90 days to separate table



## Stage 3

**Slow query:**
```sql
SELECT * FROM notifications WHERE studentID=1042 AND isRead=false ORDER BY createdAt DESC;
```
Slow because: no index (scans all 5M rows), `SELECT *` fetches unnecessary columns, no LIMIT returns everything, sorting without index is expensive.

**Fix:**
```sql
CREATE INDEX idx_unread ON notifications(studentID, createdAt DESC) WHERE isRead=FALSE;

SELECT id, title, message, type, createdAt FROM notifications
WHERE studentID=1042 AND isRead=false ORDER BY createdAt DESC LIMIT 20;
```

Partial index stores only unread rows so it stays small. Selecting specific columns enables index-only scan. LIMIT reduces data transfer. This brings query time from ~3 seconds to under 1ms.

**Index every column?** No. Each index slows down every INSERT/UPDATE/DELETE because all indexes must be updated. Also wastes disk and can confuse the query planner into picking wrong indexes. Only create indexes for columns you actually filter/sort on.

**Placement notifications in last 7 days:**
```sql
SELECT DISTINCT studentID FROM notifications
WHERE notificationType='Placement' AND createdAt >= NOW()-INTERVAL '7 days';
```



## Stage 4

DB gets overwhelmed because every page load for every student hits the database directly.

**Solution: Redis cache + pagination**
- Cache first page of each student's notifications in Redis (key: `notifs:student:1042`)
- Set TTL of 5 minutes so stale data expires automatically
- When new notification arrives, delete that student's cache entry
- Frontend fetches only 20 notifications per page (lazy loading on scroll)
- Use PgBouncer for connection pooling to handle concurrent connections

This reduces database load by ~90% because most requests are served from cache.



## Stage 5

Current code runs everything sequentially for 50,000 students — too slow, no error handling, if email fails at student 200 the rest are skipped, and HR has to wait until everything finishes.

**Should DB save and email happen together?** No. Email depends on external APIs which can fail, timeout or rate-limit. DB operations are local and fast. They need different error handling — email needs retries with backoff, DB rarely fails. Keeping them together means one failure blocks the other.

**Fix: use a message queue (RabbitMQ or Redis Queue)**
1. Bulk insert all 50,000 notifications into DB in one batch query (fast)
2. Push email/push jobs into the queue
3. Return instant response to HR
4. Background workers pick jobs from queue and process them
5. Failed jobs retry with exponential backoff (2s, 4s, 8s...)
6. After 3 retries, move to dead letter queue for manual review

This makes it non-blocking, fault-tolerant, and horizontally scalable by adding more workers.



## Stage 6

**Priority Inbox** — show top N most important notifications first.

Priority score = type_weight × 10 + recency_score

| Type | Weight |
|---|---|
| Placement | 3 |
| Result | 2 |
| Event | 1 |

Recency score is higher for newer notifications (calculated from timestamp).

**Maintaining top 10 efficiently:** Use a min-heap of size 10. For each incoming notification, compare its priority with the minimum element in the heap. If higher, replace it. This gives O(n) time complexity which is better than sorting everything (O(n log n)).

See `priority_inbox/index.js` for the working implementation that fetches from the API and displays the top 10 ranked notifications.