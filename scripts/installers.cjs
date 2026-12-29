const pattern = /^Xinglian-(\d+)\.(\d+)\.(\d+)-(mac-(?:arm64|x64|universal)\.dmg|windows-(?:arm64|x64|setup)\.exe)$/;

function olderInstaller(candidate, current) {
  const a = pattern.exec(candidate);
  const b = pattern.exec(current);
  if (!a || !b || a[4] !== b[4]) return false;
  for (let i = 1; i <= 3; i++) {
    const delta = BigInt(a[i]) - BigInt(b[i]);
    if (delta) return delta < 0;
  }
  return false;
}

module.exports = { olderInstaller, pattern };
