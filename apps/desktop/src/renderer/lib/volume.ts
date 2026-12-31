const PERCEIVED_LOUDNESS_EXPONENT = 5 / 3;

export const gainOfPercent = (percent: number) => {
  const ratio = Math.max(0, percent) / 100;
  return ratio <= 1 ? ratio ** PERCEIVED_LOUDNESS_EXPONENT : ratio;
};

export const percentForEmbed = (percent: number) => Math.round(gainOfPercent(Math.min(100, percent)) * 100);
