const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

export function speechPhrases(text: string) {
  const phrases: string[] = [];
  for (const { segment } of sentences.segment(text)) {
    let words = segment.trim().split(/\s+/).filter(Boolean);
    while (words.length) {
      const limit = phrases.length === 0 ? 10 : 25;
      let length = Math.min(words.length, limit);
      if (words.length > limit) {
        const clauseEnd = words.slice(0, limit).findLastIndex((word, i) => i >= 2 && /[,;:—]$/.test(word));
        if (clauseEnd >= 0) length = clauseEnd + 1;
      }
      phrases.push(words.slice(0, length).join(" "));
      words = words.slice(length);
    }
  }
  return phrases;
}
