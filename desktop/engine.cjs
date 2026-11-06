class Engine {
  constructor({ now, wall, saveInterval }) {
    this.now = now; this.wall = wall; this.saveInterval = saveInterval;
    this.session = null; this.paused = false; this.finished = false; this.total = 0;
    this.last = now(); this.wallLast = wall(); this.decision = { allowed: false, reason: 'Not started' }; this.idleRemaining = Infinity;
    // Monotonic time is fractional. Carry sub-millisecond remainders between
    // samples so a long session cannot drift away from real elapsed time.
    this.carry = 0; this.wallEnd = 0;
  }
  advance(block = false) {
    const now = this.now(), wall = this.wall(), gap = Math.max(0, now - this.last);
    if (this.session && !this.paused && this.decision.allowed && !block && gap <= 1200) {
      const elapsed = Math.max(0, Math.min(gap, this.idleRemaining));
      this.carry += elapsed;
      const ms = Math.floor(this.carry);
      if (ms > 0) {
        this.carry -= ms;
        // Rebase after wall-clock changes; monotonic duration is always authoritative.
        // Never write a segment before the previous saved endpoint, even if the
        // system clock was moved backwards while the session was running.
        let start = Math.abs((wall - this.wallLast) - gap) < 2000 ? this.wallLast : wall - gap;
        if (this.wallEnd > 0 && start < this.wallEnd) start = this.wallEnd;
        const end = Math.round(start + ms);
        this.saveInterval({ session: this.session, start: Math.round(start), end, ms, ...this.decision });
        this.total += ms;
        this.wallEnd = end;
      }
    }
    this.idleRemaining = Math.max(0, this.idleRemaining - gap);
    this.last = now; this.wallLast = wall;
  }
  update(decision, idleRemaining = Infinity, block = false) {
    this.advance(block); this.decision = decision; this.idleRemaining = idleRemaining;
  }
  start(id) { if (this.session) throw new Error('Finish the current session first.'); this.advance(); this.session = id; this.total = 0; this.carry = 0; this.wallEnd = 0; this.paused = false; this.finished = false; }
  pause() { if (!this.session) return; this.advance(); this.paused = true; }
  resume() { if (!this.session) return; this.advance(); this.paused = false; }
  finish() { this.advance(); const id = this.session; this.session = null; this.finished = true; return id; }
  state() { return !this.session ? (this.finished ? 'Session Finished' : 'Not Started') : this.paused ? 'Manually Paused' : this.decision.allowed ? 'Counting' : this.decision.idle ? 'Waiting — Idle' : 'Waiting — Unapproved Application'; }
}
module.exports = { Engine };
