// Which settings and design parts each kind of card uses, so a business sees only what applies to its card:
// a balance card has no stamps, reward or "full card" rules; a library has no reward at all; and so on.
// Used by the settings form, the card editor and the customer's card.

/** The three kinds the owner can switch between in the settings (the others are set when the business is made). */
export const SWITCHABLE = ["stamps", "cashback", "average"] as const;

export type ProgramFields = {
  /** The stamps / cashback / average choice (only between those three). */
  chooser: boolean;
  /** The card collects stamps: stamp icon and color, the stamp banner in the wallet, a sample stamp count. */
  stamps: boolean;
  /** "Purchases to the reward". */
  target: boolean;
  /** The reward's description (and the gift label on a stamp card). */
  reward: boolean;
  /** The label shown when a stamp reward is ready. */
  giftLabel: boolean;
  /** "Keep collecting or redeem first" when the card is full. */
  rewardMode: boolean;
  /** How long an earned reward stays valid. */
  expiry: boolean;
  /** "Bring a friend" bonus stamps. */
  referral: boolean;
};

export function programFields(program: string | null | undefined, apptExtra?: string | null): ProgramFields {
  const p = program || "stamps";
  const stampCard = p === "stamps";
  const average = p === "average";
  const apptStamps = p === "appointments" && (apptExtra === "stamps" || apptExtra === "points");
  return {
    chooser: (SWITCHABLE as readonly string[]).includes(p),
    stamps: stampCard || average || (p === "appointments" && apptExtra === "stamps"),
    target: stampCard || average,
    reward: !["cashback", "library", "gift"].includes(p),
    giftLabel: stampCard || apptStamps,
    rewardMode: stampCard,
    expiry: stampCard || average || apptStamps,
    referral: stampCard,
  };
}
