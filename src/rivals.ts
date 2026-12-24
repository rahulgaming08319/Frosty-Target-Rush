import { FriendToastEvent, RivalEntry } from './types';
import { ytPlayables } from './ytPlayables';

interface SimRival extends RivalEntry {
  baseRate: number;
  comboStreak: number;
  nextBurstSec: number;
}

const RIVAL_TEMPLATES: Array<{ id: string; name: string; color: string; baseRate: number }> = [
  { id: 'maya', name: 'Maya', color: '#38e8ff', baseRate: 48 },
  { id: 'leo', name: 'Leo', color: '#ffb84d', baseRate: 38 },
  { id: 'sam', name: 'Sam', color: '#a6ff6b', baseRate: 28 },
];

const CAMEO_FRIENDS = ['Friend', 'Priya', 'Arjun'];

export class RivalManager {
  private rivals: SimRival[] = [];
  private toastCooldown = 3.2;
  private elapsed = 0;
  private announcedThresholds = new Set<string>();
  private lastPlayerRank = 4;
  private rngState = 1337;

  reset(seed = Date.now() & 0xffff): void {
    this.rngState = seed || 1337;
    this.elapsed = 0;
    this.toastCooldown = 2.8;
    this.announcedThresholds.clear();
    this.lastPlayerRank = 4;
    this.rivals = RIVAL_TEMPLATES.map((t, idx) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      score: 0,
      baseRate: t.baseRate,
      comboStreak: 1,
      nextBurstSec: 2.2 + idx * 1.4 + this.rand() * 1.8,
    }));
  }

  private rand(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  update(dt: number, playerScore: number): FriendToastEvent | null {
    this.elapsed += dt;
    this.toastCooldown -= dt;

    let pendingToast: FriendToastEvent | null = null;

    for (const r of this.rivals) {
      r.nextBurstSec -= dt;
      if (r.nextBurstSec <= 0) {
        // Organic score burst with mild rubber-banding so competition feels lively
        const gap = playerScore - r.score;
        const rubberBoost = r.id === 'maya' && gap > 400 ? 1.25 : 1.0;
        const roll = this.rand();
        let gain = 0;
        let wasCombo = false;
        let wasBullseye = false;

        if (roll < 0.22) {
          r.comboStreak = Math.min(6, r.comboStreak + 1);
          gain = Math.round((150 + this.rand() * 120) * Math.min(r.comboStreak, 4) * rubberBoost);
          gain = Math.round(gain / 50) * 50;
          wasCombo = r.comboStreak >= 3;
        } else if (roll < 0.48) {
          r.comboStreak = Math.min(5, r.comboStreak + 1);
          gain = Math.round((200 + this.rand() * 150) * rubberBoost);
          gain = Math.round(gain / 50) * 50;
          wasBullseye = true;
        } else if (roll < 0.85) {
          gain = Math.round((100 + this.rand() * 150) * rubberBoost);
          gain = Math.round(gain / 50) * 50;
        } else {
          // Occasional miss resets rival combo
          r.comboStreak = 1;
          gain = 0;
        }

        const prevScore = r.score;
        r.score += gain;
        r.nextBurstSec = 2.4 + this.rand() * 2.8;

        // Generate upbeat friend toast if cooldown ready
        if (this.toastCooldown <= 0 && !pendingToast && gain >= 150) {
          const milestones = [500, 1000, 1200, 2000, 3000, 4500];
          const hitMilestone = milestones.find(
            (m) => prevScore < m && r.score >= m && !this.announcedThresholds.has(`${r.id}_${m}`),
          );

          if (hitMilestone) {
            this.announcedThresholds.add(`${r.id}_${hitMilestone}`);
            const formatted = ytPlayables.formatNumber(hitMilestone);
            if (hitMilestone === 500 && this.rand() < 0.45) {
              pendingToast = {
                text: `Friend scored 500!`,
                subtext: 'AR SQUAD FEED • MILESTONE',
                accentColor: '#38e8ff',
                badge: 'LIVE',
              };
            } else {
              pendingToast = {
                text: `${r.name} just passed ${formatted}!`,
                subtext: `RIVAL SURGE • ${ytPlayables.formatNumber(r.score)} PTS`,
                accentColor: r.color,
                badge: 'RIVAL',
              };
            }
          } else if (wasCombo) {
            pendingToast = {
              text: `${r.name} hit a x${r.comboStreak} combo!`,
              subtext: `+${gain} PTS STREAK`,
              accentColor: '#ffd24d',
              badge: `x${r.comboStreak}`,
            };
          } else if (wasBullseye && this.rand() < 0.35) {
            pendingToast = {
              text: `${r.name} snagged a Golden Bell!`,
              subtext: `+${Math.max(400, gain)} BONUS PTS`,
              accentColor: '#ffd44d',
              badge: 'BELL',
            };
          } else if (wasBullseye && this.rand() < 0.65) {
            pendingToast = {
              text: `${r.name} scored ${gain}!`,
              subtext: 'BULLSEYE LOCK-ON',
              accentColor: r.color,
              badge: 'HIT',
            };
          } else {
            const cameo = CAMEO_FRIENDS[Math.floor(this.rand() * CAMEO_FRIENDS.length)];
            const displayGain = gain >= 400 ? 500 : Math.max(250, Math.round(gain / 50) * 50);
            pendingToast = {
              text: `${cameo} scored ${displayGain}!`,
              subtext: 'NEARBY AR PLAYER',
              accentColor: '#38e8ff',
              badge: 'LIVE',
            };
          }
          this.toastCooldown = 4.6 + this.rand() * 2.6;
        }
      }
    }

    // Celebrate player overtaking a rival!
    const standings = this.getStandings(playerScore);
    const playerRank = standings.findIndex((e) => e.isPlayer) + 1;
    if (playerRank < this.lastPlayerRank && playerScore >= 300 && this.toastCooldown <= 1.2 && !pendingToast) {
      const passed = standings[playerRank]; // the rival just below player
      if (passed && !passed.isPlayer) {
        pendingToast = {
          text: playerRank === 1 ? `You took #1 from ${passed.name}!` : `You passed ${passed.name}!`,
          subtext: `RANK UP • #${playerRank} IN ARENA`,
          accentColor: '#6bffb8',
          badge: `#${playerRank}`,
        };
        this.toastCooldown = 4.2;
      }
    }
    this.lastPlayerRank = playerRank;

    return pendingToast;
  }

  getStandings(playerScore: number): RivalEntry[] {
    const list: RivalEntry[] = [
      ...this.rivals.map((r) => ({
        id: r.id,
        name: r.name,
        score: r.score,
        color: r.color,
        isPlayer: false,
      })),
      {
        id: 'player',
        name: 'YOU',
        score: playerScore,
        color: '#ffffff',
        isPlayer: true,
      },
    ];
    list.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.isPlayer ? -1 : b.isPlayer ? 1 : 0;
    });
    return list;
  }
}
