/**
 * Pure JS Jaro-Winkler string similarity (0..1) used as a fast offline
 * baseline / fallback for subjective answer comparison.
 */
export function jaroSimilarity(s1, s2) {
  const a = String(s1 ?? '').trim().toLowerCase();
  const b = String(s2 ?? '').trim().toLowerCase();

  if (a === b) return 1;
  if (!a.length || !b.length) return 0;

  const matchDistance = Math.floor(Math.max(a.length, b.length) / 2) - 1;
  const aMatches = new Array(a.length).fill(false);
  const bMatches = new Array(b.length).fill(false);

  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, b.length);
    for (let j = start; j < end; j++) {
      if (bMatches[j] || a[i] !== b[j]) continue;
      aMatches[i] = true;
      bMatches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatches[i]) continue;
    while (!bMatches[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }

  return (
    (matches / a.length +
      matches / b.length +
      (matches - transpositions / 2) / matches) /
    3
  );
}

export function jaroWinklerDistance(s1, s2, prefixScale = 0.1) {
  const jaro = jaroSimilarity(s1, s2);
  const a = String(s1 ?? '').trim().toLowerCase();
  const b = String(s2 ?? '').trim().toLowerCase();

  let prefix = 0;
  const maxPrefix = Math.min(4, a.length, b.length);
  for (let i = 0; i < maxPrefix; i++) {
    if (a[i] === b[i]) prefix++;
    else break;
  }

  return jaro + prefix * prefixScale * (1 - jaro);
}
