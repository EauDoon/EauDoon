// Shared by Node and the single-file offline reader.
export function parseJsonBytes(bytes) {
  if (bytes.byteLength > 1024 * 1024) throw new Error('Catalog exceeds 1 MiB limit');
  const text = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
  if (text.includes('\0')) throw Object.assign(new Error('Input must be valid UTF-8'), {code:'ERR_ENCODING_INVALID_ENCODED_DATA'});
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('Invalid JSON input'); }
  // JSON.parse validates grammar; this iterative pass rejects ambiguous members.
  const stack = [];
  for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\],]/g)) {
    const token = match[0];
    if (token === '{') stack.push({ object: true, key: true, names: new Set() });
    else if (token === '[') stack.push({ object: false });
    else if (token === '}' || token === ']') stack.pop();
    else if (token === ',') { if (stack.at(-1)?.object) stack.at(-1).key = true; }
    else if (stack.at(-1)?.object && stack.at(-1).key) {
      const name = JSON.parse(token);
      if (stack.at(-1).names.has(name)) throw new Error('Duplicate JSON object member');
      stack.at(-1).names.add(name); stack.at(-1).key = false;
    }
    if (stack.length > 64) throw new Error('JSON nesting exceeds 64 levels');
  }
  return data;
}
