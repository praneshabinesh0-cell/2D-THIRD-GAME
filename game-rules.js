(function (root) {
  "use strict";

  const rules = Object.freeze({
    comboFor(stunnedCount) {
      if (stunnedCount < 2) return null;
      const multiplier = Math.min(4, Math.floor(stunnedCount));
      return {
        multiplier,
        bonus: multiplier === 2 ? 100 : multiplier === 3 ? 200 : 300,
        label: multiplier === 2 ? "2x STUN!" : multiplier === 3 ? "3x STUN!" : "MEGA SLAM!"
      };
    },

    scoreFor(basePoints, multiplier) {
      return Math.round(basePoints * Math.max(1, Math.min(4, multiplier)));
    },

    overlapsAabb(first, second) {
      return first.x < second.x + second.width &&
        first.x + first.width > second.x &&
        first.y < second.y + second.height &&
        first.y + first.height > second.y;
    }
  });

  root.GroundbreakRules = rules;
  if (typeof module !== "undefined" && module.exports) module.exports = rules;
})(globalThis);
