// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
export const normalizeNewlines = text => text.replace(/\r\n?/g, '\n');

function rawOffset(text, offset) {
  let index = 0;
  for (let position = 0; position < offset; position += 1) {
    index += text[index] === '\r' && text[index + 1] === '\n' ? 2 : 1;
  }
  return index;
}

export function editExactText(raw, next, selection, pasted) {
  const old = normalizeNewlines(raw);
  const start = selection?.start;
  const end = selection?.end;
  if (pasted !== undefined && start !== undefined && next === old.slice(0, start) + normalizeNewlines(pasted) + old.slice(end)) {
    return raw.slice(0, rawOffset(raw, start)) + pasted + raw.slice(rawOffset(raw, end));
  }
  if (old === next) return raw;
  let prefixLimit = Math.min(old.length, next.length);
  if (start !== undefined) prefixLimit = Math.min(prefixLimit, start);
  let prefix = 0;
  while (prefix < prefixLimit && old[prefix] === next[prefix]) prefix += 1;

  let suffixLimit = Math.min(old.length, next.length) - prefix;
  if (end !== undefined) suffixLimit = Math.min(suffixLimit, old.length - end);
  let suffix = 0;
  while (suffix < suffixLimit && old[old.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix += 1;

  return raw.slice(0, rawOffset(raw, prefix)) + next.slice(prefix, next.length - suffix) + raw.slice(rawOffset(raw, old.length - suffix));
}

function lines(text) {
  return text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? [];
}

export function lineCount(text) {
  return text === '' ? 0 : (text.match(/\r\n|\r|\n/g)?.length ?? 0) + 1;
}

export function formatComparisonLine(line = '', showWhitespace) {
  if (!showWhitespace) return line.replace(/[\r\n]+$/, '');
  return line.replaceAll(' ', '·').replaceAll('\t', '→').replaceAll('\r', '␍').replaceAll('\n', '␊');
}

export function compareLines(left, right) {
  const before = lines(left);
  const after = lines(right);
  if (before.length * after.length > 150_000) {
    return Array.from({ length: Math.max(before.length, after.length) }, (_, i) => [before[i], after[i]]);
  }

  const matrix = Array.from({ length: before.length + 1 }, () => new Uint32Array(after.length + 1));
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      matrix[i][j] = before[i] === after[j] ? matrix[i + 1][j + 1] + 1 : Math.max(matrix[i + 1][j], matrix[i][j + 1]);
    }
  }

  const result = [];
  let removed = [];
  let added = [];
  const flush = () => {
    for (let i = 0; i < Math.max(removed.length, added.length); i += 1) result.push([removed[i], added[i]]);
    removed = [];
    added = [];
  };
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      flush();
      result.push([before[i++], after[j++]]);
    } else if (i < before.length && (j === after.length || matrix[i + 1][j] >= matrix[i][j + 1])) {
      removed.push(before[i++]);
    } else {
      added.push(after[j++]);
    }
  }
  flush();
  return result;
}
