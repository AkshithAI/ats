/**
 * Decay Service — background sweep scheduler.
 * Uses recursive setTimeout (not setInterval) to prevent overlap.
 * Checks for expired pending_response applications every interval.
 */

const pipelineService = require('./pipelineService');
const auditService = require('./auditService');
const { STATUS, EVENT_TYPE } = require('../utils/constants');

class DecayService {
  constructor(pool) {
    this.pool = pool;
    this.timer = null;
    this.running = false;
  }

  /**
   * Start the decay sweep loop.
   * @param {number} intervalMs - Sweep interval in milliseconds (default: 60000)
   */
  start(intervalMs = 60000) {
    console.log(`[DecayService] Started (interval: ${intervalMs}ms)`);

    const sweep = async () => {
      if (this.running) return; // guard against overlap
      this.running = true;
      try {
        const decayed = await this.processPendingDecays();
        if (decayed > 0) {
          console.log(`[DecayService] Processed ${decayed} expired application(s)`);
        }
      } catch (err) {
        console.error('[DecayService] Sweep error:', err.message);
      } finally {
        this.running = false;
        this.timer = setTimeout(sweep, intervalMs);
      }
    };

    // Run first sweep immediately
    sweep();
  }

  /**
   * Stop the decay sweep loop.
   */
  stop() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
      console.log('[DecayService] Stopped');
    }
  }

  /**
   * Process all expired pending_response applications.
   * Uses FOR UPDATE SKIP LOCKED to avoid blocking concurrent operations.
   *
   * For each expired app:
   * - If decay_count + 1 >= max_decay_count → auto-withdraw
   * - Else → decay back to waitlisted at penalized position (back of queue)
   * - Then promote next waitlisted applicant
   */
  async processPendingDecays() {
    const client = await this.pool.connect();
    let decayedCount = 0;

    try {
      await client.query('BEGIN');

      // Find all expired pending_response applications
      // SKIP LOCKED avoids blocking if someone is acknowledging concurrently
      const { rows: expired } = await client.query(`
        SELECT a.id, a.job_id, a.decay_count, a.status,
               jo.max_decay_count, jo.decay_window_hours
        FROM applications a
        JOIN job_openings jo ON jo.id = a.job_id
        WHERE a.status = 'pending_response'
          AND a.acknowledge_deadline < NOW()
        FOR UPDATE OF a SKIP LOCKED
      `);

      for (const app of expired) {
        if (app.decay_count + 1 >= app.max_decay_count) {
          // Max decays reached — auto-withdraw
          await pipelineService.autoWithdraw(client, app.id, app.job_id);
        } else {
          // Decay back to waitlist at penalized position
          await pipelineService.decayToWaitlist(
            client, app.id, app.job_id, app.decay_count + 1
          );
        }

        // Promote the next person in line for this job
        await pipelineService.promoteNext(app.job_id, client);
        decayedCount++;
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return decayedCount;
  }
}

module.exports = DecayService;
