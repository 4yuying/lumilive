// Use elapsed time rather than frame counts so slow devices react promptly.
// A long recovery window prevents rapid quality changes around the threshold.
export class RenderBudget {
  private slow = 0
  private fast = 0
  private level = 0

  get scale() {
    return this.level === 0 ? 1 : this.level === 1 ? 0.85 : 0.72
  }

  sample(ms: number) {
    if (ms <= 0 || ms > 250) {
      this.slow = this.fast = 0
      return false
    }
    this.slow = ms > 36 ? this.slow + ms : Math.max(0, this.slow - ms * 2)
    this.fast = ms < 21 ? this.fast + ms : Math.max(0, this.fast - ms * 4)
    if (this.slow >= 1100 && this.level < 2) this.level++
    else if (this.fast >= 10000 && this.level > 0) this.level--
    else return false
    this.slow = this.fast = 0
    return true
  }
}
