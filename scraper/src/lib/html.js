import * as cheerio from 'cheerio';

/** Return every <table> in the page as an array of rows of cleaned cell text. */
export function extractTables(html) {
  const $ = cheerio.load(html);
  return $('table')
    .toArray()
    .map((table) =>
      $(table)
        .find('tr')
        .toArray()
        // Only direct cells, so a nested layout table doesn't leak into its parent's rows.
        .map((tr) => $(tr).children('th, td').toArray().map((cell) => $(cell).text().replace(/\s+/g, ' ').trim()))
        .filter((cells) => cells.some(Boolean)),
    );
}
