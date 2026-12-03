const editionCovers: Record<string, string> = {
  '01': '/assets/edition/cover-01.svg',
  '02': '/assets/edition/cover-02.svg',
  '03': '/assets/edition/cover-03.svg',
  '04': '/assets/edition/cover-04.svg',
  '05': '/assets/edition/cover-05.svg',
  '06': '/assets/edition/cover-06.svg',
};

/** Restyle only built-in covers; uploaded artwork and its stored path stay untouched. */
export function displayCover(source: string): string {
  const match = /^\/assets\/covers\/cover-(0[1-6])\.svg$/.exec(source);
  return match ? editionCovers[match[1]] : source;
}
