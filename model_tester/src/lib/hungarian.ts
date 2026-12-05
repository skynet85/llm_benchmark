/**
 * The Hungarian definite article in front of a word: „a” or „az”.
 *
 * A sentence built with a fixed „a” is wrong as soon as the word after it
 * starts with a vowel — „Minőségben a olmo vezet”, „mind a 5 generált tokent”
 * — and those sentences end up on the exported card. Numbers go by how they
 * are read out: 1 (egy), 1000 (ezer), 5, 50, 500 (öt…) take „az”; 10, 100,
 * 2, 2000 take „a”.
 *
 * Letters are judged by the letter, not by how an acronym is spelled out:
 * that is right for model names, which are read as words.
 */
export function az(word: string | number): 'a' | 'az' {
  const text = String(word).trim();
  const lead = text.match(/^\d[\d\s  .]*/)?.[0].replace(/\D/g, '');
  if (lead) {
    // The spoken number starts with its leading group of up to three digits:
    // 12 000 is „tizenkétezer”, 1 500 is „ezerötszáz”.
    const group = lead.slice(0, lead.length % 3 || 3);
    return group === '1' || group[0] === '5' ? 'az' : 'a';
  }
  return /^[aáeéiíoóöőuúüű]/i.test(text) ? 'az' : 'a';
}

/** The word with its article in front: „az olmo”, „a qwen3-8b”, „az 5”. */
export function withArticle(word: string | number): string {
  return `${az(word)} ${word}`;
}
