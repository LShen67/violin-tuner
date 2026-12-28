// Violin tuner: how high is this note? No page, no microphone: numbers in, numbers out.
//
// A bowed string repeats itself exactly, once per cycle. The finder looks for the shift at which the sound best matches
// itself (the "normalised square difference" of McLeod and Wyvill, 2005). That gives the length of one cycle to about a
// cent. It then looks at the match many cycles further on: the same small error is shared between all those cycles, so
// the answer gets sharper each time the distance doubles.

/** Bare in-place FFT for one size (a power of two). */
class FFT {
  constructor(n) {
    this.n = n;
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i += 1) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    this.swap = new Uint32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i += 1) {
      let r = 0;
      for (let b = 0; b < bits; b += 1) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
      this.swap[i] = r;
    }
  }

  run(re, im) {
    const { n, cos, sin, swap } = this;
    for (let i = 0; i < n; i += 1) {
      const j = swap[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2;
      const step = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0; k < half; k += 1) {
          const a = start + k;
          const b = a + half;
          const c = cos[k * step];
          const s = sin[k * step];
          const tr = re[b] * c + im[b] * s;
          const ti = im[b] * c - re[b] * s;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  }
}

const FIRST_GOOD = 0.9;       // the first match at least this good, compared with the best one, is one cycle (not two)
const STILL_GOOD = 0.8;       // how well a later cycle must still match for it to sharpen the answer
const FAINT = 0.0012;         // overtones weaker than this part of the strongest one are left out
const MANY = 30;              // no more overtones than this: a sound with more of them is noise

export class PitchFinder {
  /** size: how many samples each look uses (a power of two). rate: samples a second. */
  constructor(size, rate) {
    this.size = size;
    this.rate = rate;
    this.fft = new FFT(size * 2);
    this.re = new Float64Array(size * 2);
    this.im = new Float64Array(size * 2);
    this.match = new Float64Array(size / 2 + 2);
    this.bell = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / size));
  }

  /**
   * The pitch in `samples`, looked for between `low` and `high` Hz.
   * -> { hz, clarity, level }   clarity: 1 is a perfect steady note, near 0 is noise. level: loudness, 0 to 1.
   *    hz is null when there is no note to be found.
   */
  find(samples, low, high) {
    const { size, rate, re, im, match } = this;
    let mean = 0;
    for (let i = 0; i < size; i += 1) mean += samples[i];
    mean /= size;
    let power = 0;
    for (let i = 0; i < size; i += 1) {
      const v = samples[i] - mean;
      re[i] = v;
      re[size + i] = 0;
      power += v * v;
    }
    const level = Math.sqrt(power / size);
    if (!(level > 1e-6)) return { hz: null, clarity: 0, level: 0 };

    // How well the sound matches itself at every shift, all at once, by way of its spectrum.
    im.fill(0);
    this.fft.run(re, im);
    for (let i = 0; i < size * 2; i += 1) {
      re[i] = re[i] * re[i] + im[i] * im[i];
      im[i] = 0;
    }
    this.fft.run(re, im);
    const scale = 1 / (size * 2);
    const far = size / 2;
    let both = 2 * power;
    for (let lag = 0; lag <= far + 1; lag += 1) {
      match[lag] = both > 0 ? (2 * re[lag] * scale) / both : 0;
      const a = samples[lag] - mean;
      const b = samples[size - 1 - lag] - mean;
      both -= a * a + b * b;
    }

    // The peaks between low and high. Everything before the first dip below zero is the sound matching itself unshifted.
    const from = Math.max(2, Math.floor(rate / high));
    const to = Math.min(far, Math.ceil(rate / low));
    let lag = 1;
    while (lag < to && match[lag] > 0) lag += 1;
    let best = 0;
    const peaks = [];
    for (lag = Math.max(lag, from); lag <= to; lag += 1) {
      if (match[lag] > 0 && match[lag] > match[lag - 1] && match[lag] >= match[lag + 1]) {
        const { height } = this.top(lag);
        peaks.push([lag, height]);
        if (height > best) best = height;
      }
    }
    const [first] = peaks.find(([, h]) => h >= best * FIRST_GOOD) || [0];
    if (!first) return { hz: null, clarity: 0, level };

    let cycle = this.top(first).at;
    const clarity = Math.min(1, this.top(first).height);
    for (let n = 2; n * cycle < far - 2; n = Math.min(n * 2, Math.max(n + 1, Math.floor((far - 2) / cycle)))) {
      const near = this.climb(Math.round(n * cycle), Math.max(2, Math.ceil(cycle * 0.08)));
      if (!near || match[near] < STILL_GOOD * clarity) break;
      cycle = this.top(near).at / n;
      if ((n + 1) * cycle >= far - 2) break;
    }
    return { hz: rate / cycle, clarity, level };
  }

  /**
   * The overtones that stand out in `samples` between `low` and `high` Hz, the strongest first: [{ hz, power }].
   * Two strings bowed at once have no pitch in common that find() could give, but their overtones can be told apart.
   */
  partials(samples, low, high) {
    const { size, rate, re, im, bell } = this;
    for (let i = 0; i < size; i += 1) {
      re[i] = samples[i] * bell[i];
      re[size + i] = 0;
    }
    im.fill(0);
    this.fft.run(re, im);
    const step = rate / (size * 2);
    const power = (i) => re[i] * re[i] + im[i] * im[i];
    const found = [];
    for (let i = Math.max(1, Math.floor(low / step)); i < Math.min(size - 1, high / step); i += 1) {
      const here = power(i);
      if (here > power(i - 1) && here >= power(i + 1)) {
        const [a, b, c] = [power(i - 1), here, power(i + 1)].map((p) => Math.log(p + 1e-30));
        found.push({ hz: (i + (0.5 * (a - c)) / (a - 2 * b + c || 1)) * step, power: here });
      }
    }
    found.sort((x, y) => y.power - x.power);
    return found.filter((p) => p.power > found[0].power * FAINT).slice(0, MANY);
  }

  /** The top of the peak within `reach` of a shift, or 0. */
  climb(centre, reach) {
    const { match } = this;
    let at = 0;
    for (let i = Math.max(1, centre - reach); i <= Math.min(match.length - 2, centre + reach); i += 1) {
      if (match[i] > match[i - 1] && match[i] >= match[i + 1] && (!at || match[i] > match[at])) at = i;
    }
    return at;
  }

  /** The top of a peak between the samples: a parabola through the three points around it. */
  top(i) {
    const { match } = this;
    const a = match[i - 1];
    const b = match[i];
    const c = match[i + 1];
    const bend = a - 2 * b + c;
    if (!bend) return { at: i, height: b };
    const shift = (0.5 * (a - c)) / bend;
    return { at: i + shift, height: b - 0.25 * (a - c) * shift };
  }
}
