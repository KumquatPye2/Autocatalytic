/** Faithful port of CatalyticNetwork.Set. See README for preserved legacy semantics. */
export const LIMITS = Object.freeze({ minLength: 2, maxLength: 4, advanceEntries: 40,
  maxEntries: 5000, maxReactions: 5000, work: 20000000, maxStringLength: 128 });

export class ResourceLimitError extends Error {
  constructor() { super('This generation exceeds the browser safety budget. The previous network is unchanged. Try a smaller food set or lower reaction probability.'); this.name = 'ResourceLimitError'; }
}

/** Classic seeded System.Random algorithm, used by the original .NET Framework model. */
export class LegacyRandom {
  constructor(seed) {
    this.values = new Array(56).fill(0);
    let mj = 161803398 - Math.abs(seed === -2147483648 ? 2147483647 : seed);
    this.values[55] = mj;
    let mk = 1;
    for (let i = 1; i < 55; i++) {
      const ii = (21 * i) % 55;
      this.values[ii] = mk;
      mk = (mj - mk) | 0;
      if (mk < 0) mk += 2147483647;
      mj = this.values[ii];
    }
    for (let k = 0; k < 4; k++) for (let i = 1; i < 56; i++) {
      this.values[i] = (this.values[i] - this.values[1 + (i + 30) % 55]) | 0;
      if (this.values[i] < 0) this.values[i] += 2147483647;
    }
    this.index = 0; this.partner = 21;
  }
  nextDouble() {
    if (++this.index >= 56) this.index = 1;
    if (++this.partner >= 56) this.partner = 1;
    let value = (this.values[this.index] - this.values[this.partner]) | 0;
    if (value === 2147483647) value--;
    if (value < 0) value += 2147483647;
    this.values[this.index] = value;
    return value / 2147483647;
  }
  next(max) { return Math.floor(this.nextDouble() * max); }
  clone() {
    const random = Object.create(LegacyRandom.prototype);
    random.values = [...this.values]; random.index = this.index; random.partner = this.partner;
    return random;
  }
}

export function validateParameters({ length, probability, seed }) {
  if (!Number.isInteger(length) || length < LIMITS.minLength || length > LIMITS.maxLength)
    throw new RangeError('Food length must be a whole number from 2 to 4. Length 1 can leave the original model without an eligible catalyst.');
  if (!Number.isFinite(probability) || probability < 0 || probability > 1)
    throw new RangeError('Reaction probability must be a number from 0 to 1.');
  if (!Number.isInteger(seed) || seed < 0 || seed > 2147483647)
    throw new RangeError('Seed must be a whole number from 0 to 2147483647.');
}

const chemical = (value, food = false) => ({ StringValue: value, IsInInitialFoodSet: food });
export class CatalyticNetwork {
  constructor({ length = 2, probability = 0.08, seed = 1 } = {}) {
    validateParameters({ length, probability, seed });
    this.parameters = { length, probability, seed };
    this.random = new LegacyRandom(seed);
    this.Chemicals = []; this.ChemicalHistory = []; this.Reactions = [];
    this.generation = 0; this.work = 0;
    for (let size = 1; size <= length; size++) for (let i = 0; i < 2 ** size; i++)
      this.Chemicals.push(chemical(i.toString(2).padStart(size, '0'), true));
    this.generateReactions(this.Chemicals);
    this.ChemicalHistory = [...this.Chemicals];
  }
  spend(amount = 1) { if ((this.work += amount) > LIMITS.work) throw new ResourceLimitError(); }
  contains(list, value) { this.spend(list.length); return list.some(item => item.StringValue === value); }
  generateReactions(chemicals) {
    for (const chem of chemicals) {
      if (this.contains(this.ChemicalHistory, chem.StringValue)) continue;
      for (const existing of this.Chemicals) {
        this.spend();
        if (this.random.nextDouble() < this.parameters.probability)
          this.addReaction(chem.StringValue, existing.StringValue);
      }
      for (let i = 1; i < chem.StringValue.length; i++) {
        this.spend();
        if (this.random.nextDouble() < this.parameters.probability)
          this.addReaction(chem.StringValue.slice(0, i), chem.StringValue.slice(i));
      }
    }
  }
  addReaction(left, right) {
    const product = left + right;
    if (product.length > LIMITS.maxStringLength) throw new ResourceLimitError();
    let catalyst;
    // Keep rejection sampling and its random draw order; safe input bounds ensure eligible food chemicals.
    do {
      this.spend();
      catalyst = this.Chemicals[this.random.next(this.Chemicals.length)].StringValue;
    } while (catalyst === left || catalyst === right || catalyst === product);
    const reaction = { Cleavages: [left, right], Catalysts: [catalyst], Condensates: [product], Realized: false };
    // Preserve catalyst-independent, order-independent legacy comparison, including multiplicity semantics.
    for (const existing of this.Reactions) {
      this.spend();
      if (existing.Cleavages.length === reaction.Cleavages.length &&
          existing.Condensates.length === reaction.Condensates.length &&
          existing.Cleavages.every(value => reaction.Cleavages.includes(value)) &&
          existing.Condensates.every(value => reaction.Condensates.includes(value))) return;
    }
    if (this.Reactions.length >= LIMITS.maxReactions) throw new ResourceLimitError();
    this.Reactions.push(reaction);
  }
  get IsAutocatalytic() {
    return this.ChemicalHistory.every(chem => this.Reactions.some(reaction =>
      reaction.Cleavages.includes(chem.StringValue) || reaction.Condensates.includes(chem.StringValue)));
  }
  get AnyUnrealized() { return this.Reactions.some(reaction => !reaction.Realized); }
  get canAdvance() { return this.Chemicals.length <= LIMITS.advanceEntries && this.AnyUnrealized; }
  advance() {
    if (!this.canAdvance) return false;
    // Work on a candidate: limits never leave a partially advanced network or consume its RNG state.
    const candidate = Object.create(CatalyticNetwork.prototype);
    Object.assign(candidate, this, { random: this.random.clone(), Chemicals: [...this.Chemicals],
      ChemicalHistory: [...this.ChemicalHistory], Reactions: this.Reactions.map(r => ({ ...r })), work: 0 });
    const next = [];
    for (const reaction of candidate.Reactions) {
      if (reaction.Realized) continue;
      for (const value of [...reaction.Cleavages, ...reaction.Condensates]) {
        // Deliberately check the previous generation only: duplicate new entries are legacy behavior.
        if (!candidate.contains(candidate.Chemicals, value)) next.push(chemical(value));
        if (next.length + candidate.Chemicals.length > LIMITS.maxEntries) throw new ResourceLimitError();
      }
      reaction.Realized = true;
    }
    candidate.generateReactions(next);
    candidate.Chemicals.push(...next);
    for (const chem of next) if (!candidate.contains(candidate.ChemicalHistory, chem.StringValue))
      candidate.ChemicalHistory.push(chem);
    candidate.generation++;
    Object.assign(this, candidate);
    return true;
  }
  snapshot() {
    return { Chemicals: this.Chemicals, ChemicalHistory: this.ChemicalHistory, Reactions: this.Reactions,
      IsAutocatalytic: this.IsAutocatalytic, AnyUnrealized: this.AnyUnrealized };
  }
}
