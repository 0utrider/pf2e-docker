// Half or double of a damage roll, without filling the console.

// Foundry's Roll.fromTerms makes an empty roll before it fills it in, and PF2e's damage parser reports that one as broken
// each time: "" for every kind of damage and "{}" for the roll. What comes out is right.
const FALSE_ALARM = /^Failed to parse damage formula "(?:\{\})?"$/;

/** `share` of a damage roll, as the system works it out. */
export function scaled(roll, share) {
  const { error } = console;
  console.error = (...args) => (FALSE_ALARM.test(String(args[0])) ? undefined : error.apply(console, args));
  try {
    return roll.alter(share, 0);
  } finally {
    console.error = error;
  }
}
