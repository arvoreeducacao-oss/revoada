const decoded = async (url: string) => {
  const image = new Image();
  image.referrerPolicy = "no-referrer";
  image.src = url;
  await image.decode();
};

export const photosIn = (urls: (string | null | undefined)[], atMostMs: number) =>
  Promise.race([Promise.allSettled(urls.flatMap((url) => (url ? [decoded(url)] : []))), new Promise((done) => setTimeout(done, atMostMs))]);
